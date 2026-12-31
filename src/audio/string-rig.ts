/**
 * What is between the strings and the mix: the body of an acoustic guitar, the
 * amplifier and speaker of an electric one, the direct line of a bass. It works
 * on all the notes of a track together, as a real amplifier, which distorts a
 * chord as a whole and not each string apart.
 */
import { Biquad, DcBlocker, SoftClipper } from "./filters.ts";
import type { StringProfile } from "./string-model.ts";

export type RigKind = StringProfile["rig"];

/** Linear sections, one after the other */
function chain(filters: Biquad[]): (x: number) => number {
    return (x) => {
        for (const filter of filters) {
            x = filter.process(x);
        }
        return x;
    };
}

/** Resonances of the box: air, top and back, as bandpasses added to the direct sound */
function body(rate: number, modes: [hz: number, q: number, gain: number][], direct: number, tone: Biquad[]): (x: number) => number {
    const bands = modes.map(([hz, q, gain]) => ({ filter: Biquad.bandPass(rate, hz, q), gain }));
    const after = chain(tone);
    return (x) => {
        let y = direct * x;
        for (const { filter, gain } of bands) {
            y += gain * filter.process(x);
        }
        return after(y);
    };
}

interface AmpSettings {
    /** Before the first clip */
    drive: number;
    /** A second stage, 0 for none */
    drive2: number;
    /** Lifts the middle before the clip, as the pedals that push an amplifier */
    push: [hz: number, db: number];
    /** After the clips: low, middle and high shelf of the tone controls */
    tone: [low: number, mid: number, high: number];
    level: number;
}

function amp(rate: number, settings: AmpSettings): (x: number) => number {
    const before = chain([Biquad.highPass(rate, settings.drive2 ? 160 : 90), Biquad.peak(rate, settings.push[0], 0.8, settings.push[1]), Biquad.lowPass(rate, 9000)]);
    const first = new SoftClipper(0.18);
    const between = chain([Biquad.highPass(rate, 30), Biquad.lowPass(rate, 7000)]);
    const second = new SoftClipper(-0.1);
    const dc = new DcBlocker(rate, 20);
    const [low, mid, high] = settings.tone;
    // A closed 12-inch speaker: its low resonance, a peak where it bites, and nothing over 5 kHz
    const cabinet = chain([
        Biquad.lowShelf(rate, 180, low),
        Biquad.peak(rate, 650, 0.7, mid),
        Biquad.highShelf(rate, 2800, high),
        Biquad.highPass(rate, 75, 0.8),
        Biquad.peak(rate, 110, 1.4, 3),
        Biquad.peak(rate, 2300, 1.2, 3),
        Biquad.lowPass(rate, 5200, 0.9),
        Biquad.lowPass(rate, 6500, 0.6),
    ]);
    const { drive, drive2, level } = settings;
    // So that a clean signal keeps the same level through each stage
    const makeUp = 1 / Math.tanh(drive * 0.25) * 0.25;
    return (x) => {
        let y = first.process(before(x) * drive);
        if (drive2) {
            y = second.process(between(y) * drive2) / Math.tanh(drive2 * 0.6);
        } else {
            y *= makeUp;
        }
        return cabinet(dc.process(y)) * level;
    };
}

/** Builds what a kind of instrument goes through. */
export function makeRig(kind: RigKind, rate: number): (x: number) => number {
    switch (kind) {
        case "nylon":
            return body(rate, [[100, 8, 0.9], [205, 7, 0.7], [390, 4, 0.35], [880, 3, 0.15]], 0.6, [Biquad.highPass(rate, 60), Biquad.highShelf(rate, 4500, -4)]);
        case "steel":
            return body(rate, [[98, 9, 0.8], [196, 8, 0.75], [410, 4, 0.3], [1100, 2.5, 0.2]], 0.65, [Biquad.highPass(rate, 70), Biquad.peak(rate, 250, 1, -2), Biquad.highShelf(rate, 6000, 2.5)]);
        case "acousticBass":
            return body(rate, [[75, 6, 0.8], [150, 5, 0.5], [300, 3, 0.2]], 0.7, [Biquad.highPass(rate, 35), Biquad.lowPass(rate, 4000)]);
        case "bass": {
            // Direct line: a little warmth, the low end firm, the strings without fizz
            const tone = chain([Biquad.highPass(rate, 32, 0.8), Biquad.peak(rate, 90, 0.9, 2.5), Biquad.peak(rate, 800, 1, 1.5), Biquad.lowPass(rate, 4200, 0.8)]);
            const warm = new SoftClipper();
            return (x) => tone(warm.process(x * 1.6) / 1.6 * 1.2);
        }
        case "jazz":
            return amp(rate, { drive: 1.6, drive2: 0, push: [700, 0], tone: [2, 1, -5], level: 1.05 });
        case "clean":
            return amp(rate, { drive: 1.4, drive2: 0, push: [900, 0], tone: [3, 0, 2], level: 1.05 });
        case "overdrive":
            return amp(rate, { drive: 14, drive2: 0, push: [750, 7], tone: [2, 1, 1], level: 0.3 });
        case "distortion":
            return amp(rate, { drive: 18, drive2: 5, push: [800, 6], tone: [4, -5, 2], level: 0.19 });
    }
}

/** A drum kit of the sound font: some body for the snare and the toms, and the crack of the sticks. Left and right apart. */
export function makeKit(rate: number): (stereo: Float32Array, frames: number) => void {
    const side = () => chain([Biquad.highPass(rate, 30), Biquad.peak(rate, 65, 1.2, 2), Biquad.peak(rate, 210, 0.9, 3), Biquad.peak(rate, 3800, 0.9, 2)]);
    const [left, right] = [side(), side()];
    return (stereo, frames) => {
        for (let i = 0; i < frames; i++) {
            stereo[2 * i] = left(stereo[2 * i]);
            stereo[2 * i + 1] = right(stereo[2 * i + 1]);
        }
    };
}
