// Marks from tapped beats (R54), without a browser.
import { assert, assertAlmostEquals, assertEquals, assertThrows } from "jsr:@std/assert@^1.0.17";
import { resolveMarks } from "../../src/features/sync/sync-map.ts";
import { BarMap, routeOf } from "../../src/features/player/bar-map.ts";
import { MediaMap, writtenClock } from "../../src/features/sync/media-map.ts";
import { listeningWindow, nextSection, pulsesOf, sectionStates, takeOf, tapSections, timeline, withEnds, withTake } from "../../src/features/sync/tap-sync.ts";

/** Four quarters per bar unless said otherwise. */
function score(count: number, options: { order?: number[]; sections?: Record<number, string>; tempos?: Record<number, number>; meter?: [number, number] } = {}): BarMap {
    const { order = Array.from({ length: count }, (_, i) => i), sections = {}, tempos = { 0: 120 }, meter: [numerator, denominator] = [4, 4] } = options;
    const ticks = (3840 * numerator) / denominator;
    return new BarMap(order.map((index, i) => ({
        index,
        start: i * ticks,
        end: (i + 1) * ticks,
        numerator,
        denominator,
        tempos: tempos[index] ? [{ tick: i * ticks, bpm: tempos[index] }] : [],
        section: sections[index],
    })));
}

/** Always the same "random" errors, with the spread of a hand that taps. */
function hand(count: number, seed = 1, spread = 30): number[] {
    let state = seed;
    const next = () => (state = (state * 16807) % 2147483647) / 2147483647;
    return Array.from({ length: count }, () => spread * Math.sqrt(-2 * Math.log(next())) * Math.cos(2 * Math.PI * next()));
}

const song = score(64, { sections: { 0: "Intro", 8: "Verse", 24: "Chorus", 56: "Outro" } });
const beats = pulsesOf(song);
const tapsAt = (from: number, count: number, beat = 500, errors = Array(count).fill(0)) => Array.from({ length: count }, (_, i) => from + i * beat + errors[i]);

Deno.test("The sections are in listening order, once per pass, and there are parts without them", () => {
    const repeated = tapSections(score(4, { order: [0, 1, 2, 1, 2, 3], sections: { 1: "Verse" } }));
    assertEquals(repeated.map(({ name, bar, pass, start }) => [name, bar, pass, start]), [["Start", 0, 0, 0], ["Verse", 1, 0, 3840], ["Verse", 1, 1, 3 * 3840]]);
    assertEquals(repeated.at(-1)!.end, 6 * 3840);
    assertEquals(tapSections(score(18)).map(({ name }) => name), ["Bars 1–8", "Bars 9–16", "Bars 17–18"]);
});

Deno.test("The beats of 6/8 are dotted quarters", () => {
    assertEquals(pulsesOf(score(2, { meter: [6, 8] })), [0, 1440, 2880, 4320]);
    assertEquals(pulsesOf(score(1)), [0, 960, 1920, 2880]);
});

Deno.test("Eight taps are one mark at the first of them", () => {
    const take = takeOf(song, beats, 32, tapsAt(20000, 8), 1);
    assertEquals(take, { marks: [{ bar: 8, pass: 0, position: 0, ms: 20000 }], used: 8, ignored: 0, errorMs: 0 });
});

Deno.test("Beats can be left out, a double tap counts once and one that is far off is ignored", () => {
    // Beats 1 and 3, then 1 of each bar
    assertEquals(takeOf(song, beats, 0, [1000, 2000, 3000, 4000, 5000, 7000, 9000], 1).marks[0].ms, 1000);
    const twice = [...tapsAt(1000, 8), 2040].sort((a, b) => a - b);
    assertAlmostEquals(takeOf(song, beats, 0, twice, 1).marks[0].ms, 1000, 1);
    const late = tapsAt(1000, 8);
    late[4] += 160;
    const take = takeOf(song, beats, 0, late, 1);
    assertEquals([take.used, take.ignored], [7, 1]);
    assertAlmostEquals(take.marks[0].ms, 1000, 1);
});

Deno.test("The errors of the hand are averaged: two takes keep the click within 40 ms over two minutes", () => {
    const sections = tapSections(song);
    let worst = 0;
    for (let seed = 1; seed <= 200; seed++) {
        // The recording starts at 7.3 s and goes 1.5 % slower than written
        const real = (tick: number) => 7300 + (tick / 960) * 507.5;
        const tap = (first: number, s: number) => takeOf(song, beats, first, hand(8, s).map((error, i) => real((first + i) * 960) + error), 1).marks;
        let marks = withTake(song, [], sections[0], tap(0, seed));
        marks = withTake(song, marks, sections[3], tap(56 * 4, seed + 1000));
        const media = new MediaMap(resolveMarks(marks, routeOf(song)).points, song);
        const errors = media.beats.map(({ tick, ms }) => Math.abs(ms - real(tick)));
        worst += Math.max(...errors) / 200;
    }
    assert(worst < 40, `The worst beat is ${worst.toFixed(1)} ms away on average`);
});

Deno.test("A clearly different tempo is kept with a second mark, a slightly different one is not", () => {
    assertEquals(takeOf(song, beats, 0, tapsAt(0, 8, 505), 1).marks.length, 1);
    const { marks } = takeOf(song, beats, 0, tapsAt(1000, 8, 550), 1);
    assertEquals(marks.map(({ bar, position }) => [bar, position]), [[0, 0], [1, 0.75]]);
    assertAlmostEquals(marks[1].ms - marks[0].ms, 7 * 550, 1);
    // Known from other takes, it is no longer different
    assertEquals(takeOf(song, beats, 0, tapsAt(1000, 8, 550), 1.1).marks.length, 1);
});

Deno.test("Too few taps, or the notes between the beats, say so", () => {
    assertThrows(() => takeOf(song, beats, 0, tapsAt(0, 3), 1), Error, "at least 4");
    assertThrows(() => takeOf(song, beats, 0, tapsAt(0, 16, 250), 1), Error, "do not follow");
});

Deno.test("Taps follow a written change of tempo", () => {
    const map = score(4, { tempos: { 0: 120, 1: 60 } });
    const take = takeOf(map, pulsesOf(map), 0, [0, 500, 1000, 1500, 2000, 3000, 4000, 5000], 1);
    assertEquals([take.marks.length, take.marks[0].ms, take.errorMs < 1], [1, 0, true]);
});

Deno.test("With a free tempo each tapped bar has a mark, at its tap", () => {
    const { marks } = takeOf(song, beats, 0, [100, 640, 1100, 1700, 2350, 2900, 3300, 3900, 4600, 5200], 1, true);
    assertEquals(marks.map(({ bar, position, ms }) => [bar, position, ms]), [[0, 0, 100], [1, 0, 2350], [2, 0, 4600], [2, 0.25, 5200]]);
});

Deno.test("Tapping a section again replaces only its own marks", () => {
    const [intro, verse, , outro] = tapSections(song);
    const at = (bar: number, ms: number, position = 0) => ({ bar, pass: 0, position, ms });
    const marks = [at(0, 0), at(8, 16000), at(12, 24000), at(24, 48000), at(63, 128000, 1)];
    assertEquals(withTake(song, marks, verse, [at(8, 16100)]), [at(0, 0), at(8, 16100), at(24, 48000), at(63, 128000, 1)]);
    assertEquals(withTake(song, marks, outro, [at(56, 112000)]).at(-1), at(56, 112000));
    assertEquals(withTake(song, marks, intro, [at(0, 50)]).length, 5);
});

Deno.test("Sections say what is known of them, and where there may be a cut", () => {
    const sections = tapSections(song);
    const clock = writtenClock(song);
    const kinds = (points: { tick: number; ms: number }[]) => sectionStates(song, sections, points);
    const on = (i: number, extra = 0) => ({ tick: sections[i].start, ms: clock(sections[i].start) + extra });
    assertEquals(nextSection(kinds([])), 0);
    assertEquals(nextSection(kinds([on(0)])), 3);
    assertEquals(kinds([on(0), on(3)]).map(({ kind }) => kind), ["marked", "calculated", "calculated", "marked"]);
    assertEquals(nextSection(kinds([on(0), on(3)])), null);
    // Ten seconds more than written in the verse
    const cut = kinds([on(0), on(1), on(2, 10000), on(3, 10000)]);
    assertEquals(cut[1], { kind: "check", percent: 31, isTapped: true });
    assertEquals(nextSection(cut), null);
    assertEquals(nextSection(kinds([on(0), on(3, 20000)])), 1);
    // The same with only the ends: it is somewhere between them
    assertEquals(kinds([on(0), on(3, 20000)]).map(({ kind }) => kind), ["check", "check", "check", "marked"].map((kind, i) => i === 0 ? "marked" : kind));
});

Deno.test("Ends are added at the tempo of the recording, only after two marks", () => {
    const mark = (bar: number, ms: number) => ({ bar, pass: 0, position: 0, ms });
    assertEquals(withEnds(song, [mark(8, 20000)]), [mark(8, 20000)]);
    // 10 % slower than written, and it would start at 2.4 s
    const marks = withEnds(song, [mark(8, 20000), mark(56, 20000 + 48 * 2200)]);
    assertEquals([marks[0], marks.at(-1)], [mark(0, 2400), { bar: 63, pass: 0, position: 1, ms: 20000 + 56 * 2200 }]);
    assertEquals(withEnds(song, marks), marks);
    // The recording starts later in the song
    assertEquals(withEnds(song, [mark(8, 1000), mark(56, 97000)]).length, 3);
    // The old end goes away with a new last take
    assertEquals(withEnds(song, [...marks, mark(60, 150000)]).at(-1)!.ms > 150000, true);
});

Deno.test("Listening to a place goes from the bar before to three after, also beyond the marks", () => {
    const mark = { bar: 8, pass: 0, position: 0, ms: 20000 };
    const window = listeningWindow(song, [mark], 8 * 3840, 1.1);
    assertEquals([window.start, window.ms, window.endMs], [7 * 3840, 17800, 28800]);
    assertEquals(resolveMarks(window.marks, routeOf(song)).points, window.points);
    const end = listeningWindow(song, [mark], 63 * 3840);
    assertEquals(end.endMs, 20000 + 56 * 2000);
    assertEquals(timeline(song, [{ tick: 0, ms: 0 }, { tick: 3840, ms: 3000 }])(1920), 1500);
});

Deno.test("A riff or the snare can be tapped instead of the beat, also leaving notes out", () => {
    // Eighth, dotted quarter, quarter, two eighths... and rests, at a pace 1 % slower than written
    const riff = [0, 480, 1920, 2880, 3360, 5760, 6240, 6720, 7680, 9600];
    const real = (tick: number) => 5000 + (tick / 960) * 505;
    const all = takeOf(song, riff, 0, riff.map(real), 1);
    assertEquals([all.marks.length, all.used], [1, 10]);
    assertAlmostEquals(all.marks[0].ms, 5000, 15);
    const some = takeOf(song, riff, 2, [1920, 2880, 5760, 7680, 9600].map(real), 1);
    assertEquals([some.used, some.marks[0].position], [5, 0.5]);
    assertAlmostEquals(some.marks[0].ms, real(1920), 15);
    const snare = beats.filter((_, i) => i % 2);
    assertAlmostEquals(takeOf(song, snare, 0, tapsAt(9000, 4, 1000), 1).marks[0].ms, 9000, 1);
});
