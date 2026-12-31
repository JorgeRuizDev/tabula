// Practice rules (R11, R13, R14, R16, R18, R22, R57, R64, R65, N04), without audio or a browser.
import { assert, assertAlmostEquals, assertEquals } from "jsr:@std/assert@^1.0.17";
import { BarMap, loopLabel, moveLoopEdgeToNote, type PlayedBar } from "../../src/features/player/bar-map.ts";
import { aim } from "../../src/features/player/beat-cursor.ts";
import { clampLatency, delayCursor } from "../../src/features/player/cursor-delay.ts";
import { clampVolume, fromShownVolume, LOWERED, Mixer, type MixerTrack, panLabel, shownVolume } from "../../src/audio/mixer.ts";
import { type KeyLike, resolveShortcut } from "../../src/features/player/shortcuts.ts";
import { clampSpeed, effectiveBpm, formatNumber, stepBpm } from "../../src/features/player/speed.ts";
import { Transport } from "../../src/features/player/transport.ts";
import { videoIdOf } from "../../src/audio/youtube-source.ts";

/** Score A of the specs: 4 bars of 4/4 at 120, then 2 of 3/4 at 90. */
function scoreA(order = [0, 1, 2, 3, 4, 5]): BarMap {
    let start = 0;
    return new BarMap(order.map((index): PlayedBar => {
        const numerator = index < 4 ? 4 : 3;
        const bar = {
            index,
            start,
            end: start + numerator * 960,
            numerator,
            denominator: 4,
            tempos: index === 0 ? [{ tick: start, bpm: 120 }] : index === 4 ? [{ tick: start, bpm: 90 }] : [],
            section: index === 0 ? "Inicio" : index === 4 ? "Salida" : undefined,
        };
        start = bar.end;
        return bar;
    }));
}

Deno.test("B1 the tempo in force comes from the last change, not only from the bar", () => {
    const map = scoreA();
    assertEquals(map.tempoAt(3 * 3840), 120);
    assertEquals(map.tempoAt(map.first(4)!.start), 90);
    assertEquals(map.tempoAt(map.first(5)!.start), 90);
});

Deno.test("CA-R11 bars and sections, also through written repeats", () => {
    const map = scoreA([0, 1, 0, 1, 2]);
    assertEquals(map.barCount, 3);
    assertEquals(map.step(3840, 1)!.index, 0);
    assertEquals(map.step(0, -1)!.start, 0);
    assertEquals(scoreA().sections(), [{ index: 0, name: "Inicio" }, { index: 4, name: "Salida" }]);
});

Deno.test("CA-R13 a loop of whole bars is never empty or inverted", () => {
    const map = scoreA();
    const ticks = map.ticksOf({ from: 1, to: 3 })!;
    assertEquals(ticks.startTick, 3840);
    assertEquals(map.loopOf(ticks), { from: 1, to: 3 });
    assertEquals(loopLabel(map, { from: 1, to: 4 }), "2.1–5.3");
});

Deno.test("CA-R13 a loop goes from a note to another, and its ends move by notes", () => {
    const map = scoreA();
    // From the third beat of bar 2 to the first of bar 5
    const loop = { from: 1, to: 4, start: 1920, end: 960 };
    const ticks = map.ticksOf(loop)!;
    assertEquals(ticks, { startTick: 3840 + 1920, endTick: 4 * 3840 + 959 });
    assertEquals(map.loopOf(ticks), loop);
    assertEquals(loopLabel(map, loop), "2.3–5.1");

    const note = { bar: 1, start: 1920, end: 2400, barLength: 3840 };
    assertEquals(moveLoopEdgeToNote(loop, "to", note), { from: 1, to: 1, start: 1920, end: 2400 });
    assertEquals(moveLoopEdgeToNote(loop, "to", { ...note, start: 960, end: 1920 }), null);
    assertEquals(moveLoopEdgeToNote(loop, "from", { ...note, bar: 5 }), null);
    assertEquals(moveLoopEdgeToNote({ from: 1, to: 1 }, "from", { ...note, start: 0 }), { from: 1, to: 1 });
    // Saved with another score
    assertEquals(map.ticksOf({ from: 4, to: 5, start: 3000 }), null);
});

Deno.test("CA-R16 75 % is 90 and 67.5 BPM, and one step up is 91", () => {
    assertEquals([effectiveBpm(120, 75), effectiveBpm(90, 75)], [90, 67.5]);
    assertAlmostEquals(effectiveBpm(120, stepBpm(120, 75, 1)), 91);
    assertEquals([clampSpeed("0"), clampSpeed(1e4), clampSpeed("x"), clampSpeed("")], [20, 1000, 100, 100]);
    assertEquals([formatNumber(90), formatNumber(67.5)], ["90", "67.5"]);
});

function player(bars = { initial: 2, lap: 1 }) {
    const log: string[] = [];
    let finish = () => {};
    const transport = new Transport({
        prepare: () => 100,
        play: (from) => log.push(`play ${from}`),
        pause: () => log.push("pause"),
        countIn: (n, _from, done) => {
            log.push(`count ${n}`);
            finish = done;
        },
        cancelCountIn: () => log.push("cancel"),
        seekToStart: () => log.push("home"),
    }, () => bars);
    return { transport, log, finish: () => finish() };
}

Deno.test("B2 CA-R14 resuming a pause does not count again, a new position does", () => {
    const { transport, log, finish } = player();
    transport.start();
    finish();
    transport.pause();
    transport.start();
    assertEquals(log, ["count 2", "play 100", "pause", "play null"]);
    transport.pause();
    transport.moved();
    transport.start();
    assertEquals(log.at(-1), "count 2");
});

Deno.test("CA-R14 cancelling the count leaves it ready to count again", () => {
    const { transport, log } = player();
    transport.start();
    transport.toggle();
    assertEquals(transport.state, "ready");
    transport.toggle();
    assertEquals(log, ["count 2", "cancel", "count 2"]);
});

Deno.test("CA-R14 each lap counts its own bars, once", () => {
    const { transport, log, finish } = player();
    transport.start();
    finish();
    transport.finished(true);
    transport.finished(true);
    transport.mediaPaused();
    assertEquals(transport.state, "counting");
    finish();
    assertEquals(log, ["count 2", "play 100", "home", "count 1", "play 100"]);
});

Deno.test("CA-R11 returning to the start stops, and the end leaves it ready", () => {
    const { transport, log } = player({ initial: 0, lap: 0 });
    transport.start();
    transport.returnToStart();
    assertEquals(log, ["play 100", "pause", "home"]);
    assertEquals(transport.state, "ready");
    transport.start();
    transport.finished(false);
    assertEquals(transport.state, "ready");
});

Deno.test("B4 CA-N04 a focused field or control gets the keys first", () => {
    const key = (code: string, key: string, more: Partial<KeyLike> = {}) => resolveShortcut({ code, key, ...more });
    const field = { target: { tagName: "INPUT", type: "text" } };
    for (const [code, k] of [["Space", " "], ["KeyL", "l"], ["Backspace", "Backspace"], ["Digit1", "1"], ["ArrowLeft", "ArrowLeft"]]) {
        assertEquals(key(code, k, field), null);
    }
    assertEquals(key("Enter", "Enter", field), "leaveField");
    assertEquals(key("Space", " ", { target: { tagName: "BUTTON" } }), null);
    assertEquals(key("KeyL", "l", { target: { tagName: "BUTTON" } }), "toggleLoop");
    assertEquals(key("Space", " "), "playPause");
    assertEquals(key("KeyC", "c", { ctrlKey: true }), null);
    assertEquals(key("KeyL", "l", { repeat: true }), null);
    assertEquals(key("ArrowRight", "ArrowRight", { shiftKey: true }), "nextLoopNote");
});

const track = (index: number, name: string, program = 25, tuning = [64, 59, 55, 50, 45, 40]): MixerTrack => ({ index, name, program, isPercussion: false, tuning });
const BAND = [track(0, "Guitar 1"), track(1, "Guitar 2"), track(2, "Bass", 33, [43, 38, 33, 28])];

Deno.test("CA-R18 the tracks that are not selected are lowered without touching their volumes", () => {
    const mixer = new Mixer(BAND);
    mixer.setVolume(1, 50);
    const levels = (selected: number[] | null) => mixer.output(selected).map(({ level }) => level);
    assertEquals(levels([0]), [1, 0.5 * LOWERED, LOWERED]);
    assertEquals(levels([1, 2]), [LOWERED, 0.5, 1]);
    assertEquals(levels(null), [1, 0.5, 1]);
    assertEquals(mixer.volumeOf(1), 50);
    mixer.toggleSolo(2);
    assertEquals(levels([0]), [0, 0, 1]);
});

Deno.test("B3 CA-R57 a level is kept through mute and solo, and solo does not lift a zero", () => {
    const mixer = new Mixer(BAND);
    mixer.setVolume(0, "25");
    mixer.setVolume(1, 70);
    mixer.setVolume(2, "0");
    mixer.toggleSolo(2);
    assertEquals(mixer.output().map(({ level }) => level), [0, 0, 0]);
    assertEquals([0, 2].map((id) => mixer.silentReason(id)), ["Another track is solo", "Volume is 0"]);
    mixer.toggleSolo(2);
    mixer.toggleMute(0);
    assertEquals(mixer.output().map(({ level }) => level), [0, 0.7, 0]);
    mixer.toggleMute(0);
    assertEquals(mixer.output().map(({ level }) => level), [0.25, 0.7, 0]);
    mixer.setVolume(0, "");
    assertEquals(mixer.volumeOf(0), 25);
    assertEquals([clampVolume(1000), clampVolume(-1), clampVolume("x"), clampVolume(null)], [100, 0, 100, 100]);
});

Deno.test("CA-R18 several solos, and never solo and muted at once", () => {
    const mixer = new Mixer(BAND);
    mixer.toggleSolo(0);
    mixer.toggleSolo(2);
    assertEquals(mixer.output().map(({ level }) => level), [1, 0, 1]);
    mixer.toggleMute(2);
    assert(mixer.isMuted(2) && !mixer.isSolo(2));
    mixer.toggleSolo(0);
    // Muting the solo bass brings the guitars back
    assertEquals(mixer.output().map(({ level }) => level), [1, 1, 0]);
    mixer.toggleSolo(2);
    assert(!mixer.isMuted(2) && mixer.isSolo(2));
});

Deno.test("CA-R64 the pan goes from -100 to 100 and does not touch the volume", () => {
    const mixer = new Mixer(BAND);
    mixer.setVolume(0, 40);
    mixer.setPan(0, "-60");
    mixer.setPan(1, 101);
    assertEquals(mixer.output(), [{ level: 0.4, pan: -0.6 }, { level: 1, pan: 1 }, { level: 1, pan: 0 }]);
    assertEquals([-60, 0, 60].map(panLabel), ["Left 60", "Center", "Right 60"]);
    mixer.setPan(0, 0);
    assertEquals(mixer.output()[0], { level: 0.4, pan: 0 });
});

Deno.test("CA-R57 CA-R65 a saved mix finds its tracks in another order, renamed or new", () => {
    const mixer = new Mixer(BAND);
    [25, 70, 0].forEach((volume, id) => mixer.setVolume(id, volume));
    [-60, 60, 0].forEach((pan, id) => mixer.setPan(id, pan));
    mixer.setMetronome(30);
    mixer.toggleMute(1);
    const saved = JSON.parse(JSON.stringify(mixer.save()));
    const open = (tracks: MixerTrack[]) => {
        const mix = new Mixer(tracks, saved);
        return tracks.map(({ index }) => [mix.volumeOf(index), mix.panOf(index)]);
    };

    assertEquals(open(BAND), [[25, -60], [70, 60], [0, 0]]);
    assertEquals(new Mixer(BAND, saved).metronome, 30);
    // Mute and solo are of the session
    assert(!new Mixer(BAND, saved).isMuted(1));
    assertEquals(open([BAND[2], BAND[1], BAND[0]].map((t, index) => ({ ...t, index }))), [[0, 0], [70, 60], [25, -60]]);
    assertEquals(open([track(0, "Lead"), BAND[1], BAND[2]]), [[25, -60], [70, 60], [0, 0]]);
    // Another instrument in the same place is another track
    assertEquals(open([track(0, "Piano", 0, []), BAND[1]]), [[100, 0], [70, 60]]);
});

Deno.test("CA-R65 without a valid saved mix everything is at 100 % and centered", () => {
    for (const saved of [undefined, null, "x", {}, { metronome: "a", tracks: [null, 3, { ...BAND[0] }] }]) {
        const mixer = new Mixer(BAND, saved);
        assertEquals(mixer.output(), BAND.map(() => ({ level: 1, pan: 0 })));
        assertEquals(mixer.metronome, 100);
    }
});

Deno.test("CA-R57 resetting the mix clears levels, pans, mute and solo", () => {
    const mixer = new Mixer(BAND);
    mixer.setVolume(0, 10);
    mixer.setPan(1, 20);
    mixer.setMetronome(5);
    mixer.toggleSolo(1);
    mixer.toggleMute(2);
    mixer.reset();
    assertEquals([mixer.output(), mixer.metronome], [BAND.map(() => ({ level: 1, pan: 0 })), 100]);
});

Deno.test("CA-R64 a slider keeps the arrows and leaves Space to the player", () => {
    const target = { tagName: "INPUT", type: "range" };
    assertEquals(resolveShortcut({ code: "ArrowLeft", key: "ArrowLeft", target }), null);
    assertEquals(resolveShortcut({ code: "ArrowUp", key: "ArrowUp", target }), null);
    assertEquals(resolveShortcut({ code: "Space", key: " ", target }), "playPause");
});

Deno.test("CA-R58 an instrument starts at 50, as in the score, and can be raised to twice that", () => {
    const mixer = new Mixer(BAND, { tracks: [{ ...BAND[1], volume: 70, pan: 0 }] });
    // A mix saved before sounds the same
    assertEquals(mixer.output().map(({ level }) => level), [1, 0.7, 1]);
    assertEquals([0, 1].map((id) => shownVolume(mixer.volumeOf(id))), [50, 35]);
    mixer.setVolume(0, fromShownVolume("100"));
    assertEquals(mixer.output().map(({ level }) => level), [2, 0.7, 1]);
    mixer.setVolume(0, 500);
    assertEquals(new Mixer(BAND, JSON.parse(JSON.stringify(mixer.save()))).volumeOf(0), 200);
    mixer.setMetronome(200);
    assertEquals(mixer.metronome, 100);
});

Deno.test("CA-R58 the volume of all instruments keeps the balance, the metronome and the cues", () => {
    const mixer = new Mixer(BAND);
    mixer.setVolume(0, 50);
    mixer.setInstruments(40);
    assertEquals(mixer.output().map(({ level }) => Math.round(level * 100)), [20, 40, 40]);
    assertEquals([mixer.metronome, mixer.cues, mixer.save().tracks[0].volume], [100, 100, 50]);
    mixer.toggleInstrumentsMute();
    assertEquals(mixer.output().map(({ level }) => level), [0, 0, 0]);
    assertEquals(mixer.save().instruments, 40);
    mixer.toggleInstrumentsMute();
    assertEquals(mixer.output().map(({ level }) => Math.round(level * 100)), [20, 40, 40]);
    // Saved before it existed
    const { instruments: _, ...old } = mixer.save();
    assertEquals(new Mixer(BAND, old).instruments, 100);
});

Deno.test("CA-R74 the cursor goes on at the same pace and never leaves the system", () => {
    assertEquals(aim(100, 150, 500, 400, true), { x: 200, duration: 1000 });
    assertEquals(aim(100, 150, 500, 400, false), { x: 150, duration: 500 });
    assertEquals(aim(380, 400, 500, 400, true), { x: 400, duration: 500 });
    assertEquals(aim(100, 60, 500, 400, true), { x: 100, duration: 0 });
});

Deno.test("CA-R22 the cursor waits only while playing", async () => {
    const ticks: number[] = [];
    let isPlaying = true;
    const host = { _cursorUpdateTick: (tick: number) => void ticks.push(tick) };
    const undo = delayCursor(host, () => isPlaying, 40);
    host._cursorUpdateTick(1);
    assertEquals(ticks, []);
    await new Promise((r) => setTimeout(r, 80));
    assertEquals(ticks, [1]);
    host._cursorUpdateTick(2);
    isPlaying = false;
    host._cursorUpdateTick(3);
    undo();
    await new Promise((r) => setTimeout(r, 60));
    assertEquals(ticks, [1, 3]);
    assertEquals([clampLatency("40"), clampLatency(-5), clampLatency("x")], [40, 0, 0]);
});

Deno.test("CA-R56 a recording is in place before the count, and a late answer to a cancelled start is ignored", () => {
    const log: string[] = [];
    const answers: (() => void)[] = [];
    let finish = () => {};
    const transport = new Transport({
        prepare: () => 100,
        play: (from) => log.push(`play ${from}`),
        pause: () => log.push("pause"),
        settle: (from, onSettled) => {
            log.push(`settle ${from}`);
            answers.push(onSettled);
        },
        countIn: (n, _from, done) => {
            log.push(`count ${n}`);
            finish = done;
        },
        cancelCountIn: () => log.push("cancel"),
        seekToStart: () => log.push("home"),
    }, () => ({ initial: 2, lap: 1 }));

    transport.start();
    assertEquals([transport.state, transport.isActive], ["waiting", true]);
    transport.mediaPaused();
    transport.mediaPlaying();
    transport.pause();
    answers[0]();
    assertEquals([transport.state, log], ["ready", ["settle 100", "cancel"]]);

    log.length = 0;
    transport.start();
    answers[1]();
    finish();
    transport.finished(true);
    assertEquals(transport.state, "waiting");
    answers[2]();
    finish();
    assertEquals(log, ["settle 100", "count 2", "play 100", "home", "settle 100", "count 1", "play 100"]);
});

Deno.test("R54 the usual addresses of a video, and nothing else", () => {
    for (
        const address of [
            "https://www.youtube.com/watch?v=M7lc1UVf-VE&t=3",
            "https://youtu.be/M7lc1UVf-VE?si=x",
            "https://m.youtube.com/watch?v=M7lc1UVf-VE",
            "https://www.youtube.com/shorts/M7lc1UVf-VE",
            "https://music.youtube.com/watch?v=M7lc1UVf-VE",
        ]
    ) {
        assertEquals(videoIdOf(address), "M7lc1UVf-VE");
    }
    for (const address of ["", "M7lc1UVf-VE", "https://example.com/watch?v=M7lc1UVf-VE", "https://www.youtube.com/", "https://youtu.be/a%22b"]) {
        assertEquals(videoIdOf(address), null);
    }
});

Deno.test("R14 returning to the start repeats the count only while playing with one", () => {
    const { transport, log } = player();
    transport.returnToStart();
    assertEquals(log, ["home"]);
    transport.start();
    transport.returnToStart();
    assertEquals(log, ["home", "count 2", "cancel", "home", "count 2"]);
    const plain = player({ initial: 0, lap: 0 });
    plain.transport.start();
    plain.transport.returnToStart();
    assertEquals(plain.log, ["play 100", "pause", "home"]);
});

Deno.test("R11 the last position is found again in its pass, and forgotten if the score lost it", () => {
    const bar = (index: number, position: number): PlayedBar => ({ index, start: position * 3840, end: (position + 1) * 3840, numerator: 4, denominator: 4, tempos: [] });
    const map = new BarMap([0, 1, 0, 1, 2].map(bar));
    const place = map.placeOf(3 * 3840 + 960)!;
    assertEquals(place, { bar: 1, pass: 1, offset: 960 });
    assertEquals(map.tickOf(place), 3 * 3840 + 960);
    assertEquals(new BarMap([0, 1, 2].map(bar)).tickOf(place), 3840 + 960);
    assertEquals(new BarMap([bar(0, 0)]).tickOf(place), null);
    assertEquals(new BarMap([]).placeOf(0), null);
});
