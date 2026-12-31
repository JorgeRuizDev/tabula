/**
 * Attacks and pitch of one instrument in a stream of samples (R48, N11). It does not know which note is expected.
 *
 * An attack is a sudden rise over the loudest moment of the last cycles, so a low string that beats does not count.
 * Without a rise, as with distortion, it is a sudden change of the spectrum.
 * It is dated at the sample where it starts, however long it takes to notice it. No DOM and no clock here.
 */
import { clamp } from "@/shared/math.ts";
import { Flux } from "./listen-flux.ts";

export interface Attack {
    type: "attack";
    id: number;
    /** Sample where it starts, counted like the ones that come in */
    frame: number;
    /** Peak of its first moments, 1 is full scale */
    level: number;
}

export interface Pitch {
    type: "pitch";
    /** Its attack */
    id: number;
    hz: number;
    /** From 0 to 1: how much the sound repeats itself */
    clarity: number;
    /** Last sample it needed */
    frame: number;
    /** It will not change */
    isFinal: boolean;
}

export type Heard = Attack | Pitch;

export const MIN_HZ = 30;
export const MAX_HZ = 1400;

/** Length of a step, in seconds */
const STEP_S = 0.003;
/** What came before an attack: longer than a cycle of the lowest string */
const BEFORE_S = 0.036;
/** An attack is this much louder than what came before */
const RISE = 1.35;
/** And than the noise of the room */
const OVER_NOISE = 3.5;
/** Music without a rest is not noise, however long it lasts */
const MAX_NOISE = 0.004;
/** Below this it is not played, about -56 dB */
const MIN_LEVEL = 0.0015;
/** Two attacks closer than this are one */
const APART_S = 0.05;
/** The start of an attack is where it goes over this part of its peak */
const START_PART = 0.15;
const PEAK_S = 0.006;

/** Part of the spectrum that has to be new, and what lets another change count */
const NEW_PART = 0.05;
const NEW_AGAIN = 0.025;
/** A change is seen when this much of it is in the window */
const FLUX_DELAY_S = 0.008;
/** The rise tells the time better: wait for it */
const FLUX_WAIT_S = 0.012;
const STILL = 0.35;

/** The pick makes noise at first */
const SKIP_S = 0.012;
/** Two cycles of the lowest note. With less, a harmonic can pass for the note. */
const WINDOW_S = 2.1 / MIN_HZ;
const PITCH_STEP_S = 0.012;
const MIN_CLARITY = 0.88;
/** Two readings in a row that agree, in cents */
const AGREE_CENTS = 12;
/** A string goes a bit down after the attack, so the pitch is read again */
const SETTLED_S = 0.22;
const GIVE_UP_S = 0.4;
const DECIMATION = 4;

export function centsBetween(hz: number, reference: number): number {
    return 1200 * Math.log2(hz / reference);
}

/** Similarity of the samples with themselves some samples later, from -1 to 1. */
function similarity(samples: Float32Array, lag: number): number {
    let product = 0;
    let energy = 0;
    for (let i = 0; i + lag < samples.length; i++) {
        const a = samples[i];
        const b = samples[i + lag];
        product += a * b;
        energy += a * a + b * b;
    }
    return energy > 0 ? (2 * product) / energy : 0;
}

/** Offset of the top of a parabola through three points, from -0.5 to 0.5, and its height. */
function top(before: number, middle: number, after: number): { offset: number; value: number } {
    const bend = before - 2 * middle + after;
    const offset = bend < 0 ? clamp((before - after) / (2 * bend), -0.5, 0.5) : 0;
    return { offset, value: middle - ((before - after) * offset) / 4 };
}

function decimate(samples: Float32Array): Float32Array {
    const result = new Float32Array(Math.floor(samples.length / DECIMATION));
    for (let i = 0; i < result.length; i++) {
        let sum = 0;
        for (let j = 0; j < DECIMATION; j++) {
            sum += samples[i * DECIMATION + j];
        }
        result[i] = sum / DECIMATION;
    }
    return result;
}

/** The note of a window that holds at least two of its cycles. Null when the sound does not repeat clearly. */
export function readPitch(input: Float32Array, rate: number): { hz: number; clarity: number } | null {
    let mean = 0;
    for (const sample of input) {
        mean += sample / input.length;
    }
    const samples = input.map((sample) => sample - mean);
    const small = decimate(samples);
    const smallRate = rate / DECIMATION;
    const from = Math.max(2, Math.floor(smallRate / MAX_HZ) - 1);
    const to = Math.min(Math.ceil(smallRate / MIN_HZ), Math.floor(small.length / 2));
    const curve = new Float32Array(to + 2);
    for (let lag = from - 1; lag <= to + 1; lag++) {
        curve[lag] = similarity(small, lag);
    }
    // The first cycle is preceded by a valley. Without it, a low note looks like a very high one.
    let start = 1;
    while (start < to && similarity(small, start) > 0) {
        start++;
    }
    const peaks: { lag: number; value: number }[] = [];
    for (let lag = Math.max(from, start); lag <= to; lag++) {
        if (curve[lag] > 0 && curve[lag] >= curve[lag - 1] && curve[lag] > curve[lag + 1]) {
            const { offset, value } = top(curve[lag - 1], curve[lag], curve[lag + 1]);
            peaks.push({ lag: lag + offset, value });
        }
    }
    const best = Math.max(0, ...peaks.map(({ value }) => value));
    // Two cycles repeat as well as one: the first good one is the note
    const first = peaks.find(({ value }) => value >= best * 0.93);
    if (!first) {
        return null;
    }

    const refine = (guess: number, reach: number) => {
        let found = Math.round(guess);
        let value = -1;
        for (let lag = Math.max(2, Math.floor(guess - reach)); lag <= Math.ceil(guess + reach); lag++) {
            const now = similarity(samples, lag);
            if (now > value) {
                [found, value] = [lag, now];
            }
        }
        const fine = top(similarity(samples, found - 1), value, similarity(samples, found + 1));
        return { lag: found + fine.offset, value: fine.value };
    };
    let { lag, value: clarity } = refine(first.lag * DECIMATION, DECIMATION);
    // Several cycles together measure one of them better
    const cycles = Math.floor(samples.length / 2 / lag);
    if (cycles > 1) {
        lag = refine(lag * cycles, 2).lag / cycles;
    }
    const hz = rate / lag;
    return clarity >= MIN_CLARITY && hz >= MIN_HZ && hz <= MAX_HZ ? { hz, clarity } : null;
}

interface Listening {
    id: number;
    frame: number;
    nextAt: number;
    last: number | null;
    told: boolean;
}

export class Detector {
    private step: number;
    private before: number[] = [];
    private beforeLength: number;
    /** The last samples as they came */
    private recent: Float32Array;
    /** Frame after the last one in `recent` */
    private end = 0;
    private isEmpty = true;
    private pendingFrom = 0;
    private noise = MAX_NOISE;
    private knowsNoise = false;
    private lastAttack = -Infinity;
    /** An attack whose peak is still to come */
    private rising: { from: number; before: number; until: number } | null = null;
    private listening: Listening | null = null;
    private flux: Flux;
    private fluxAt = 0;
    private isFluxReady = true;
    /** A change that waits for its rise */
    private change: number | null = null;
    private ids = 0;

    constructor(readonly rate: number, private emit: (heard: Heard) => void) {
        this.step = Math.round(rate * STEP_S);
        this.beforeLength = Math.ceil(BEFORE_S / STEP_S);
        this.recent = new Float32Array(Math.ceil(rate * 0.6));
        this.flux = new Flux(rate);
    }

    /** What is not known after a gap is not made up: it starts again. */
    reset(): void {
        this.before = [];
        this.rising = null;
        this.listening = null;
        this.isEmpty = true;
        this.change = null;
        this.isFluxReady = true;
        this.flux.reset();
        this.lastAttack = -Infinity;
    }

    /** @param frame Place of the first sample. If it does not follow the last ones, there was a gap. */
    push(samples: Float32Array, frame: number): void {
        if (this.isEmpty || frame !== this.end) {
            this.reset();
            this.recent.fill(0);
            this.isEmpty = false;
            this.end = frame;
            this.pendingFrom = frame;
            this.fluxAt = frame + this.flux.size;
        }
        for (let i = 0; i < samples.length; i += this.step) {
            const part = samples.subarray(i, i + this.step);
            this.recent.copyWithin(0, part.length);
            this.recent.set(part, this.recent.length - part.length);
            this.end += part.length;
            while (this.end >= this.fluxAt) {
                this.compare(this.fluxAt);
                this.fluxAt += this.flux.hop;
            }
            while (this.end - this.pendingFrom >= this.step) {
                this.consider(this.pendingFrom);
                this.pendingFrom += this.step;
            }
        }
    }

    /** Samples between two frames, among the recent ones. */
    private slice(from: number, to: number): Float32Array {
        const offset = this.recent.length - this.end;
        return this.recent.subarray(Math.max(0, from + offset), Math.max(0, to + offset));
    }

    /** Difference between neighbors: the pick stands out, and a string that goes on ringing hides it less. */
    private peak(from: number, to: number): number {
        const samples = this.slice(from - 1, to);
        let peak = 0;
        for (let i = 1; i < samples.length; i++) {
            peak = Math.max(peak, Math.abs(samples[i] - 0.9 * samples[i - 1]));
        }
        return peak;
    }

    private consider(from: number): void {
        const to = from + this.step;
        const level = this.peak(from, to);
        const before = Math.max(0, ...this.before);
        if (this.rising) {
            if (to >= this.rising.until) {
                this.tell(this.rising);
                this.rising = null;
            }
        } else if (
            this.before.length === this.beforeLength && level > MIN_LEVEL && level > before * RISE && level > this.noise * OVER_NOISE &&
            from - this.lastAttack > APART_S * this.rate
        ) {
            this.rising = { from, before, until: to + Math.round(PEAK_S * this.rate) };
            this.change = null;
        }
        if (this.change !== null && to > this.change + (FLUX_DELAY_S + FLUX_WAIT_S) * this.rate) {
            const frame = this.change;
            this.change = null;
            // A string that is stopped changes too, but it does not go on sounding
            const isSounding = level > before * STILL && level > Math.max(MIN_LEVEL, this.noise * OVER_NOISE);
            if (isSounding && frame - this.lastAttack > APART_S * this.rate) {
                this.start(frame, level);
            }
        }
        // The noise goes up slowly and down at once
        this.noise = level < this.noise ? this.noise * 0.9 + level * 0.1 : Math.min(MAX_NOISE, this.noise * 1.0006 + 1e-9);
        this.before.push(level);
        if (!this.knowsNoise && this.before.length === this.beforeLength) {
            this.knowsNoise = true;
            this.noise = Math.min(MAX_NOISE, Math.max(...this.before));
        }
        if (this.before.length > this.beforeLength) {
            this.before.shift();
        }
        this.listen(to);
    }

    private tell({ from, before, until }: { from: number; before: number; until: number }): void {
        const level = this.peak(from, until);
        const threshold = Math.max(before * 1.15, level * START_PART);
        const start = from - this.step;
        const samples = this.slice(start - 1, until);
        let i = 1;
        while (i < samples.length - 1 && Math.abs(samples[i] - 0.9 * samples[i - 1]) < threshold) {
            i++;
        }
        this.start(start + i - 1, level);
    }

    /** Look for what is new in the spectrum. */
    private compare(at: number): void {
        const fresh = this.flux.read(this.slice(at - this.flux.size, at));
        if (fresh < NEW_AGAIN) {
            this.isFluxReady = true;
        } else if (fresh > NEW_PART && this.isFluxReady) {
            this.isFluxReady = false;
            if (!this.rising) {
                this.change = at - Math.round(FLUX_DELAY_S * this.rate);
            }
        }
    }

    private start(frame: number, level: number): void {
        this.lastAttack = frame;
        const id = ++this.ids;
        this.listening = { id, frame, nextAt: frame + Math.round((SKIP_S + WINDOW_S) * this.rate), last: null, told: false };
        this.emit({ type: "attack", id, frame, level });
    }

    private listen(now: number): void {
        const note = this.listening;
        if (!note || now < note.nextAt) {
            return;
        }
        note.nextAt += Math.round(PITCH_STEP_S * this.rate);
        const age = (now - note.frame) / this.rate;
        const isSettled = age >= SETTLED_S;
        if (note.told && !isSettled) {
            return;
        }
        const read = readPitch(this.slice(now - Math.round(WINDOW_S * this.rate), now), this.rate);
        const agrees = read && note.last !== null && Math.abs(centsBetween(read.hz, note.last)) <= AGREE_CENTS;
        note.last = read?.hz ?? null;
        if (agrees) {
            note.told = true;
            this.emit({ type: "pitch", id: note.id, hz: read.hz, clarity: read.clarity, frame: now, isFinal: isSettled });
        }
        if ((agrees && isSettled) || age > GIVE_UP_S) {
            this.listening = null;
        }
    }
}
