// A free solo played behind the beat: each bar is measured where it sounds, and not where it is written.
import { assert } from "jsr:@std/assert@^1.0.17";
import type { Note, Report } from "../../src/features/pitch/pitch.ts";
import { Measurer } from "../../src/features/pitch/pitch-measure.ts";
import { realign } from "../../src/features/sync/realign.ts";

const RATE = 44100;
const BEAT = 60 / 64;
const BAR = 4 * BEAT;

/** Phrases of six notes, each one later than written by up to `lag`, over a soft pad */
function solo(lag: number): { pcm: Float32Array; written: Note[] } {
    let seed = 7;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const pcm = new Float32Array(70 * RATE);
    const written: Note[] = [];
    let t = 1;
    let late = 0;
    for (let i = 0; i < 48; i++) {
        if (i % 6 === 0) {
            late = lag * random();
        }
        const length = BEAT * [0.5, 1, 1, 2, 0.5, 1.5][i % 6];
        const midi = 62 + [0, 3, 5, 7, 10, 12][(i * 5) % 6];
        const bend = i % 3 === 1 ? 200 : 0;
        const vibrato = i % 6 === 3;
        written.push({ start: t, end: t + length, midi, bend: bend ? [0, bend, bend] : undefined, vibrato });
        const at = Math.round((t + late + (random() - 0.5) * 0.12) * RATE);
        let phase = 0;
        for (let k = 0; k < length * RATE * 0.95 && at + k < pcm.length; k++) {
            const s = k / RATE;
            const cents = (bend ? bend * Math.min(1, Math.max(0, (s - 0.08) / 0.15)) : 0) + (vibrato && s > 0.3 ? 30 * Math.sin(2 * Math.PI * 5.5 * s) : 0);
            phase = (phase + 440 * 2 ** ((midi - 69 + cents / 100) / 12) / RATE) % 1;
            const wave = Math.sin(2 * Math.PI * phase) + 0.5 * Math.sin(4 * Math.PI * phase) + 0.3 * Math.sin(6 * Math.PI * phase);
            pcm[at + k] += 0.3 * wave * Math.min(1, s / 0.004) * Math.exp(-0.6 * s);
        }
        t += length;
    }
    for (let i = 0; i < pcm.length; i++) {
        const s = i / RATE;
        pcm[i] += 0.04 * (Math.sin(2 * Math.PI * 146.8 * s) + Math.sin(2 * Math.PI * 220 * s) + Math.sin(2 * Math.PI * 174.6 * s));
    }
    return { pcm, written };
}

/** Notes that seem to be played otherwise than written, although they are not */
const wrong = (reports: Report[]) => reports.filter(({ flags }) => flags.some((flag) => !["noAttack", "jumps"].includes(flag))).length;

async function measure(lag: number) {
    const { pcm, written } = solo(lag);
    const measurer = new Measurer(pcm, RATE);
    const run = (notes: Note[]) => Promise.resolve(measurer.analyze(notes, 0).notes);
    const before = await run(written);
    const shifts = await realign(written.map((note) => ({ note, group: Math.floor((note.start - 1) / BAR), from: 0, to: pcm.length / RATE })), run, before);
    const after = await run(written.map((note, i) => ({ ...note, start: note.start + shifts[i], end: note.end + shifts[i] })));
    return { before: wrong(before), after: wrong(after), shifts };
}

Deno.test("a solo in time is not moved", async () => {
    const { before, after, shifts } = await measure(0);
    // Each note sounds up to 0.06 s away from where it is written: one may be put right
    assert(shifts.filter(Boolean).length <= 2, `${shifts.filter(Boolean).length} moved`);
    assert(after <= before);
});

Deno.test("a solo behind the beat is measured where it sounds", async () => {
    for (const lag of [0.35, 0.6]) {
        const { before, after, shifts } = await measure(lag);
        console.log(`up to ${lag} s late: ${before} notes wrong before, ${after} after`);
        assert(before >= 4, `${before}`);
        assert(after <= before / 3, `${after} wrong after`);
        assert(shifts.every((shift) => shift >= -0.25), "it does not go the other way");
    }
});

Deno.test("notes stay inside the piece where they were heard", async () => {
    const { pcm, written } = solo(0.6);
    const measurer = new Measurer(pcm, RATE);
    const run = (notes: Note[]) => Promise.resolve(measurer.analyze(notes, 0).notes);
    // Each note was heard with little around it
    const placed = written.map((note) => ({ note, group: Math.floor((note.start - 1) / BAR), from: note.start - 0.3, to: note.end + 0.3 }));
    const shifts = await realign(placed, run);
    placed.forEach(({ note, from, to }, i) => assert(note.start + shifts[i] >= from && note.end + shifts[i] <= to));
});
