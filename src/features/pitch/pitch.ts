/** Thin wrapper over the WASM module. Works in browsers, workers, Deno, Node and edge functions. */

export interface Note {
    /** Seconds in the audio. */
    start: number;
    end: number;
    /** Fretted note, before any bend. */
    midi: number;
    /** Optional string identity for resolving successive attacks in a phrase. */
    string?: number;
    /** Written bend in cents: first, farthest and last point. */
    bend?: [start: number, peak: number, end: number];
    vibrato?: boolean;
    tremolo?: boolean;
}

// Same order as the bits in src/lib.rs
const flagNames = [
    "unreliable",
    "noAttack",
    "jumps",
    "otherPitch",
    "bendMissing",
    "bendUnwritten",
    "bendHeight",
    "bendShape",
    "vibratoMissing",
    "vibratoUnwritten",
    "tremoloMissing",
] as const;
export type Flag = typeof flagNames[number];

// Same order as `Report` in src/lib.rs, after `flags` and before the curve
const fieldNames = [
    "confidence",
    "start",
    "end",
    "startCents",
    "peakCents",
    "endCents",
    "bendFrom",
    "bendTo",
    "releaseFrom",
    "releaseTo",
    "vibratoStart",
    "vibratoHz",
    "vibratoCents",
    "tremoloHz",
    "tremoloDb",
    "tremoloRise",
] as const;

/** Times in seconds, pitches in cents over the written note. NaN when not found. */
export type Report = Record<typeof fieldNames[number], number> & {
    flags: Flag[];
    /** A boundary can be obscured by another instrument or the edge of a recording. */
    startUncertain?: boolean;
    endUncertain?: boolean;
    /** One observed contour for multiple strings at the same attack. */
    sharedPitch?: boolean;
    /** Cents, one point every `hop` seconds from `start`. NaN where there is no clear pitch. */
    curve: Float32Array;
};

export const hop = 0.005;

const noteSize = 7;
const reportSize = fieldNames.length + 3;

interface Exports {
    memory: WebAssembly.Memory;
    input(samples: number, notes: number): number;
    run(samples: number, notes: number, sampleRate: number, tuning: number): number;
    sync_input(samples: number, probes: number, events: number, beats: number): number;
    sync_run(samples: number, probes: number, events: number, beats: number, sampleRate: number): number;
}

/**
 * @param module The compiled pitch_analyzer.wasm
 * @param pcm Mono audio
 * @param tuning Cents over A = 440 Hz. By default it is taken from the notes without techniques.
 */
export async function analyze(module: WebAssembly.Module, pcm: Float32Array, sampleRate: number, notes: Note[], tuning = NaN): Promise<{ tuning: number; notes: Report[] }> {
    // A new instance each time, so the memory of a long song is given back.
    const wasm = (await WebAssembly.instantiate(module)).exports as unknown as Exports;
    const at = wasm.input(pcm.length, notes.length) >>> 0;
    if (!at) {
        throw new Error("Not enough memory for this audio");
    }
    const input = new Float32Array(wasm.memory.buffer, at, pcm.length + notes.length * noteSize);
    input.set(pcm);
    notes.forEach((n, i) => {
        const techniques = (n.vibrato ? 1 : 0) | (n.tremolo ? 2 : 0);
        input.set([n.start, n.end, n.midi, ...(n.bend ?? [0, 0, 0]), techniques], pcm.length + i * noteSize);
    });

    const out = wasm.run(pcm.length, notes.length, sampleRate, tuning) >>> 0;
    if (!out) {
        throw new Error("Not enough memory for these notes");
    }
    const [usedTuning, curveLength] = new Float32Array(wasm.memory.buffer, out, 2);
    const reports = new Float32Array(wasm.memory.buffer, out + 8, notes.length * reportSize);
    const curves = new Float32Array(wasm.memory.buffer, out + 8 + reports.byteLength, curveLength);
    return {
        tuning: usedTuning,
        notes: notes.map((_, i) => {
            const [flags, ...values] = reports.subarray(i * reportSize, (i + 1) * reportSize);
            const [from, length] = values.slice(fieldNames.length);
            return {
                ...Object.fromEntries(fieldNames.map((name, k) => [name, values[k]])) as Record<typeof fieldNames[number], number>,
                flags: flagNames.filter((_, bit) => flags & (1 << bit)),
                curve: curves.slice(from, from + length),
            };
        }),
    };
}

/** What the tab says that starts at a time, in seconds of the tab. */
export interface Event {
    start: number;
    end: number;
    /** Null for percussion */
    midi: number | null;
    weight: number;
}

/** A piece of a recording. */
export interface Piece {
    /** Where it starts in the recording, in seconds */
    time: number;
    pcm: Float32Array;
}

export interface FoundBeat {
    /** Seconds in the recording, NaN when no piece has it */
    time: number;
    /** 0 to 1 */
    confidence: number;
}

/**
 * Finds beats of a tab in a few pieces of a recording.
 * @param events In order
 * @param beats Times in the tab, in order
 * @returns The tuning, in cents over the tab, and one result for each beat
 */
export async function sync(module: WebAssembly.Module, pieces: Piece[], sampleRate: number, events: Event[], beats: number[]): Promise<{ tuning: number; beats: FoundBeat[] }> {
    const wasm = (await WebAssembly.instantiate(module)).exports as unknown as Exports;
    const samples = pieces.reduce((sum, { pcm }) => sum + pcm.length, 0);
    const at = wasm.sync_input(samples, pieces.length, events.length, beats.length) >>> 0;
    if (!at) {
        throw new Error("Not enough memory for this audio");
    }
    const input = new Float32Array(wasm.memory.buffer, at, samples + pieces.length * 3 + events.length * 4 + beats.length);
    let from = 0;
    let next = samples;
    for (const { time, pcm } of pieces) {
        input.set(pcm, from);
        input.set([time, from, pcm.length], next);
        from += pcm.length;
        next += 3;
    }
    for (const { start, end, midi, weight } of events) {
        input.set([start, end, midi ?? -1, weight], next);
        next += 4;
    }
    input.set(beats, next);

    const out = wasm.sync_run(samples, pieces.length, events.length, beats.length, sampleRate) >>> 0;
    if (!out) {
        throw new Error("Not enough memory for this song");
    }
    const [tuning, ...found] = new Float32Array(wasm.memory.buffer, out, 1 + beats.length * 2);
    return { tuning, beats: beats.map((_, i) => ({ time: found[2 * i], confidence: found[2 * i + 1] })) };
}
