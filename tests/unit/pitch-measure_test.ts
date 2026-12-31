// How a written note was played, heard in a mix where other instruments sound too.
import { assert, assertAlmostEquals, assertEquals } from "jsr:@std/assert@^1.0.17";
import type { Note } from "../../src/features/pitch/pitch.ts";
import { Measurer } from "../../src/features/pitch/pitch-measure.ts";

const RATE = 44100;

interface Played {
    start: number;
    length: number;
    midi: number;
    /** Cents over the note at each second of it */
    cents?: (s: number) => number;
    level?: number;
}

/** A plucked string for each note, over a pad that holds `pad` (midi notes) the whole time */
function record(notes: Played[], seconds: number, pad: number[] = [], padLevel = 0.05): Float32Array {
    let seed = 3;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const pcm = new Float32Array(seconds * RATE);
    for (const { start, length, midi, cents = () => 0, level = 0.3 } of notes) {
        const at = Math.round(start * RATE);
        let phase = 0;
        for (let k = 0; k < length * RATE && at + k < pcm.length; k++) {
            const s = k / RATE;
            phase = (phase + (440 * 2 ** ((midi - 69 + cents(s) / 100) / 12)) / RATE) % 1;
            let wave = 0;
            for (let h = 1; h <= 6; h++) {
                wave += Math.sin(2 * Math.PI * h * phase) / h;
            }
            pcm[at + k] += level * wave * Math.min(1, s / 0.004) * Math.exp(-0.8 * s) * Math.min(1, (length - s) / 0.01);
        }
    }
    for (let i = 0; i < pcm.length; i++) {
        const s = i / RATE;
        for (const midi of pad) {
            pcm[i] += padLevel * Math.sin(2 * Math.PI * 440 * 2 ** ((midi - 69) / 12) * s);
        }
        // Brushes on a snare
        pcm[i] += 0.01 * (random() - 0.5);
    }
    return pcm;
}

/** Notes one after another, from second 1 */
function phrase(list: Omit<Played, "start">[]): { played: Played[]; written: Note[] } {
    let t = 1;
    const played: Played[] = [];
    for (const note of list) {
        played.push({ ...note, start: t });
        t += note.length;
    }
    return { played, written: played.map(({ start, length, midi }) => ({ start, end: start + length, midi })) };
}

const bendUp = (to: number) => (s: number) => to * Math.min(1, Math.max(0, (s - 0.1) / 0.12));
const vibrato = (s: number) => (s > 0.15 ? 35 * Math.sin(2 * Math.PI * 5.5 * s) : 0);

Deno.test("plain notes in tune are measured without differences", () => {
    const { played, written } = phrase([62, 65, 67, 69, 72, 74].map((midi) => ({ midi, length: 0.5 })));
    const { tuning, notes } = new Measurer(record(played, 5), RATE).analyze(written);
    assertAlmostEquals(tuning, 0, 8);
    for (const report of notes) {
        assert(!report.flags.includes("unreliable"), report.flags.join());
        assertEquals(report.flags.filter((flag) => flag !== "noAttack"), []);
        assertAlmostEquals(report.startCents, 0, 10);
    }
});

Deno.test("the tuning of the recording is found from the plain notes", () => {
    const { played, written } = phrase([60, 62, 64, 65, 67, 69, 71].map((midi) => ({ midi, length: 0.4, cents: () => 25 })));
    const { tuning, notes } = new Measurer(record(played, 5), RATE).analyze(written);
    assertAlmostEquals(tuning, 25, 8);
    assert(notes.every(({ startCents }) => Math.abs(startCents) < 12));
});

Deno.test("a bend is measured, and one that is not played is told", () => {
    const { played, written } = phrase([
        { midi: 67, length: 0.4 },
        { midi: 69, length: 0.8, cents: bendUp(200) },
        { midi: 67, length: 0.4 },
        { midi: 69, length: 0.8 },
        { midi: 72, length: 0.4 },
    ]);
    written[1].bend = [0, 200, 200];
    written[3].bend = [0, 200, 200];
    const { notes } = new Measurer(record(played, 5), RATE).analyze(written, 0);
    const bent = notes[1];
    assertAlmostEquals(bent.startCents, 0, 15);
    assertAlmostEquals(bent.peakCents, 200, 15);
    assert(bent.bendTo > bent.bendFrom);
    assertEquals(bent.flags.filter((flag) => flag !== "noAttack"), []);
    assert(notes[3].flags.includes("bendMissing"), notes[3].flags.join());
});

Deno.test("a fast bend is one note, not two", () => {
    // A tone and a half in 80 ms. Faster than the 46 ms the tracker looks at is not seen.
    const fast = (s: number) => 300 * Math.min(1, Math.max(0, (s - 0.08) / 0.08));
    const { played, written } = phrase([{ midi: 64, length: 0.4 }, { midi: 66, length: 0.7, cents: fast }, { midi: 64, length: 0.4 }]);
    written[1].bend = [0, 300, 300];
    const { notes } = new Measurer(record(played, 4), RATE).analyze(written, 0);
    assertAlmostEquals(notes[1].peakCents, 300, 20);
    assertAlmostEquals(notes[1].startCents, 0, 40);
    assert(!notes[1].flags.includes("jumps"), notes[1].flags.join());
});

Deno.test("a vibrato is measured, with its speed and width", () => {
    const { played, written } = phrase([{ midi: 64, length: 0.4 }, { midi: 69, length: 1.4, cents: vibrato }, { midi: 67, length: 0.4 }]);
    written[1].vibrato = true;
    const { notes } = new Measurer(record(played, 4), RATE).analyze(written, 0);
    const report = notes[1];
    assertAlmostEquals(report.vibratoHz, 5.5, 0.6);
    assertAlmostEquals(report.vibratoCents, 35, 12);
    assert(!report.flags.includes("vibratoMissing"));
    assertAlmostEquals(report.peakCents, 0, 20);
});

Deno.test("a guitar under a louder pad a third away is still followed", () => {
    const { played, written } = phrase([64, 67, 69, 71, 72].map((midi) => ({ midi, length: 0.6, level: 0.15 })));
    const pcm = record(played, 5, [60, 64, 67, 72], 0.08);
    const { notes } = new Measurer(pcm, RATE).analyze(written, 0);
    const heard = notes.filter(({ flags }) => !flags.includes("unreliable"));
    assert(heard.length >= 4, `${heard.length} heard`);
    assert(heard.every(({ startCents }) => Math.abs(startCents) < 15), heard.map(({ startCents }) => startCents).join());
});

Deno.test("a note that does not sound is not trusted", () => {
    const { played, written } = phrase([62, 65, 67].map((midi) => ({ midi, length: 0.5 })));
    // The second one is not played
    const { notes } = new Measurer(record([played[0], played[2]], 4), RATE).analyze(written, 0);
    assert(notes[1].flags.includes("unreliable") || notes[1].confidence < 0.5, notes[1].flags.join());
    assert(!notes[0].flags.includes("unreliable"));
});

Deno.test("the next note played early does not bend the end of this one", () => {
    const { played, written } = phrase([{ midi: 64, length: 0.6 }, { midi: 67, length: 0.6 }, { midi: 64, length: 0.6 }]);
    // Played 0.15 s early, while it is written later
    played[1].start -= 0.15;
    played[1].length += 0.15;
    played[0].length -= 0.15;
    const { notes } = new Measurer(record(played, 4), RATE).analyze(written, 0);
    assertAlmostEquals(notes[0].endCents, 0, 15);
    assert(!notes[0].flags.some((flag) => flag.startsWith("bend")), notes[0].flags.join());
});

Deno.test("a sustained second guitar cannot replace the bend", () => {
    const lead = { start: 1, length: 1, midi: 69, cents: bendUp(200), level: 0.15 };
    const other = { start: 0.7, length: 1.55, midi: 72, level: 0.3 };
    const note: Note = { start: 1, end: 2, midi: 69, bend: [0, 200, 200] };
    const [report] = new Measurer(record([lead, other], 3), RATE).analyze([note], 0, true).notes;
    assertAlmostEquals(report.peakCents, 200, 20);
    assert(!report.flags.includes("unreliable"));
    const [simultaneous] = new Measurer(record([lead, { ...other, start: 1 }], 3), RATE).analyze([note], 0, true).notes;
    assert(simultaneous.flags.includes("unreliable") || Math.abs(simultaneous.peakCents - 200) < 20);
});

Deno.test("sustain across a new attack is distinct from a rest or a clean transition", async () => {
    const { measurePhrase } = await import("../../src/features/pitch/pitch-phrase.ts");
    const notes = [{ start: 1, end: 1.5, midi: 69 }, { start: 1.5, end: 2, midi: 72 }];
    for (const length of [0.4, 0.5, 0.6]) {
        const pcm = record([{ start: 1, length, midi: 69 }, { start: 1.5, length: 0.5, midi: 72 }], 3);
        const { reports: [a, b] } = await measurePhrase([pcm], RATE, notes, [0, 1], 0);
        assertAlmostEquals(a.end - b.start, length - 0.5, 0.025);
        assert(!a.endUncertain && !b.startUncertain);
    }
});

Deno.test("a doubled attack keeps a single shared gesture in either string order", async () => {
    const { measurePhrase } = await import("../../src/features/pitch/pitch-phrase.ts");
    const plain = { start: 1, end: 1.6, midi: 64, string: 3 };
    const gesture = { ...plain, string: 2, vibrato: true };
    const pcm = record([{ ...plain, length: 0.6, cents: vibrato }], 3);
    for (const notes of [[plain, gesture], [gesture, plain]]) {
        const { reports, shifts } = await measurePhrase([pcm], RATE, notes, [0, 0], 0);
        const lead = reports[notes.indexOf(gesture)];
        assertEquals(shifts[0], shifts[1]);
        assert(lead.confidence >= 0.7 && lead.sharedPitch);
        assertAlmostEquals(lead.vibratoHz, 5.5, 0.5);
        assert(reports[notes.indexOf(plain)].confidence < 0.7);
    }
});

Deno.test("successive attacks on one string end the tail, even across a bar line", async () => {
    const { measurePhrase } = await import("../../src/features/pitch/pitch-phrase.ts");
    for (const midi of [69, 72]) {
        const notes = [{ start: 1, end: 1.5, midi: 69, string: 2 }, { start: 1.5, end: 2, midi, string: 2 }];
        const pcm = record([{ start: 1, length: 0.6, midi: 69 }, { start: 1.5, length: 0.5, midi }], 3);
        const { reports: [a, b] } = await measurePhrase([pcm], RATE, notes, [0, 1], 0);
        assert(!a.flags.includes("unreliable") && !b.flags.includes("unreliable"));
        assert(a.confidence >= 0.7 && b.confidence >= 0.7);
        assertAlmostEquals(a.end, b.start, 0.01);
        assertAlmostEquals(a.curve.length * 0.005, a.end - a.start, 0.001);
    }
});
