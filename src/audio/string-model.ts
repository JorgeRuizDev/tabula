/**
 * Strings that are played, made by a model of their vibration instead of samples
 * (extended Karplus-Strong: Jaffe and Smith, 1983; Välimäki et al., 1996).
 *
 * A wave goes around a delay line as long as one period. Each turn it loses some
 * of its energy, the high harmonics more than the low ones, as a real string. The
 * pick or the finger is the noise that starts it, filtered by the strength of the
 * note and by where the string is plucked. The pitch follows the bends and slides
 * of alphaTab, because the length of the line follows it.
 */
import { DEAD, GHOST, HARMONIC, LEGATO, PALM_MUTE, SLAP } from "./articulations.ts";
import { randomFrom } from "./filters.ts";

/** How each instrument of General MIDI that has strings is played and heard */
export interface StringProfile {
    /** Which processing the track gets after the strings, in `string-rig.ts` */
    rig: "nylon" | "steel" | "clean" | "jazz" | "overdrive" | "distortion" | "bass" | "acousticBass";
    /** Seconds to fall 60 dB at the fundamental, for a low E (82 Hz) and two octaves higher */
    sustain: [low: number, high: number];
    /** Seconds to fall 60 dB at 3 kHz */
    brilliance: number;
    /** Part of the string between the bridge and the pick or the finger */
    pluck: number;
    /** Lowest and highest cut of the attack, from soft to hard notes */
    attack: [soft: number, hard: number];
    /** Noise of the pick, 0 with the fingers */
    click: number;
    /** Where an electric pickup takes the sound, as a part of the string. 0 for acoustic ones. */
    pickup: number;
    /** Seconds between the strings of a chord, as the pick sweeps them */
    strum: number;
    /** Stiffness: higher harmonics a bit sharper, as in thick strings. 0 to 0.5. */
    stiffness: number;
    /** Every note muted with the palm */
    muted?: boolean;
    /** Level against the other instruments */
    gain: number;
}

const PROFILES: Record<number, StringProfile> = {
    24: { rig: "nylon", sustain: [7, 3], brilliance: 0.35, pluck: 0.18, attack: [900, 4500], click: 0, pickup: 0, strum: 0.008, stiffness: 0, gain: 1.65 },
    25: { rig: "steel", sustain: [10, 4.5], brilliance: 0.9, pluck: 0.13, attack: [1600, 9000], click: 0.25, pickup: 0, strum: 0.007, stiffness: 0.08, gain: 1.5 },
    26: { rig: "jazz", sustain: [9, 4], brilliance: 0.25, pluck: 0.2, attack: [900, 4000], click: 0.08, pickup: 0.28, strum: 0.004, stiffness: 0.05, gain: 0.55 },
    27: { rig: "clean", sustain: [11, 5], brilliance: 0.7, pluck: 0.12, attack: [1400, 7500], click: 0.15, pickup: 0.2, strum: 0.004, stiffness: 0.06, gain: 0.5 },
    28: { rig: "clean", sustain: [0.35, 0.2], brilliance: 0.06, pluck: 0.12, attack: [900, 4000], click: 0.15, pickup: 0.11, strum: 0.003, stiffness: 0.06, muted: true, gain: 0.6 },
    29: { rig: "overdrive", sustain: [9, 4], brilliance: 0.6, pluck: 0.12, attack: [1500, 7000], click: 0.1, pickup: 0.1, strum: 0.003, stiffness: 0.06, gain: 1 },
    30: { rig: "distortion", sustain: [10, 4.5], brilliance: 0.6, pluck: 0.12, attack: [1500, 7000], click: 0.1, pickup: 0.09, strum: 0.0025, stiffness: 0.06, gain: 1 },
    31: { rig: "clean", sustain: [9, 6], brilliance: 1.6, pluck: 0.5, attack: [2500, 9000], click: 0, pickup: 0.2, strum: 0.004, stiffness: 0.04, gain: 0.6 },
    32: { rig: "acousticBass", sustain: [5, 2.5], brilliance: 0.18, pluck: 0.2, attack: [500, 2200], click: 0, pickup: 0, strum: 0, stiffness: 0.25, gain: 1.3 },
    33: { rig: "bass", sustain: [9, 5], brilliance: 0.28, pluck: 0.22, attack: [600, 2800], click: 0, pickup: 0.16, strum: 0, stiffness: 0.3, gain: 1.1 },
    34: { rig: "bass", sustain: [9, 5], brilliance: 0.45, pluck: 0.12, attack: [1000, 5500], click: 0.12, pickup: 0.14, strum: 0, stiffness: 0.3, gain: 1.0 },
    35: { rig: "bass", sustain: [8, 4], brilliance: 0.12, pluck: 0.25, attack: [450, 1800], click: 0, pickup: 0.2, strum: 0, stiffness: 0.25, gain: 1.25 },
    36: { rig: "bass", sustain: [5, 3], brilliance: 0.5, pluck: 0.06, attack: [2200, 9000], click: 0.3, pickup: 0.14, strum: 0, stiffness: 0.35, gain: 0.9 },
    37: { rig: "bass", sustain: [5, 3], brilliance: 0.5, pluck: 0.06, attack: [2200, 9000], click: 0.3, pickup: 0.14, strum: 0, stiffness: 0.35, gain: 0.9 },
};

/** Null for an instrument that keeps the samples of the sound font. */
export function profileOf(program: number): StringProfile | null {
    return PROFILES[program] ?? null;
}

/** Turns of the line it takes to stop the string when the finger leaves it, in seconds to fall 60 dB */
const DAMPED: [fundamental: number, brilliance: number] = [0.075, 0.02];
/** After a stop without release (a seek, a new song) */
const QUICK_SECONDS = 0.004;
/** Below it the string is not heard: -90 dB */
const SILENT = 3e-5;
const LINE = 4096;
const MASK = LINE - 1;

/** Phase delay in samples of the one-pole lowpass (1 - p) / (1 - p z^-1) at the angle w */
function poleDelay(p: number, w: number): number {
    return Math.atan2(p * Math.sin(w), 1 - p * Math.cos(w)) / w;
}

/** Phase delay of the allpass (a + z^-1) / (1 + a z^-1) */
function allpassDelay(a: number, w: number): number {
    const phase = Math.atan2(-Math.sin(w), a + Math.cos(w)) - Math.atan2(-a * Math.sin(w), 1 + a * Math.cos(w));
    return -phase / w;
}

/** Gain of the same lowpass */
function poleGain(p: number, w: number): number {
    return (1 - p) / Math.sqrt(1 - 2 * p * Math.cos(w) + p * p);
}

export class PluckedString {
    private line = new Float32Array(LINE);
    private write = 0;
    /** Length of the line in samples, and where it goes during this block */
    private delay = 100;
    /** Loss each turn and brightness of the loop filter */
    private loss = 0.99;
    private blend = 0.3;
    private lossTarget = 0.99;
    private blendTarget = 0.3;
    private last = 0;
    private apState = 0;
    private apIn = 0;
    private stiffness = 0;
    private hz = 110;
    private sustainHere: [number, number] = [5, 0.5];
    /** Rest of the attack to put into the line */
    private excitation = new Float32Array(LINE);
    private excitationLeft = 0;
    private excitationAt = 0;
    private click = new Float32Array(256);
    private clickLeft = 0;
    private clickAt = 0;
    private pickupTap = 0;
    private gain = 0;
    private fade = 1;
    private fadeStep = 0;
    private isReleased = false;
    private age = 0;
    private wait = 0;
    isDone = false;

    constructor(private rate: number) {}

    /**
     * @param velocity 0 to 1
     * @param seed The same one gives the same note
     * @param technique Flags of `articulations.ts`
     * @param wait Samples before the pick reaches this string
     */
    start(profile: StringProfile, hz: number, velocity: number, seed: number, technique = 0, wait = 0): void {
        const random = randomFrom(seed);
        this.wait = Math.max(0, Math.round(wait));
        // No two notes are played with exactly the same strength
        velocity = Math.min(1, velocity * (0.95 + 0.1 * random()));
        this.line.fill(0);
        this.write = 0;
        this.last = this.apState = this.apIn = 0;
        this.isDone = this.isReleased = false;
        this.fade = 1;
        this.fadeStep = 0;
        this.age = 0;
        this.stiffness = -profile.stiffness;
        this.hz = hz;

        // Higher notes ring shorter, as on a real neck
        const octaves = Math.log2(hz / 82.4) / 2;
        let sustain = profile.sustain[0] * (profile.sustain[1] / profile.sustain[0]) ** Math.max(0, octaves);
        let brilliance = profile.brilliance;
        let [softCut, hardCut] = profile.attack;
        let click = profile.click;
        let strength = 1;
        let pluck = profile.pluck;
        if (technique & PALM_MUTE) {
            // The side of the hand on the bridge: a dull thump that dies soon
            sustain = Math.min(sustain, 0.32);
            brilliance = Math.min(brilliance, 0.045);
            [softCut, hardCut] = [softCut * 0.6, hardCut * 0.45];
            click *= 0.6;
        }
        if (technique & DEAD) {
            // Fingers on the string without pressing it: hardly a pitch
            sustain = 0.03;
            brilliance = 0.012;
            click = Math.max(click, 0.35);
            strength = 0.8;
        }
        if (technique & HARMONIC) {
            // Touched at a node: almost a sine, and long
            sustain *= 1.6;
            brilliance = Math.max(brilliance, sustain * 0.5);
            [softCut, hardCut] = [hz * 1.5, hz * 3];
            click = 0;
            pluck = 0.5;
        }
        if (technique & LEGATO) {
            // The fretting hand alone, without the pick
            click = 0;
            [softCut, hardCut] = [softCut * 0.6, hardCut * 0.5];
            strength *= 0.75;
        }
        if (technique & GHOST) {
            [softCut, hardCut] = [softCut * 0.7, hardCut * 0.6];
        }
        if (technique & SLAP) {
            [softCut, hardCut] = [Math.max(softCut, 2500), Math.max(hardCut, 10000)];
            click = Math.max(click, 0.4);
            pluck = 0.05;
        }
        this.sustainHere = [sustain, Math.min(brilliance, sustain)];
        this.aimLoss(...this.sustainHere);
        this.loss = this.lossTarget;
        this.blend = this.blendTarget;
        this.tune(hz);

        // The pick lets the string go from where it pulled it. Its speed along one period is a step, whose
        // harmonics fall as 1/n and vanish where the pick has a node. A little noise keeps each note alive.
        const period = Math.max(3, Math.round(this.rate / hz));
        const cut = softCut * (hardCut / softCut) ** (velocity ** 1.4);
        const smooth = Math.exp(-2 * Math.PI * cut / this.rate);
        const pluckAt = Math.min(period - 1, Math.max(1, Math.round(pluck * period)));
        const tail = 32;
        const length = Math.min(LINE, period + tail);
        let noiseSum = 0;
        const noise = new Float32Array(period);
        for (let i = 0; i < period; i++) {
            noise[i] = random() * 2 - 1;
            noiseSum += noise[i];
        }
        let [first, power] = [0, 0];
        // The edge of the pick, as sharp as the step is round: both with the same energy
        const edge = Math.sqrt((1 / pluckAt + 1 / (period - pluckAt)) / 2);
        for (let i = 0; i < length; i++) {
            const step = (i >= period ? 0 : i < pluckAt ? 1 / pluckAt : -1 / (period - pluckAt)) + (i === 0 ? edge : i === pluckAt ? -edge : 0);
            const grain = i >= period ? 0 : (noise[i] - noiseSum / period) / period;
            first = (1 - smooth) * (step + 0.35 * grain * Math.sqrt(period)) + smooth * first;
            this.excitation[i] = first;
            power += first * first;
        }
        // Each note starts with the same strength, whatever its pitch and its noise
        const scale = strength * velocity ** 1.2 / Math.sqrt(power / period + 1e-24) * 0.25;
        for (let i = 0; i < length; i++) {
            this.excitation[i] *= scale;
        }
        this.excitationLeft = length;
        this.excitationAt = 0;

        const clickLength = Math.round(this.rate * 0.0025);
        let previous = 0;
        for (let i = 0; i < clickLength; i++) {
            const white = random() * 2 - 1;
            this.click[i] = (white - previous) * click * velocity ** 2 * Math.exp(-i / (clickLength / 4)) * 0.6;
            previous = white;
        }
        this.clickLeft = click > 0 ? clickLength : 0;
        this.clickAt = 0;
        this.pickupTap = profile.pickup;
    }

    /** The finger stops the string. Quick for a stop without release, which must not click. */
    release(isQuick = false): void {
        if (isQuick) {
            this.fadeStep = 1 / (QUICK_SECONDS * this.rate);
            return;
        }
        if (this.isReleased) {
            return;
        }
        this.isReleased = true;
        this.aimLoss(Math.min(DAMPED[0], this.sustainHere[0]), Math.min(DAMPED[1], this.sustainHere[1]));
    }

    /** Pitch of the string, also while it sounds */
    tune(hz: number): void {
        this.hz = hz;
        const w = 2 * Math.PI * hz / this.rate;
        const extra = poleDelay(this.blend, w) + (this.stiffness ? allpassDelay(this.stiffness, w) : 0);
        this.delay = Math.min(LINE - 4, Math.max(2, this.rate / hz - extra));
    }

    /** Loss and brightness for the sustain wanted at the fundamental and at 3 kHz */
    private aimLoss(fundamental: number, brilliance: number): void {
        const w0 = 2 * Math.PI * this.hz / this.rate;
        const wh = 2 * Math.PI * Math.min(3000, this.rate * 0.45) / this.rate;
        // Each turn takes 1/hz seconds
        const perTurn = (seconds: number) => 10 ** (-3 / (this.hz * seconds));
        const want = perTurn(Math.max(brilliance, 0.005)) / perTurn(fundamental);
        // The filter is darker as its pole goes to 1
        let [low, high] = [0, 0.995];
        for (let i = 0; i < 24; i++) {
            const blend = (low + high) / 2;
            if (poleGain(blend, wh) / poleGain(blend, w0) > want) {
                low = blend;
            } else {
                high = blend;
            }
        }
        this.blendTarget = (low + high) / 2;
        this.lossTarget = Math.min(0.99999, perTurn(fundamental) / poleGain(this.blendTarget, w0));
    }

    /**
     * Adds the next frames to `out`.
     * @param gain Of the output
     */
    render(out: Float32Array, frames: number, gain: number): void {
        if (this.isDone) {
            return;
        }
        const line = this.line;
        const startGain = this.gain;
        const gainStep = (gain - startGain) / frames;
        this.gain = gain;
        // The filter follows the release in a few milliseconds, which does not click
        const follow = 1 - Math.exp(-frames / (0.004 * this.rate));
        this.loss += (this.lossTarget - this.loss) * follow;
        const blend = this.blend += (this.blendTarget - this.blend) * follow;
        if (follow && Math.abs(this.blendTarget - blend) > 1e-4) {
            this.tune(this.hz);
        }
        const loss = this.loss;
        const keep = (1 - blend) * loss;
        const a = this.stiffness;
        const delay = this.delay;
        const whole = Math.floor(delay);
        const part = delay - whole;
        const tap = this.pickupTap > 0 ? Math.max(1, Math.round(this.pickupTap * this.rate / this.hz)) : 0;
        let { write, last, apState, apIn } = this;
        let peak = 0;

        for (let i = 0; i < frames; i++) {
            // Four points around the place to read, Hermite
            const at = write - whole;
            const x0 = line[(at + 1) & MASK];
            const x1 = line[at & MASK];
            const x2 = line[(at - 1) & MASK];
            const x3 = line[(at - 2) & MASK];
            const c1 = 0.5 * (x2 - x0);
            const c2 = x0 - 2.5 * x1 + 2 * x2 - 0.5 * x3;
            const c3 = 0.5 * (x3 - x0) + 1.5 * (x1 - x2);
            const read = ((c3 * part + c2) * part + c1) * part + x1;

            // One pole: the loop filter, with its loss
            let value = keep * read + blend * last;
            last = value;
            if (a) {
                // Higher harmonics go around sooner
                const y1 = a * value + apIn - a * apState;
                apIn = value;
                apState = y1;
                value = y1;
            }
            if (this.wait > 0) {
                this.wait--;
            } else if (this.excitationLeft > 0) {
                value += this.excitation[this.excitationAt++];
                this.excitationLeft--;
            }
            line[write & MASK] = value;
            let sample = tap ? value - line[(write - tap) & MASK] : value;
            if (this.clickLeft > 0 && this.wait === 0) {
                sample += this.click[this.clickAt++];
                this.clickLeft--;
            }
            sample *= (startGain + gainStep * i) * this.fade;
            if (this.fadeStep) {
                this.fade = Math.max(0, this.fade - this.fadeStep);
            }
            out[i] += sample;
            const size = Math.abs(value);
            if (size > peak) {
                peak = size;
            }
            write++;
        }
        this.write = write & MASK;
        this.last = last;
        this.apState = Math.abs(apState) < 1e-20 ? 0 : apState;
        this.apIn = apIn;
        this.age += frames;
        if (this.fade === 0 || (this.excitationLeft === 0 && this.age > this.rate * 0.05 && peak < SILENT)) {
            this.isDone = true;
        }
    }
}
