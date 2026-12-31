// Beat division and accent of the metronome (R58), with the synthesizer and with a recording, without a browser.
import { assertAlmostEquals, assertEquals } from "jsr:@std/assert@^1.0.17";
import { BarMap, type PlayedBar } from "../../src/features/player/bar-map.ts";
import { MediaMap } from "../../src/features/sync/media-map.ts";
import { metronomeClicks, readStyle } from "../../src/audio/metronome.ts";
import { replaceClicks, type SequenceEvent, type SequenceState, timeOf, velocityOf } from "../../src/audio/synth-metronome.ts";

const bar = (start: number, numerator = 4, denominator = 4, length = (3840 * numerator) / denominator): PlayedBar => ({
    index: 0,
    start,
    end: start + length,
    numerator,
    denominator,
    tempos: [],
});

Deno.test("R58 one click per beat, the first of each bar accented", () => {
    const clicks = metronomeClicks([bar(0), bar(3840)], { subdivision: 1, accent: true });
    assertEquals(clicks.map(({ tick }) => tick), [0, 960, 1920, 2880, 3840, 4800, 5760, 6720]);
    assertEquals(clicks.flatMap(({ accent }, i) => accent ? [i] : []), [0, 4]);
    assertEquals(clicks.some(({ soft }) => soft), false);
});

Deno.test("R58 halves, triplets and quarters of a beat go between the beats, softer", () => {
    const halves = metronomeClicks([bar(0)], { subdivision: 2, accent: true });
    assertEquals(halves.map(({ tick }) => tick), [0, 480, 960, 1440, 1920, 2400, 2880, 3360]);
    assertEquals(halves.map(({ soft }) => soft), [false, true, false, true, false, true, false, true]);
    const triplets = metronomeClicks([bar(0)], { subdivision: 3, accent: true });
    assertEquals(triplets.length, 12);
    assertEquals(triplets.slice(0, 4).map(({ tick }) => tick), [0, 320, 640, 960]);
    assertEquals(metronomeClicks([bar(0)], { subdivision: 4, accent: true }).length, 16);
});

Deno.test("R58 without accent every beat is the same", () => {
    const clicks = metronomeClicks([bar(0), bar(3840)], { subdivision: 2, accent: false });
    assertEquals(clicks.some(({ accent }) => accent), false);
});

Deno.test("R58 the beat is the unit of the meter, and a pickup has the clicks that fit", () => {
    // 6/8: six eighths
    assertEquals(metronomeClicks([bar(0, 6, 8)], { subdivision: 1, accent: true }).map(({ tick }) => tick), [0, 480, 960, 1440, 1920, 2400]);
    // A 4/4 pickup of one beat, then a full bar: each starts with an accent
    const clicks = metronomeClicks([bar(0, 4, 4, 960), bar(960)], { subdivision: 2, accent: true });
    assertEquals(clicks.slice(0, 3).map(({ tick, accent }) => [tick, accent]), [[0, true], [480, false], [960, true]]);
});

Deno.test("R58 a saved style that is not valid is the plain one", () => {
    assertEquals(readStyle(undefined), { subdivision: 1, accent: true });
    assertEquals(readStyle({ subdivision: 5, accent: "yes" }), { subdivision: 1, accent: true });
    assertEquals(readStyle({ subdivision: 3, accent: false }), { subdivision: 3, accent: false });
});

Deno.test("R58 with a recording the clicks between beats are soft", () => {
    const map = new BarMap([bar(0), bar(3840)]);
    const sync = new MediaMap([{ tick: 0, ms: 1000 }, { tick: 7680, ms: 5000 }], map, { subdivision: 2, accent: true });
    assertEquals(sync.beats.length, 16);
    assertEquals(sync.beats.slice(0, 3).map(({ ms, accent, soft }) => [ms, accent, soft]), [[1000, true, false], [1250, false, true], [1500, false, false]]);
});

function sequence(): SequenceState {
    const event = (time: number, isMetronome = false): SequenceEvent => ({ time, eventIndex: 0, isMetronome, event: {} });
    // 120 bpm until tick 3840 (2000 ms), then 60 bpm
    return {
        division: 960,
        tempoChanges: [{ bpm: 120, ticks: 0, time: 0 }, { bpm: 60, ticks: 3840, time: 2000 }],
        synthData: [event(0, true), event(0), event(500, true), event(1000), event(3000)],
        eventIndex: 3,
        currentTime: 750,
    };
}

Deno.test("R58 the synthesizer plays our clicks, at the times of its tempo changes", () => {
    const state = sequence();
    assertEquals(timeOf(state, 4800), 3000);
    const clicks = metronomeClicks([bar(0), bar(3840)], { subdivision: 2, accent: true });
    replaceClicks(state, clicks, (index) => ({ time: 0, eventIndex: index, isMetronome: true, event: {} }));
    const played = state.synthData.filter((event) => event.isMetronome);
    // Only up to the last note, at 3000 ms
    assertEquals(played.map(({ time }) => time), [0, 250, 500, 750, 1000, 1250, 1500, 1750, 2000, 2500]);
    assertEquals(played[0].click?.accent, true);
    assertEquals(played[8].click?.accent, true);
    // Each click before the note that starts with it, and the order kept in the indexes
    assertEquals(state.synthData.slice(0, 2).map(({ isMetronome }) => isMetronome), [true, false]);
    assertEquals(state.synthData.map(({ eventIndex }) => eventIndex), state.synthData.map((_, i) => i));
    // It goes on from where it was playing
    assertEquals(state.synthData[state.eventIndex].time, 750);
});

Deno.test("R58 the accent is the loudest click and the soft ones the quietest", () => {
    const loud = velocityOf({ tick: 0, accent: true, soft: false });
    const beat = velocityOf({ tick: 960, accent: false, soft: false });
    const soft = velocityOf({ tick: 480, accent: false, soft: true });
    assertAlmostEquals(beat, 95 / 127);
    assertEquals(loud > beat && beat > soft, true);
    // alphaTab's own clicks keep their sound
    assertEquals(velocityOf(undefined), beat);
});
