// Bends, vibrato and tremolo of a recording: what is listened to, what is kept and how it is said.
import { assert, assertAlmostEquals, assertEquals, assertThrows } from "jsr:@std/assert@^1.0.17";
import type { Report } from "../../src/features/pitch/pitch.ts";
import { manifest } from "../../src/features/library/gpc.ts";
import { type BarMap, readBarMap } from "../../src/features/player/bar-map.ts";
import {
    barRuns,
    bestReport,
    centsAt,
    differences,
    factsOf,
    keep,
    measuredLine,
    type MeasuredNote,
    measuredOf,
    mergeExpression,
    noteOf,
    partsOf,
    placeInPieces,
    reconcileStrings,
    secondsOf,
    targetsOf,
    timeInPieces,
} from "../../src/features/pitch/expression.ts";
import { readBeats, readEvents, readNotes } from "../../src/features/sync/score-notes.ts";
import { firstUnsureBar, followScore } from "../../src/features/player/score-change.ts";

// With this class alphaTab takes Deno for a browser and fails while loading.
delete (globalThis as { Window?: unknown }).Window;
const { importer, midi, Settings } = await import("@coderline/alphatab");

function load(tex: string) {
    const settings = new Settings();
    const score = importer.ScoreLoader.loadAlphaTex(tex, settings);
    const generator = new midi.MidiFileGenerator(score, settings, new midi.AlphaSynthMidiFileHandler(new midi.MidiFile()));
    generator.generate();
    return { score, map: readBarMap({ tickCache: generator.tickLookup }) };
}

const HEAD = '\\track "Guitarra" {instrument 27} \\staff{tabs} \\tuning (e4 b3 g3 d3 a2 e2) \\ts 4 4 \\tempo 120 ';

Deno.test("a written bend goes on in its tied note, also in the next bar", () => {
    const { score } = load(`${HEAD} 5.3.2 7.3{b (0 4)}.2 | -.3{b (4 0)}.2 5.3{v}.4 5.3.4 | r.1`);
    const [plain, bent] = readNotes(score.tracks[0], 0);
    assertEquals([plain.bend, plain.midi, plain.line], [false, 60, [[0, 0]]]);
    assertEquals([bent.bend, bent.tick, bent.ticks, bent.fret], [true, 1920, 3840, 7]);
    assertEquals([centsAt(bent.line, 0), centsAt(bent.line, 1920), centsAt(bent.line, 3840)], [0, 200, 0]);
    const next = readNotes(score.tracks[0], 1);
    assertEquals(next.map(({ vibrato }) => vibrato), [true, false]);
});

Deno.test("events and beats follow the repeats, and a chord does not weigh as many notes", () => {
    const { score, map } = load(`${HEAD} \\ro 5.3.1 | \\rc 2 (5.3 5.4 5.2 5.1).1 | 7.3.1`);
    const events = readEvents(score, map);
    assertEquals(events.map(({ start }) => start), [0, 2, 2, 2, 2, 4, 6, 6, 6, 6, 8]);
    assertAlmostEquals(events[1].weight, 0.5);
    assertEquals(readBeats(map).filter(({ isFirst }) => isFirst).map(({ bar, pass }) => [bar.index, pass]), [[0, 0], [1, 0], [0, 1], [1, 1], [2, 0]]);
});

/** Three bars with bends among many, one of them repeated */
function study(): { map: BarMap; notes: (bar: number) => ReturnType<typeof readNotes> } {
    const bars: string[] = Array.from({ length: 30 }, (_, i) => [3, 4, 20].includes(i) ? "5.3.2 7.3{b (0 4)}.2" : "5.3.1");
    bars[5] = `\\rc 2 ${bars[5]}`;
    const { score, map } = load(`${HEAD} \\ro ${bars.join(" | ")}`);
    return { map, notes: (bar) => readNotes(score.tracks[0], bar) };
}

Deno.test("only the bars with bends are heard, once each", () => {
    const { map, notes } = study();
    const { targets, ranges } = targetsOf(map, notes, (tick) => 10_000 + tick / 1.92, 90);
    // Bars 4 and 5 go together, and what repeats them is not heard again
    assertEquals(ranges.length, 2);
    assertEquals([ranges[0].from, ranges[0].to], [16, 21]);
    assert(secondsOf(ranges) < 10, `${secondsOf(ranges)}`);
    assertEquals(targets.filter(({ written }) => written.bend).map(({ bar }) => bar), [3, 4, 20]);
    assertAlmostEquals(targets[0].pace, 1.92);
    assertEquals(targetsOf(map, notes, (tick) => tick / 1.92, 90, { from: 10, to: 29 }).ranges.length, 1);
    // A video that ends before
    assertEquals(targetsOf(map, notes, (tick) => tick / 1.92, 20).targets.filter(({ written }) => written.bend).length, 2);
});

Deno.test("times in the heard pieces", () => {
    const pieces = [{ time: 10, pcm: new Float32Array(200) }, { time: 50, pcm: new Float32Array(100) }];
    assertEquals([10, 11.5, 50.5, 30, 52].map((time) => timeInPieces(pieces, 100, time)), [0, 1.5, 2.5, null, null]);
    // A note is looked for only inside its own piece
    const place = placeInPieces(pieces, 100, 50.2, 50.6)!;
    [place.start, place.end, place.from, place.to].forEach((value, i) => assertAlmostEquals(value, [2.2, 2.6, 2, 3][i]));
    assertEquals(placeInPieces(pieces, 100, 11.8, 50.1), null);
});

Deno.test("bars to measure come in parts to choose, with what is worth it ticked", () => {
    // Bends in bars 3 to 8, apart in 20, and only a short vibrato in 25
    const bars: string[] = Array.from({ length: 30 }, (_, i) => i >= 3 && i <= 8 || i === 20 ? "5.3.2 7.3{b (0 4)}.2" : i === 25 ? "5.3{v}.8 5.3.8 5.3.4 5.3.2" : "5.3.1");
    const { score, map } = load(`${HEAD} ${bars.join(" | ")}`);
    const notes = (bar: number) => readNotes(score.tracks[0], bar);
    const found = targetsOf(map, notes, (tick) => 10_000 + tick / 1.92, 90);
    const parts = partsOf(found.bars);
    assertEquals(parts.map(({ bars }) => bars), [[3, 4, 5, 6], [7, 8], [20], [25]]);
    assertEquals(parts.map(({ isSuggested }) => isSuggested), [true, true, true, false]);
    assertEquals([parts[0].bends, parts[3].vibratos, parts[3].reason], [4, 1, "Only short vibratos, too short to hear"]);
    // What was measured before is not suggested again
    const before = notes(20).filter(({ bend }) => bend).map((written) => ({ ...measured(20), tick: written.tick, string: written.string, midi: written.midi }));
    const again = partsOf(found.bars, before);
    assertEquals([again[2].isSuggested, again[2].reason, again[2].measured], [false, "Measured before", 1]);
});

Deno.test("only differences with the tab are said, not how it was heard", () => {
    assertEquals(differences({ flags: ["jumps", "bendHeight", "vibratoUnwritten"] }), ["bendHeight", "vibratoUnwritten"]);
    assertEquals(differences({ flags: ["jumps"] }), []);
});

function report(changes: Partial<Report> = {}): Report {
    const curve = Float32Array.from({ length: 200 }, (_, i) => i === 8 ? NaN : Math.min(300, i * 6));
    return {
        confidence: 0.95,
        start: 1.02,
        end: 2.02,
        startCents: 0,
        peakCents: 298,
        endCents: 5,
        bendFrom: 1.07,
        bendTo: 1.27,
        releaseFrom: 1.7,
        releaseTo: 1.85,
        vibratoStart: 1.4,
        vibratoHz: 5.64,
        vibratoCents: 24.4,
        tremoloHz: 9,
        tremoloDb: 3,
        tremoloRise: 0.4,
        flags: ["noAttack", "bendHeight"],
        curve,
        ...changes,
    };
}

Deno.test("a measured note is kept small, and says what the tab does not", () => {
    const { map, notes } = study();
    const target = targetsOf(map, notes, (tick) => tick / 1.92, 90).targets.find(({ written }) => written.bend)!;
    assertEquals(noteOf(target, 1, 2).bend, [0, 200, 200]);
    const note = keep(target, 1, report())!;
    assertEquals([note.bend, note.release, note.vibrato, note.tremolo], [[50, 250], [680, 830], { from: 380, hz: 5.6, cents: 24 }, undefined]);
    // One reading missing does not leave a hole: each point is the median of its block
    assertEquals([note.late, note.flags, note.curve.length, note.curve[2]], [38, ["bendHeight"], 50, 60]);
    const facts = factsOf(note, target.written);
    assertEquals(facts.map(({ name, text }) => `${name}: ${text}`), [
        "Bend: +1.49 tones in 200 ms (6.0 tones/s)",
        "Release: 1.47 tones in 150 ms (7.8 tones/s)",
        "Vibrato: 5.6 per second, ±24 cents",
        "Tab: the tab says 1 tone",
    ]);
    assertEquals(measuredOf([note], target.bar, target.written), note);
    assertEquals(measuredOf([note], target.bar, { ...target.written, midi: 63 }), undefined);
    assertAlmostEquals(measuredLine(note)[10][0], 38 + 200 * 1.92, 0.1);

    // What cannot be trusted, or bends as no string does
    assertEquals(keep(target, 1, report({ flags: ["unreliable"] })), null);
    assertEquals(keep(target, 1, report({ bendTo: 1.09 }))!.bend, undefined);
    const plain = { ...target, written: { ...target.written, bend: false, line: [[0, 0]] as [number, number][] } };
    assertEquals(keep(plain, 1, report({ flags: [] })), null);
    assert(keep(plain, 1, report({ flags: ["bendUnwritten"] })));
    assertEquals(keep(plain, 1, report({ flags: ["bendUnwritten"], confidence: 0.75 })), null);
    assertEquals(keep(plain, 1, report({ flags: ["bendUnwritten"], peakCents: -200 })), null);
    // A note too short for a vibrato does not miss it
    assertEquals(keep(target, 1, report({ flags: ["vibratoMissing"], end: 1.3 }))!.flags, []);
    assertEquals(keep(target, 1, report({ flags: ["vibratoMissing"] }))!.flags, ["vibratoMissing"]);
});

Deno.test("a side of the recording is only used when it is clearly better", () => {
    const [mix, left, right] = [report({ confidence: 0.8 }), report({ confidence: 0.83 }), report({ confidence: 0.97 })];
    assertEquals(bestReport([mix, left]), mix);
    assertEquals(bestReport([mix, left, right]), right);
    assertEquals(bestReport([report({ flags: ["unreliable"] }), left]), left);
    assertEquals(bestReport([left, report({ flags: ["unreliable"], confidence: 1 })]), left);
});

const measured = (bar: number, more: Partial<MeasuredNote> = {}): MeasuredNote => ({
    bar,
    tick: 0,
    string: 3,
    midi: 62,
    late: -10,
    pace: 1.92,
    curve: [0, 100, null, 200],
    start: 0,
    peak: 200,
    end: 200,
    bend: [10, 60],
    confidence: 0.9,
    flags: [],
    ...more,
});

Deno.test("measuring again replaces the same bars of the same track", () => {
    const before = [{ track: 0, source: "youtube-a", notes: [measured(1), measured(5)] }, { track: 2, source: "youtube-a", notes: [measured(1)] }];
    const after = mergeExpression(before, { track: 0, source: "youtube-b", notes: [measured(5, { peak: 90 })] }, [5, 6]);
    assertEquals(after.map(({ track, source, notes }) => [track, source, notes.map(({ bar, peak }) => [bar, peak])]), [[0, "youtube-b", [[5, 90]]], [2, "youtube-a", [[1, 200]]]]);
    assertEquals(mergeExpression(before, { track: 2, source: "x", notes: [] }, [1]).length, 1);
});

Deno.test("a repeated passage keeps independent durations and short estimates", () => {
    const { map, notes } = study();
    const all = targetsOf(map, notes, (tick) => tick / 1.92, 90, undefined, true);
    assert(all.targets.some((t) => t.pass === 1 && !t.written.bend));
    const a = measured(1, { pass: 0, durationMs: 440 });
    const b = measured(1, { pass: 1, durationMs: 500, curve: [0, null, 20], estimated: [[0, 2]] });
    const merged = mergeExpression([{ track: 0, source: "a", notes: [a, b] }], { track: 0, source: "a", notes: [] }, [1], new Set(["1:0"]));
    assertEquals(merged[0].notes, [b]);
    assertEquals(measuredLine(b)[1][1], 10);
    assertEquals(b.curve[1], null);
});

Deno.test("a project keeps the measurements and refuses broken ones", () => {
    const song = (expression: unknown) => ({
        version: 1,
        title: "Patio",
        artist: "",
        folder: ["Prueba"],
        score: { key: crypto.randomUUID(), filename: "a.gp", size: 5 },
        media: [],
        youtube: [],
        cues: [],
        practice: { expression },
    });
    const good = [{ track: 0, source: "youtube-M7lc1UVf-VE", notes: [measured(1)] }];
    assertEquals(manifest.parse(song(good)).practice.expression, good);
    const v2 = [{ ...good[0], notes: [measured(1, { pass: 1, durationMs: 330, endUncertain: true, curve: [0, null, 20], estimated: [[0, 2]] })] }];
    assertEquals(manifest.parse(song(v2)).practice.expression, v2);
    assertEquals(manifest.parse(song(undefined)).practice.expression, undefined);
    for (const notes of [[measured(-1)], [measured(1, { bend: [60, 10] })], [measured(1, { curve: Array(1501).fill(0) })], Array(50).fill(measured(1, { curve: Array(1500).fill(0) }))]) {
        assertThrows(() => manifest.parse(song([{ ...good[0], notes }])));
    }
    assertThrows(() => manifest.parse(song([...good, ...good])));
});

Deno.test("another score keeps the measurements of the bars that are the same", () => {
    const data = { cues: [], practice: { expression: [{ track: 0, source: "youtube-a", notes: [measured(1), measured(5)] }, { track: 1, source: "youtube-a", notes: [measured(1)] }] } };
    const track = (index: number, name: string) => ({ index, name, program: 27, isPercussion: false, tuning: [64, 59] });
    const bars = (forms: string[]) => forms.map((form) => ({ form, music: form }));
    const change = { before: bars(["a", "b", "c", "d", "e", "f"]), after: bars(["a", "b", "x", "d", "e", "f"]) };
    assertEquals(firstUnsureBar(change.before, change.after), 2);
    followScore(data, { before: [track(0, "Solo"), track(1, "Coro")], after: [track(0, "Nueva"), track(1, "Solo")] }, change);
    assertEquals(data.practice.expression.map(({ track, notes }) => [track, notes.map(({ bar }) => bar)]), [[1, [1]]]);
});

Deno.test("measured bars are told in runs, as people count them", () => {
    assertEquals(barRuns([5]), "bar 6");
    assertEquals(barRuns([17, 5, 6, 7, 8, 17]), "bars 6–9 and 18");
    assertEquals(barRuns([0, 2, 3, 9]), "bars 1, 3–4 and 10");
});

Deno.test("the next block caps only the previous string, on the elapsed recording clock", () => {
    const a = measured(1, { durationMs: 600, late: -20, pace: 2, curve: Array(30).fill(200) });
    const chord = { ...a, string: 2 };
    const next = measured(2, { durationMs: 250, late: 10, pace: 1 });
    reconcileStrings([{ time: 19.75, measured: a }, { time: 19.75, measured: chord }, { time: 20, measured: next }]);
    assertEquals([a.durationMs, a.endUncertain, a.curve.length], [270, true, 14]);
    assertEquals([chord.durationMs, next.durationMs], [600, 250]);
    const collision = measured(3, { durationMs: 200, late: 0 });
    reconcileStrings([{ time: 20, measured: collision }, { time: 20, measured: next }]);
    assertEquals(collision.flags, ["uncertain"]);
});

Deno.test("a shared contour cannot assert a discrepancy for one string", () => {
    const { map, notes } = study();
    const [target] = targetsOf(map, notes, (tick) => tick / 1.92, 90).targets;
    const kept = keep(target, 1, report({ sharedPitch: true, confidence: 0.9, flags: ["bendMissing"] }), true)!;
    assertEquals(kept.flags, ["unison"]);
    assertEquals(differences(kept), []);
});
