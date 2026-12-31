/**
 * The room where the tracks play, and what keeps their sum inside the output.
 * Without a room every instrument sounds glued to the ear and apart from the others.
 */
import { Biquad } from "./filters.ts";

/** Prime lengths in milliseconds, so that the echoes do not fall on each other */
const LINES_MS = [31.3, 37.1, 41.9, 47.3, 53.7, 59.9, 67.1, 73.7];
const PREDELAY_MS = 14;
const DIFFUSERS_MS = [4.7, 3.6, 2.7, 1.9];

class Diffuser {
    private buffer: Float32Array;
    private at = 0;

    constructor(length: number, private gain = 0.6) {
        this.buffer = new Float32Array(Math.max(1, length));
    }

    process(x: number): number {
        const delayed = this.buffer[this.at];
        const y = delayed - this.gain * x;
        this.buffer[this.at] = x + this.gain * y;
        this.at = (this.at + 1) % this.buffer.length;
        return y;
    }

    clear(): void {
        this.buffer.fill(0);
    }
}

/**
 * Feedback delay network of eight lines with a Hadamard matrix (Jot, 1991).
 * Each line loses in its turn what makes the whole fall 60 dB in the time asked, the highs sooner.
 * One sound goes in and two come out, different on each side, so that the room is wide although
 * it follows the level and pan of its track.
 */
export class Reverb {
    private lines: Float32Array[];
    private positions: number[];
    private damping: number[];
    private states: number[];
    private gains: number[];
    private predelay: Float32Array;
    private predelayAt = 0;
    private diffusers: Diffuser[];
    private inputFilters: Biquad[];
    private values = new Float64Array(8);
    /** Without sound in it, it costs nothing */
    private isQuiet = true;
    /** Recent power of each side, to keep them even: the echoes of one note may fall more on one side */
    private power = [0, 0];
    private follow: number;

    constructor(rate: number, seconds = 1.5, highSeconds = 0.6) {
        this.lines = LINES_MS.map((ms) => new Float32Array(Math.round(ms * rate / 1000)));
        this.positions = LINES_MS.map(() => 0);
        this.states = LINES_MS.map(() => 0);
        this.gains = this.lines.map((line) => 10 ** (-3 * line.length / (rate * seconds)));
        // A one-pole lowpass in each line for a shorter time in the highs, measured at 4 kHz
        this.damping = this.lines.map((line, i) => {
            const high = 10 ** (-3 * line.length / (rate * highSeconds)) / this.gains[i];
            const w = 2 * Math.PI * 4000 / rate;
            // Solve (1 - p) / |1 - p e^-jw| = high for p
            let [low, top] = [0, 0.99];
            for (let step = 0; step < 30; step++) {
                const p = (low + top) / 2;
                const gain = (1 - p) / Math.sqrt(1 - 2 * p * Math.cos(w) + p * p);
                [low, top] = gain > high ? [p, top] : [low, p];
            }
            return (low + top) / 2;
        });
        this.predelay = new Float32Array(Math.round(PREDELAY_MS * rate / 1000));
        this.diffusers = DIFFUSERS_MS.map((ms) => new Diffuser(Math.round(ms * rate / 1000)));
        // The low end and the highest air do not go into the room: they would make it boom and hiss
        this.inputFilters = [Biquad.highPass(rate, 220), Biquad.lowPass(rate, 7000)];
        this.follow = 1 - Math.exp(-1 / (0.15 * rate));
    }

    /**
     * Writes the room of the mono `input` into the interleaved `output`.
     * @returns Whether there was any sound
     */
    process(input: Float32Array, output: Float32Array, frames: number): boolean {
        let isSilent = true;
        for (let i = 0; i < frames; i++) {
            if (input[i] !== 0) {
                isSilent = false;
                break;
            }
        }
        if (isSilent && this.isQuiet) {
            return false;
        }
        const { lines, positions, states, gains, damping, values, predelay, diffusers } = this;
        const [highPass, lowPass] = this.inputFilters;
        let loudest = 0;
        for (let i = 0; i < frames; i++) {
            const at = this.predelayAt;
            let x = predelay[at];
            predelay[at] = lowPass.process(highPass.process(input[i]));
            this.predelayAt = at + 1 === predelay.length ? 0 : at + 1;
            for (const diffuser of diffusers) {
                x = diffuser.process(x);
            }

            for (let n = 0; n < 8; n++) {
                const line = lines[n];
                const read = line[positions[n]];
                states[n] = (1 - damping[n]) * read + damping[n] * states[n];
                values[n] = states[n] * gains[n];
            }
            // Fast Walsh-Hadamard, scaled to keep the energy
            for (let size = 1; size < 8; size *= 2) {
                for (let start = 0; start < 8; start += size * 2) {
                    for (let k = start; k < start + size; k++) {
                        const [a, b] = [values[k], values[k + size]];
                        values[k] = a + b;
                        values[k + size] = a - b;
                    }
                }
            }
            let left = (states[0] - states[2] + states[4] - states[6]) * 0.5;
            let right = (states[1] - states[3] + states[5] - states[7]) * 0.5;
            const { power, follow } = this;
            power[0] += (left * left - power[0]) * follow;
            power[1] += (right * right - power[1]) * follow;
            const both = power[0] + power[1];
            if (both > 1e-24) {
                left *= Math.min(2, Math.sqrt(both / (2 * power[0] + 1e-30)));
                right *= Math.min(2, Math.sqrt(both / (2 * power[1] + 1e-30)));
            }
            for (let n = 0; n < 8; n++) {
                const line = lines[n];
                const feed = values[n] * 0.35355339 + (n % 2 === 0 ? x : -x) * 0.35;
                line[positions[n]] = Math.abs(feed) < 1e-20 ? 0 : feed;
                positions[n] = positions[n] + 1 === line.length ? 0 : positions[n] + 1;
            }
            output[2 * i] = left;
            output[2 * i + 1] = right;
            loudest = Math.max(loudest, Math.abs(left), Math.abs(right));
        }
        // Gone below anything that can be heard: -140 dB
        if (isSilent && loudest < 1e-7) {
            this.clear();
        } else {
            this.isQuiet = false;
        }
        return true;
    }

    clear(): void {
        this.lines.forEach((line) => line.fill(0));
        this.states.fill(0);
        this.predelay.fill(0);
        this.diffusers.forEach((diffuser) => diffuser.clear());
        this.inputFilters.forEach((filter) => filter.clear());
        this.isQuiet = true;
        this.power = [0, 0];
    }
}

/**
 * Brings down the peaks that would go over the ceiling, and lets them come back slowly.
 * It does not look ahead, so it adds no delay to the music.
 */
export class Limiter {
    private envelope = 0;
    private release: number;
    reduction = 1;

    constructor(rate: number, private ceiling = 0.84, releaseSeconds = 0.18) {
        this.release = Math.exp(-1 / (releaseSeconds * rate));
    }

    process(buffer: Float32Array, offset: number, frames: number): void {
        const { ceiling, release } = this;
        let envelope = this.envelope;
        let least = 1;
        for (let i = 0; i < frames; i++) {
            const left = buffer[offset + 2 * i];
            const right = buffer[offset + 2 * i + 1];
            const peak = Math.max(Math.abs(left), Math.abs(right));
            envelope = peak > envelope ? peak : envelope * release + peak * (1 - release);
            if (envelope < 1e-9) {
                envelope = 0;
            }
            const gain = envelope > ceiling ? ceiling / envelope : 1;
            buffer[offset + 2 * i] = left * gain;
            buffer[offset + 2 * i + 1] = right * gain;
            least = Math.min(least, gain);
        }
        this.envelope = envelope;
        this.reduction = least;
    }

    clear(): void {
        this.envelope = 0;
    }
}

/**
 * Holds the whole band together: the loudest hits push everything down by 1 to 3 dB
 * for a moment, and that is how a mix breathes. The bass weighs less, so that the
 * kick does not pump the guitars.
 */
export class Glue {
    private low = [0, 0];
    private power = 0;
    private gain = 1;
    private readonly cut: number;
    private readonly average: number;
    private readonly attack: number;
    private readonly release: number;

    constructor(rate: number, private threshold = 0.13, private makeup = 1.12) {
        const pole = (seconds: number) => 1 - Math.exp(-1 / (seconds * rate));
        this.cut = 1 - Math.exp(-2 * Math.PI * 110 / rate);
        this.average = pole(0.008);
        this.attack = pole(0.02);
        this.release = pole(0.16);
    }

    process(buffer: Float32Array, frames: number): void {
        const { low, cut, average, attack, release, threshold, makeup } = this;
        for (let i = 0; i < frames; i++) {
            const left = buffer[2 * i], right = buffer[2 * i + 1];
            low[0] += cut * (left - low[0]);
            low[1] += cut * (right - low[1]);
            const a = left - low[0], b = right - low[1];
            this.power += average * ((a * a + b * b) / 2 - this.power);
            const over = Math.sqrt(Math.max(0, this.power)) / threshold;
            // 2:1 over the threshold, and never more than 4 dB
            const aim = over > 1 ? Math.max(0.63, 1 / Math.sqrt(over)) : 1;
            this.gain += (aim < this.gain ? attack : release) * (aim - this.gain);
            const gain = this.gain * makeup;
            buffer[2 * i] = left * gain;
            buffer[2 * i + 1] = right * gain;
        }
        if (this.power < 1e-12) this.power = low[0] = low[1] = 0;
    }

    clear(): void {
        this.low.fill(0);
        this.power = 0;
        this.gain = 1;
    }
}
