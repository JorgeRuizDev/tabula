// CA-R48: how long each note lasted, and the bends and vibratos of the musician, told once it has rung.
import { assert, assertEquals } from "jsr:@std/assert@^1.0.17";
import type { Report } from "../../src/features/pitch/pitch.ts";
import { describe } from "../../src/features/listen/listen-marks.ts";
import { type Comparison, DEFAULT_MARGINS, marginFor } from "../../src/features/listen/listen-match.ts";
import { summarize } from "../../src/features/listen/listen-summary.ts";
import { AROUND_MS, attackCents, bendTimes, judgeTechnique, noteFor, type Technique, type TechniqueVerdict } from "../../src/features/listen/listen-technique.ts";
import { measurePhrase } from "../../src/features/pitch/pitch-phrase.ts";

const bend: Technique = { bend: [0, 200, 200], ticks: 960, midi: 60 };
const vibrato: Technique = { vibrato: true, ticks: 960, midi: 60 };
const plain: Technique = { ticks: 960, midi: 60 };
/** Up in 120 ms and held */
const UP: [number, number][] = [[0, 0], [120, 200], [500, 200]];

function report(change: Partial<Report> = {}): Report {
    return {
        confidence: 0.9,
        start: 0.15,
        end: 0.65,
        startCents: 0,
        peakCents: 200,
        endCents: 200,
        bendFrom: 0.17,
        bendTo: 0.27,
        releaseFrom: NaN,
        releaseTo: NaN,
        vibratoStart: NaN,
        vibratoHz: NaN,
        vibratoCents: NaN,
        tremoloHz: NaN,
        tremoloDb: NaN,
        tremoloRise: NaN,
        flags: [],
        curve: new Float32Array(),
        ...change,
    };
}

/** Without the picture. Lines are empty when it was not judged. */
function said(verdict: TechniqueVerdict): { state: string; lines: string[]; shape?: string; isShort?: boolean } {
    if (verdict.state !== "hit" && verdict.state !== "off") {
        return { state: verdict.state, lines: [] };
    }
    const { state, lines, shape, isShort } = verdict;
    return { state, lines, shape, isShort };
}

const judge = (technique: Technique, change?: Partial<Report>, lengthMs = 500, line = UP) => said(judgeTechnique(technique, report(change), lengthMs, line));

Deno.test("CA-R48 the margin in time is smaller between fast notes", () => {
    const margins = { ...DEFAULT_MARGINS, ms: 40, share: 25 };
    // Quarters at 120: the whole margin. Sixteenths at 120 and at 180: a quarter of the way.
    assertEquals(marginFor(margins, 500), 40);
    assertEquals(marginFor(margins, 125), 31.25);
    assertEquals(marginFor(margins, 83.3), 20.825);
    assertEquals(marginFor(margins, Infinity), 40);
});

Deno.test("CA-R48 a bend that reaches its height, and one that stays short", () => {
    assertEquals(judge(bend), { state: "hit", lines: ["bend 1 tone ✓"], shape: "good", isShort: false });
    assertEquals(judge(bend, { peakCents: 110, flags: ["bendHeight"] }).lines, ["bend short: 0.55 tones of 1 tone"]);
    assertEquals(judge(bend, { peakCents: 300, flags: ["bendHeight"] }).lines, ["bend over: 1.5 tones, not 1 tone"]);
    assertEquals(judge(bend, { peakCents: 5, flags: ["bendMissing"] }), { state: "off", lines: ["bend not heard"], shape: "off", isShort: false });
});

Deno.test("CA-R48 a bend in its time: up when written, held, and released when written", () => {
    assertEquals(bendTimes(UP), { up: 120, down: null });
    assertEquals(bendTimes([[0, 0], [100, 200], [300, 200], [400, 0]]), { up: 100, down: 300 });
    // Up 280 ms after the attack, written at 120: the margin is 100 ms in a note of half a second
    assertEquals(judge(bend, { bendTo: 0.43 }).lines, ["bend late: up at 280 ms, not 120 ms"]);
    assertEquals(judge(bend, { bendTo: 0.2 }).state, "hit");
    // Written to get up by the end, earlier is good, later is not
    const slow: [number, number][] = [[0, 0], [500, 200]];
    assertEquals(judge(bend, { bendTo: 0.3 }, 500, slow).state, "hit");
    assertEquals(judge(bend, { bendTo: 0.3 }, 500, [[0, 0], [400, 200], [500, 200]]).lines, ["bend early: up at 150 ms, not 400 ms"]);
    // Let down at 250 ms of 500
    assertEquals(judge(bend, { releaseFrom: 0.4, endCents: 0 }).lines, ["bend held 250 ms of 500 ms"]);
    const release: [number, number][] = [[0, 0], [100, 200], [300, 200], [400, 0]];
    const bent: Technique = { ...bend, bend: [0, 200, 0] };
    assertEquals(judge(bent, { releaseFrom: 0.45, endCents: 0 }, 500, release).state, "hit");
    assertEquals(judge(bent, { releaseFrom: 0.2, endCents: 0 }, 500, release).lines, ["released early: at 50 ms, not 300 ms"]);
    assertEquals(judge(bent, {}, 500, release).lines, ["not released"]);
});

Deno.test("CA-R48 a note that lasts, and one cut short", () => {
    assertEquals(judge(plain, { peakCents: 0, endCents: 0 }, 500, [[0, 0]]), { state: "hit", lines: [], shape: "none", isShort: false });
    // 200 of 500 ms is cut; 400 of 500 lasted, as the string fades
    assertEquals(judge(plain, { peakCents: 0, end: 0.35 }, 500, [[0, 0]]), { state: "off", lines: ["short: 200 ms of 500 ms"], shape: "none", isShort: true });
    assertEquals(judge(plain, { peakCents: 0, end: 0.55 }, 500, [[0, 0]]).state, "hit");
    // A whole note of three seconds rings a second at least, and an end that cannot be heard is not judged
    assertEquals(judge(plain, { peakCents: 0, end: 1.2 }, 3000, [[0, 0]]).state, "hit");
    assertEquals(judge(plain, { peakCents: 0, end: 0.9 }, 3000, [[0, 0]]).lines, ["short: 750 ms of 3.0 s"]);
    assertEquals(judge(plain, { peakCents: 0, end: 0.35, endUncertain: true }, 500, [[0, 0]]).state, "hit");
});

Deno.test("CA-R48 a vibrato that is there or not, and a note that was not heard well", () => {
    assertEquals(judge(vibrato, { peakCents: 0 }).lines, ["vibrato ✓"]);
    assertEquals(judge(vibrato, { flags: ["vibratoMissing"] }), { state: "off", lines: ["no vibrato"], shape: "off", isShort: false });
    assertEquals(judgeTechnique(vibrato, report({ flags: ["unreliable"], confidence: 0.3 }), 500), { state: "unjudged" });
    // What it does say of an unclear note is its length
    assertEquals(judge(vibrato, { flags: ["unreliable", "vibratoMissing"], end: 0.3 }), { state: "off", lines: ["short: 150 ms of 500 ms"], shape: "none", isShort: true });
    assertEquals(judge(vibrato, { flags: ["unreliable"] }).state, "unjudged");
    assertEquals(judgeTechnique(vibrato, undefined, 500), { state: "unjudged" });
    // The analyzer gets the note at its fret, from the attack, at most four seconds
    assertEquals(noteFor(bend, 9000), { start: 0.15, end: 4.15, midi: 60, bend: [0, 200, 200], vibrato: undefined });
});

Deno.test("CA-R48 under the note and in the lap, after the rhythm and the pitch", () => {
    const target = { key: "a", at: 0, midi: 60 };
    const played: Comparison = { target, timing: { state: "hit", value: 3 }, pitch: { state: "hit", value: 2 } };
    const good = { state: "hit" as const, lines: ["bend 1 tone ✓"], shape: "good" as const, isShort: false };
    assertEquals(describe({ ...played, technique: { state: "pending" } })?.lines, ["✓"]);
    assertEquals(describe({ ...played, technique: good }), { lines: ["✓", "bend 1 tone ✓"], tone: "good" });
    assertEquals(describe({ ...played, technique: { state: "off", lines: ["no vibrato"], shape: "off", isShort: false } }), { lines: ["no vibrato"], tone: "off" });
    const late: Comparison = { ...played, timing: { state: "off", value: 80 }, technique: { state: "off", lines: ["bend not heard"], shape: "off", isShort: false } };
    assertEquals(describe(late)?.lines, ["80 ms late", "bend not heard"]);
    const cut: Comparison = { ...played, technique: { state: "off", lines: ["short: 200 ms of 500 ms"], shape: "none", isShort: true } };
    const lap = summarize(1, [
        { bar: 0, comparison: { ...played, technique: good } },
        { bar: 1, comparison: late },
        { bar: 1, comparison: cut },
        { bar: 1, comparison: { ...played, technique: { state: "unjudged" } } },
    ], []);
    assertEquals([lap.techniques, lap.shaped, lap.lengths, lap.short], [2, 1, 3, 1]);
    assertEquals(lap.bars.map(({ bar, techniques, shaped, short }) => [bar, techniques, shaped, short]), [[0, 1, 1, 0], [1, 1, 0, 1]]);
});

const RATE = 48000;

/**
 * What the input keeps of a plucked note: from a little before its attack to a little after its written end.
 * @param seconds How long it sounds
 */
function piece(midi: number, seconds: number, cents: (s: number) => number, tuning = 0, written = seconds): Float32Array {
    const lead = AROUND_MS / 1000;
    const pcm = new Float32Array(Math.round((lead * 2 + written) * RATE));
    let phase = 0;
    let seed = 7;
    for (let i = 0; i < pcm.length; i++) {
        pcm[i] = 0.004 * ((seed = (seed * 48271) % 2147483647) / 2147483647 - 0.5);
        const s = i / RATE - lead;
        if (s < 0 || s > seconds) {
            continue;
        }
        phase = (phase + 440 * 2 ** ((midi - 69 + (cents(s) + tuning) / 100) / 12) / RATE) % 1;
        let wave = 0;
        for (let h = 1; h <= 6; h++) {
            wave += Math.sin(2 * Math.PI * h * phase) / h;
        }
        pcm[i] += 0.3 * wave * Math.min(1, s / 0.004) * Math.exp(-0.8 * s) * Math.min(1, (seconds - s) / 0.01);
    }
    return pcm;
}

async function hear(technique: Technique, seconds: number, cents: (s: number) => number, { tuning = 0, written = seconds, line = UP } = {}) {
    const { reports } = await measurePhrase([piece(technique.midi, seconds, cents, tuning, written)], RATE, [noteFor(technique, written * 1000)], [0], tuning);
    return said(judgeTechnique(technique, reports[0], written * 1000, line));
}

const up = (to: number, at = 0.1) => (s: number) => to * Math.min(1, Math.max(0, (s - at) / 0.12));

Deno.test("CA-R48 heard by the analyzer: the bend arrives, stays short, is late or is not there", async () => {
    const written: Technique = { bend: [0, 200, 200], ticks: 960, midi: 67 };
    const line: [number, number][] = [[0, 0], [220, 200], [800, 200]];
    assertEquals((await hear(written, 0.8, up(200), { line })).state, "hit");
    // A guitar 15 cents high bends as much, and its attack is high
    assertEquals((await hear(written, 0.8, up(200), { tuning: 15, line })).state, "hit");
    const { reports } = await measurePhrase([piece(67, 0.8, up(200), 15)], RATE, [noteFor(written, 800)], [0], 0);
    const cents = attackCents(written, reports[0])!;
    assert(Math.abs(cents - 15) < 6, String(cents));
    const short = await hear(written, 0.8, up(100), { line });
    assert(short.state === "off" && short.lines[0]?.startsWith("bend short"), JSON.stringify(short));
    const late = await hear(written, 0.8, up(200, 0.4), { line });
    assert(late.state === "off" && late.lines.some((one) => one.startsWith("bend late")), JSON.stringify(late));
    assertEquals((await hear(written, 0.8, () => 0, { line })).lines, ["bend not heard"]);
});

Deno.test("CA-R48 heard by the analyzer: a vibrato, a note held still and one cut short", async () => {
    const written: Technique = { vibrato: true, ticks: 1920, midi: 64 };
    assertEquals((await hear(written, 1.2, (s) => s > 0.15 ? 35 * Math.sin(2 * Math.PI * 5.5 * s) : 0)).lines, ["vibrato ✓"]);
    assertEquals((await hear(written, 1.2, () => 0)).lines, ["no vibrato"]);
    const note: Technique = { ticks: 960, midi: 64 };
    assertEquals(await hear(note, 0.8, () => 0, { line: [[0, 0]] }), { state: "hit", lines: [], shape: "none", isShort: false });
    const cut = await hear(note, 0.25, () => 0, { written: 0.8, line: [[0, 0]] });
    assert(cut.state === "off" && cut.isShort && cut.lines[0]?.startsWith("short: 2"), JSON.stringify(cut));
});
