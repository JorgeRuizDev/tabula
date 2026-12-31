/**
 * Makes the small piano and strings of the app. The piano is Salamander Grand Piano
 * (CC BY 3.0, Alexander Holm) and the strings are VSCO 2 Community Edition (CC0, Versilian Studios).
 * deno run -A audio-engine/pack-notes.ts <folder of the piano> <folder of the strings>
 */
import { Biquad } from "../../src/audio/filters.ts";
import { RATE, readAudio, type Sides, Tape, writeTable } from "./recording.ts";

const [pianoFolder, stringsFolder] = Deno.args;
/** Start, length, MIDI pitch and, for a sound that can go on, where its loop starts */
type Note = [at: number, length: number, midi: number, loop?: number];
const STEPS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, "F#": 6, G: 7, A: 9, B: 11 };
const midiOf = (name: string, shift: number) => STEPS[name.slice(0, -1)] + 12 * (Number(name.at(-1)) + 1 + shift);

const split = (x: Float32Array): Sides => [x.filter((_, i) => i % 2 === 0), x.filter((_, i) => i % 2 === 1)];
const rmsOf = (sides: Sides, from: number, to: number) => Math.sqrt(sides.reduce((sum, side) => sum + side.subarray(from, to).reduce((s, x) => s + x * x, 0), 0) / (2 * (to - from)));
const peakOf = (sides: Sides) => sides.reduce((most, side) => side.reduce((m, x) => Math.max(m, Math.abs(x)), most), 0);

/** The pitch really played, near the one in the name of the file */
function tune(sides: Sides, midi: number, from: number): number {
    const x = sides[0].subarray(from, from + RATE).map((v, i) => v + sides[1][from + i]);
    const period = RATE / (440 * 2 ** ((midi - 69) / 12));
    // Several periods away, so that a cent is more than a sample
    const turns = Math.max(1, Math.round(1200 / period));
    let best = -Infinity, lag = turns * period;
    // Not so far as the next period, which looks the same
    const reach = Math.min(70, Math.floor(540 / turns));
    for (let cents = -reach; cents <= reach; cents++) {
        const at = turns * period * 2 ** (cents / 1200), whole = Math.floor(at), part = at - whole;
        let sum = 0, power = 0;
        for (let i = 0; i + whole + 1 < x.length; i += 3) {
            const later = x[i + whole] * (1 - part) + x[i + whole + 1] * part;
            sum += x[i] * later;
            power += later * later;
        }
        sum /= Math.sqrt(power + 1e-12);
        if (sum > best) {
            [best, lag] = [sum, at];
        }
    }
    return midi - 12 * Math.log2(lag / (turns * period));
}

/** Ends in silence */
function fade(sides: Sides, share: number): void {
    for (const side of sides) {
        const n = Math.round(share * side.length);
        for (let i = 0; i < n; i++) {
            side[side.length - 1 - i] *= 0.5 - 0.5 * Math.cos(Math.PI * i / n);
        }
    }
}

const tables: Record<string, Note[][]> = { piano: [], strings: [] };

const piano = new Tape();
for (const layer of [5, 11]) {
    const names = ["A0", ...[1, 2, 3, 4, 5, 6, 7].flatMap((octave) => [`C${octave}`, `F#${octave}`]), "C8"];
    const notes = await Promise.all(names.map(async (name) => {
        const midi = midiOf(name, 0);
        const all = split(await readAudio(`${pianoFolder}/${name}v${layer}.flac`, 2));
        const limit = 0.04 * peakOf(all);
        const start = Math.max(0, all[0].findIndex((x, i) => Math.abs(x) + Math.abs(all[1][i]) > limit) - 90);
        const length = Math.round(RATE * Math.min(7.5, Math.max(1.2, 7.5 - (midi - 36) * 0.09)));
        const sides = all.map((side) => side.slice(start, start + length)) as Sides;
        for (const side of sides) {
            for (let i = 0; i < 60; i++) {
                side[i] *= i / 60;
            }
        }
        fade(sides, 0.5);
        const played = midi > 43 && midi < 85 ? tune(sides, midi, 4000) : midi;
        return { midi: played, sides, loud: rmsOf(sides, 0, RATE) };
    }));
    // The keys keep their balance, and both layers give the same: how strong it sounds is for who plays it
    const middle = notes.map(({ loud }) => loud).sort((a, b) => a - b)[notes.length >> 1];
    const gain = Math.min(0.1 / middle, 0.89 / Math.max(...notes.map(({ sides }) => peakOf(sides))));
    console.log(`piano ${layer}: ${notes.map(({ midi }) => midi.toFixed(2)).join(" ")} · body ${(20 * Math.log10(gain * middle)).toFixed(1)} dB`);
    tables.piano.push(notes.map(({ midi, sides }) => {
        for (const side of sides) {
            for (let i = 0; i < side.length; i++) {
                side[i] *= gain;
            }
        }
        return [piano.add(sides), sides[0].length, Number(midi.toFixed(3))];
    }));
}

const strings = new Tape();
const cello = ["C1", "E1", "G1", "B1", "D2", "F2", "A2"], violin = ["B2", "D3", "F#3", "A3", "C4", "E4", "G4", "B4", "D5"];
for (const layer of [0, 1]) {
    const files = [
        ...cello.map((name) => ({ midi: midiOf(name, 1), path: `susvib_${name}_v${[1, 3][layer]}_1.wav` })),
        ...violin.map((name) => ({ midi: midiOf(name, 1), path: `VlnEns_susVib_${name}_v${layer + 1}.wav` })),
    ];
    const notes = await Promise.all(files.map(async ({ midi, path }) => {
        const all = split(await readAudio(`${stringsFolder}/${path}`, 2));
        const steady = rmsOf(all, 1.5 * RATE, 3.5 * RATE);
        // The bow is already moving when it is heard
        let start = 0;
        while (rmsOf(all, start, start + 441) < 0.22 * steady) {
            start += 110;
        }
        const sides = all.map((side) => side.slice(start, start + Math.round(3.3 * RATE))) as Sides;
        for (const side of sides) {
            const low = Biquad.highPass(RATE, 0.7 * 440 * 2 ** ((midi - 69) / 12));
            for (let i = 0; i < side.length; i++) {
                side[i] = low.process(side[i]) * Math.min(1, i / 700);
            }
        }
        const gain = Math.min(0.11 / rmsOf(sides, RATE, 3 * RATE), 0.89 / peakOf(sides));
        for (const side of sides) {
            for (let i = 0; i < side.length; i++) {
                side[i] *= gain;
            }
        }
        return { midi: tune(sides, midi, Math.round(1.2 * RATE)), sides };
    }));
    console.log(`strings ${layer}: ${notes.map(({ midi }) => midi.toFixed(2)).join(" ")}`);
    tables.strings.push(notes.map(({ midi, sides }) => [strings.add(sides), sides[0].length, Number(midi.toFixed(3)), Math.round(1.1 * RATE)]));
}

await piano.write("piano.mp3", 128, {
    title: "Piano of Tabula",
    artist: "Alexander Holm",
    comment: "Some notes, shortened, of Salamander Grand Piano. CC BY 3.0, https://creativecommons.org/licenses/by/3.0/",
});
await strings.write("strings.mp3", 128, {
    title: "Strings of Tabula",
    artist: "Versilian Studios",
    comment: "Some notes, shortened, of VSCO 2 Community Edition. CC0, https://creativecommons.org/publicdomain/zero/1.0/",
});
await writeTable(
    "note-takes.ts",
    `/** Written by \`audio-engine/pack-notes.ts\`: where each note is in its MP3, in samples after its first click. */
/** By instrument, from the softest layer to the hardest: start, length, MIDI pitch and start of the loop */
export const NOTE_TAKES: Record<"piano" | "strings", [at: number, length: number, midi: number, loop?: number][][]> = ${JSON.stringify(tables)};
`,
);
