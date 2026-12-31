/** Sounds to try the detector with: plucked strings, noise and what the app itself plays. */
import { type Synthesizer, TrackBuses } from "../../src/audio/track-bus.ts";

/** Steady pseudo-random numbers from 0 to 1, so that a failure can be repeated. */
export function randomFrom(seed: number): () => number {
    return () => {
        seed = (seed + 0x6D2B79F5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export const hzOf = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** A plucked string: harmonics slightly out of tune, that fade faster the higher they are, and the noise of the pick. */
export function pluck(target: Float32Array, rate: number, at: number, hz: number, seconds: number, level: number, random: () => number): void {
    const start = Math.round(at * rate);
    const place = 0.12 + 0.15 * random();
    const partials = Array.from({ length: Math.min(30, Math.floor(rate / 2.5 / hz)) }, (_, i) => {
        const n = i + 1;
        return { hz: n * hz * Math.sqrt((1 + 0.00005 * n * n) / 1.00005), gain: Math.sin(n * Math.PI * place) / n, fade: 1.2 + 0.5 * n };
    });
    // A turn and a fade in each sample, which is much faster than a sine and an exponential
    const waves = partials.map(({ hz, gain, fade }) => {
        const [angle, part] = [2 * Math.PI * hz / rate, Math.exp(-fade / rate)];
        return { x: gain, y: 0, cos: Math.cos(angle) * part, sin: Math.sin(angle) * part };
    });
    for (let i = 0; i < seconds * rate && start + i < target.length; i++) {
        const t = i / rate;
        // The finger lets go at the end
        const release = Math.min(1, (seconds - t) / 0.015);
        let value = 0;
        for (const wave of waves) {
            value += wave.y;
            [wave.x, wave.y] = [wave.x * wave.cos - wave.y * wave.sin, wave.x * wave.sin + wave.y * wave.cos];
        }
        value += 0.25 * (random() * 2 - 1) * Math.exp(-t / 0.004);
        target[start + i] += value * level * Math.min(1, t / 0.0008) * release;
    }
}

export function noise(target: Float32Array, level: number, random: () => number): void {
    for (let i = 0; i < target.length; i++) {
        target[i] += (random() + random() + random() - 1.5) * level;
    }
}

export function percentile(values: number[], part: number): number {
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * part) - 1)];
}

// With this class alphaTab takes Deno for a browser and fails while loading.
delete (globalThis as { Window?: unknown }).Window;
const alphaTab = await import("npm:@coderline/alphatab@1.8.4");
export const SYNTH_RATE = 44100;

export function readTex(tex: string) {
    return alphaTab.importer.ScoreLoader.loadAlphaTex(tex, new alphaTab.Settings());
}

/** What the real synthesizer plays for a score, in mono, with the string models and the room of the worker. */
export async function synthesize(tex: string, seconds: number, metronome = 0): Promise<Float32Array> {
    const soundFont = await Deno.readFile(new URL("../fixtures/sonivox.sf2", import.meta.url));
    const midi = new alphaTab.midi.MidiFile();
    new alphaTab.midi.MidiFileGenerator(readTex(tex), new alphaTab.Settings(), new alphaTab.midi.AlphaSynthMidiFileHandler(midi)).generate();
    const event = { on: () => () => {} };
    const output = { sampleRate: SYNTH_RATE, ready: { on: (f: () => void) => f() }, sampleRequest: event, samplesPlayed: event };
    for (const name of ["open", "activate", "play", "pause", "addSamples", "resetSamples", "destroy"]) {
        Object.assign(output, { [name]: () => {} });
    }
    // deno-lint-ignore no-explicit-any
    const player: any = new alphaTab.synth.AlphaSynth(output as any, 500);
    new TrackBuses().attach(player.synthesizer as Synthesizer);
    player.loadSoundFont(soundFont, false);
    player.loadMidiFile(midi);
    player.metronomeVolume = metronome;
    const frames = 64;
    const stereo = new Float32Array(Math.ceil(seconds * SYNTH_RATE / frames) * frames * 2);
    for (let i = 0; i < stereo.length; i += frames * 2) {
        player.sequencer.fillMidiEventQueue();
        player.synthesizer.synthesize(stereo, i, frames);
    }
    return Float32Array.from({ length: stereo.length / 2 }, (_, i) => (stereo[2 * i] + stereo[2 * i + 1]) / 2);
}

/** Vowels that glide, in the place of a spoken cue. */
export function babble(target: Float32Array, rate: number, at: number, seconds: number, level: number, random: () => number): void {
    let phase = 0;
    const base = 100 + 90 * random();
    for (let i = 0; i < seconds * rate; i++) {
        const t = i / rate;
        phase += (base * (1 + 0.15 * Math.sin(7 * t) - 0.1 * t)) / rate;
        let value = 0;
        for (let n = 1; n < 16; n++) {
            value += Math.sin(2 * Math.PI * n * phase) / (1 + Math.abs(n * base - 600 - 300 * Math.sin(11 * t)) / 200);
        }
        target[Math.round(at * rate) + i] += (value * level * Math.max(0, Math.sin(2 * Math.PI * 4 * t))) / 3;
    }
}

/** A .wav of 16, 24 or 32 bits, or 32-bit float. Only its first channel. */
export function readWav(bytes: Uint8Array): { samples: Float32Array; rate: number } {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let [isFloat, channels, rate, size] = [false, 1, 0, 2];
    for (let at = 12; at + 8 <= bytes.length;) {
        const id = String.fromCharCode(...bytes.subarray(at, at + 4));
        const length = view.getUint32(at + 4, true);
        const start = at + 8;
        if (id === "fmt ") {
            const format = view.getUint16(start, true);
            isFloat = (format === 0xfffe ? view.getUint16(start + 24, true) : format) === 3;
            channels = view.getUint16(start + 2, true);
            rate = view.getUint32(start + 4, true);
            size = view.getUint16(start + 14, true) / 8;
        } else if (id === "data") {
            const count = Math.floor(Math.min(length, bytes.length - start) / size / channels);
            const samples = Float32Array.from({ length: count }, (_, i) => {
                const place = start + i * size * channels;
                return isFloat
                    ? view.getFloat32(place, true)
                    : size === 2
                    ? view.getInt16(place, true) / 2 ** 15
                    : size === 3
                    ? (view.getInt8(place + 2) * 2 ** 16 + view.getUint16(place, true)) / 2 ** 23
                    : view.getInt32(place, true) / 2 ** 31;
            });
            return { samples, rate };
        }
        at = start + length + (length % 2);
    }
    throw new Error("Not a .wav with samples");
}
