// What is listened to in order to sync a recording, and the marks that come out of it.
import { assert, assertAlmostEquals, assertEquals, assertRejects } from "jsr:@std/assert@^1.0.17";
import { formatRoute, resolveMarks } from "../../src/features/sync/sync-map.ts";
import type { FoundBeat, Piece } from "../../src/features/pitch/pitch.ts";
import { autoSync, marksOf } from "../../src/features/sync/auto-sync.ts";
import { BarMap, routeOf } from "../../src/features/player/bar-map.ts";
import { MediaMap } from "../../src/features/sync/media-map.ts";
import { joinChunks, Origin } from "../../src/features/sync/listener.ts";
import { readBeats } from "../../src/features/sync/score-notes.ts";

const RATE = 100;

/** 4/4 at 120: two seconds for each bar */
function bars(indexes: number[]): BarMap {
    return new BarMap(indexes.map((index, i) => ({ index, start: i * 3840, end: (i + 1) * 3840, numerator: 4, denominator: 4, tempos: i ? [] : [{ tick: 0, bpm: 120 }] })));
}
const straight = (count: number) => bars(Array.from({ length: count }, (_, i) => i));

/** A recording where each time of the tab is at `clock`, heard with a small error */
function recording(map: BarMap, duration: number, clock: (time: number) => number, isMusic = (_time: number) => true) {
    const beats = readBeats(map);
    const heard: [number, number][] = [];
    const listener = {
        duration,
        listen(from: number, seconds: number) {
            heard.push([from, seconds]);
            return Promise.resolve({ time: from, pcm: new Float32Array(Math.round(seconds * RATE)) });
        },
    };
    const find = (pieces: Piece[]) =>
        Promise.resolve(beats.map(({ time: tab }, i): FoundBeat => {
            const time = clock(tab) + (((i * 7919) % 17) - 8) / 1000;
            const isHeard = isMusic(time) && pieces.some((piece) => time >= piece.time && time < piece.time + piece.pcm.length / RATE);
            return isHeard ? { time, confidence: 1 } : { time: NaN, confidence: 0 };
        }));
    return { beats, heard, run: () => autoSync(beats, listener, RATE, find) };
}

/** Worst error of the marks in all the beats between them, in seconds */
function worst(map: BarMap, marks: Parameters<typeof resolveMarks>[0], clock: (time: number) => number): number {
    const { points, problems } = resolveMarks(marks, routeOf(map));
    assertEquals(problems, []);
    const media = new MediaMap(points, map);
    return Math.max(
        ...readBeats(map).flatMap(({ tick, time }) => {
            const ms = media.msAt(tick);
            return ms === null ? [] : [Math.abs(ms / 1000 - clock(time))];
        }),
    );
}

Deno.test("a song with a click needs the start and the end, and few marks", async () => {
    const map = straight(150);
    const clock = (time: number) => 12.5 + time * 0.998;
    const song = recording(map, 330, clock);
    const { marks, doubtful, heard } = await song.run();
    console.log(song.heard, marks);
    assertEquals(song.heard.length, 2);
    assert(heard <= 40);
    assert(marks.length <= 3);
    assertEquals([marks[0].bar, marks.at(-1)!.bar], [0, 149]);
    assertEquals(doubtful, []);
    assert(worst(map, marks, clock) < 0.03);
});

Deno.test("a song without a click is listened to in more places", async () => {
    const map = straight(150);
    const clock = (time: number) => 3 + time + 2 * Math.sin(time / 45);
    const song = recording(map, 310, clock);
    const { marks, doubtful, heard } = await song.run();
    const error = worst(map, marks, clock);
    console.log(song.heard.length, "pieces,", Math.round(heard), "s,", marks.length, "marks, worst", Math.round(error * 1000), "ms", doubtful);
    assert(song.heard.length > 4);
    assert(error < 0.12 || doubtful.length);
});

Deno.test("a long introduction with speech, and a video that ends before the tab", async () => {
    const map = straight(150);
    const clock = (time: number) => 40 + time;
    const song = recording(map, 280, clock, (time) => time > 40);
    const { marks } = await song.run();
    assertEquals(marks[0].bar, 0);
    assert(worst(map, marks, clock) < 0.03);
    assert(marks.at(-1)!.ms < 280_000);
});

Deno.test("repeated bars get marks in their pass", async () => {
    const order = [...Array(20).keys(), ...Array(20).keys(), ...Array.from({ length: 60 }, (_, i) => i + 20)];
    const map = bars(order);
    const song = recording(map, 210, (time) => 1 + time + 0.4 * Math.sin(time / 12));
    const { marks } = await song.run();
    assert(marks.some(({ pass }) => pass === 1));
    assertEquals(resolveMarks(marks, routeOf(map)).problems, []);
    assert(formatRoute(routeOf(map)).length);
});

Deno.test("another song is refused after a few tries", async () => {
    const song = recording(straight(100), 200, (time) => time, () => false);
    await assertRejects(song.run, Error, "not recognized");
    assertEquals(song.heard.length, 4);
});

Deno.test("the clock of a video that tells its position late", () => {
    const origin = new Origin();
    [1040, 1010, 1025, 1002, 1090].forEach((value) => origin.add(value));
    assertEquals([origin.value, origin.restarts], [1002, 0]);
    origin.add(1900);
    assertEquals([origin.value, origin.restarts], [1900, 1]);
});

Deno.test("sound captured in chunks says when it was heard, and is refused if a part is missing", () => {
    const chunk = (time: number, late = 0) => ({ time, arrival: time + 510 + late, rate: 1000, channels: [new Float32Array(10).fill(time)] });
    const good = [chunk(100, 30), ...[110, 121, 130, 139, 150].map((time) => chunk(time)), chunk(160, 300)];
    const { start, channels } = joinChunks(good)!;
    assertAlmostEquals(start, 600);
    assertEquals([channels[0].length, channels[0][15]], [70, 110]);
    assertEquals(joinChunks([...good, chunk(260)]), null);
    assertEquals(joinChunks([]), null);
});

Deno.test("a false match at a later refrain cannot reverse the clock or hide the following bars", () => {
    const map = straight(90);
    const beats = readBeats(map);
    const stretch = (first: number, count: number, offset = 0) => ({
        beats: beats.slice(first, first + count).map(({ time }, i) => ({ index: first + i, tab: time, time: time + offset })),
        pace: 1,
    });
    const marks = marksOf(beats, [stretch(0, 40), stretch(300, 16, -130), stretch(60, 16), stretch(74, 16), stretch(140, 16), stretch(300, 20)], 180);
    assertEquals(resolveMarks(marks, routeOf(map)).problems, []);
    assertEquals(marks.at(-1)!.bar, 89);
    assert(worst(map, marks, (time) => time) < 0.001);
});

Deno.test("a local match at an earlier repeat is revisited with all the captured audio", async () => {
    const map = straight(60);
    const beats = readBeats(map);
    const heard = [0, 20, 40, 60, 80, 100].map((time, i) => ({
        piece: { time, pcm: new Float32Array(20 * RATE) },
        stretch: {
            pace: 1,
            beats: Array.from({ length: 40 }, (_, k) => {
                const index = (i === 5 ? 2 : i) * 40 + k;
                return { index, tab: beats[index].time, time: time + k / 2 };
            }),
        },
    }));
    let searches = 0;
    const result = await autoSync(
        beats,
        {
            duration: 120,
            listen: () => {
                throw Error("already heard");
            },
        },
        RATE,
        async (pieces) => {
            searches++;
            assertEquals(pieces.length, 6);
            return beats.map(({ time }) => ({ time, confidence: 1 }));
        },
        undefined,
        heard,
    );
    assertEquals(searches, 1);
    assertEquals(result.doubtful, []);
    assertEquals(result.marks.at(-1)!.bar, 59);
    assert(worst(map, result.marks, (time) => time) < 0.001);
});
