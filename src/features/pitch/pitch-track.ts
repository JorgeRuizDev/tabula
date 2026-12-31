/** Harmonic candidates on a shared time grid. A silent state permits gaps in the melody. */
import { hzOf } from "@/shared/music/pitch.ts";
import { clamp } from "@/shared/math.ts";

/** Seconds between two points of a curve */
export const HOP_S = 0.005;
/** How far below and above the written note it looks, in cents */
const BELOW = 400;
const ABOVE = 560;
const STEP = 5;
const STATES = (BELOW + ABOVE) / STEP + 1;
/** The highest harmonic that is looked at, in Hz */
const TOP_HZ = 5000;
/** A pitch that is held for a frame wins over silence by this much */
const SILENCE = 0.4;
/** Moving costs this much each 100 cents, and leaving the line costs this */
const MOVE = 0.6;
const LEAP = 1;
/** Fastest movement between two frames, in cents */
const MAX_STEP = 45;

const cents = (k: number) => -BELOW + k * STEP;

/** Reuse the permutation and rotations for every frame of this sample rate. */
function fftPlan(window: number) {
    const reverse = new Uint32Array(window);
    for (let i = 1; i < window; i++) reverse[i] = (reverse[i >> 1] >> 1) | ((i & 1) * (window >> 1));
    const cos = new Float64Array(window * 4);
    const sin = new Float64Array(window * 4);
    for (let length = 8; length <= window * 4; length <<= 1) {
        const angle = (-2 * Math.PI) / length;
        const [wr, wi] = [Math.cos(angle), Math.sin(angle)];
        let cr = 1, ci = 0;
        for (let k = 0; k < length / 2; k++) {
            cos[length / 2 + k] = cr;
            sin[length / 2 + k] = ci;
            [cr, ci] = [cr * wr - ci * wi, cr * wi + ci * wr];
        }
    }
    return { reverse, cos, sin };
}

function fft(re: Float32Array, im: Float32Array, { cos, sin }: ReturnType<typeof fftPlan>): void {
    const n = re.length;
    for (let length = 8; length <= n; length <<= 1) {
        const half = length >> 1;
        for (let i = 0; i < n; i += length) {
            for (let k = 0; k < half; k++) {
                const cr = cos[half + k], ci = sin[half + k];
                const a = i + k;
                const b = a + half;
                const tr = re[b] * cr - im[b] * ci;
                const ti = re[b] * ci + im[b] * cr;
                re[b] = re[a] - tr;
                im[b] = im[a] - ti;
                re[a] += tr;
                im[a] += ti;
            }
        }
    }
}

/**
 * Compressed spectra of an audio, one every 5 ms, made only where they are asked for and kept for the next
 * notes: a bar tried earlier and later needs the same frames again.
 */
export class Spectrogram {
    readonly window: number;
    readonly size: number;
    readonly binHz: number;
    readonly bins: number;
    private rows = new Map<number, Float32Array>();
    private taper: Float32Array;
    private re: Float32Array;
    private im: Float32Array;
    private plan: ReturnType<typeof fftPlan>;

    constructor(readonly pcm: Float32Array, readonly sampleRate: number) {
        // 46 ms, and four times as many points for a fine reading of each peak
        this.window = 2 ** Math.round(Math.log2(0.046 * sampleRate));
        this.size = this.window * 4;
        this.binHz = sampleRate / this.size;
        this.bins = Math.ceil(TOP_HZ / this.binHz) + 2;
        this.taper = Float32Array.from({ length: this.window }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / this.window));
        this.re = new Float32Array(this.size);
        this.im = new Float32Array(this.size);
        this.plan = fftPlan(this.window);
    }

    get frames(): number {
        return Math.floor(this.pcm.length / this.sampleRate / HOP_S);
    }

    /** A later clipped note can regenerate its frames from the original PCM. */
    clear(): void {
        this.rows.clear();
    }

    row(frame: number): Float32Array {
        let row = this.rows.get(frame);
        if (row) return row;
        const { re, im, window, pcm, taper } = this;
        im.fill(0);
        const center = Math.round(frame * HOP_S * this.sampleRate) - window / 2;
        // With 4x zero padding, each bit-reversed group starts with one sample
        // and three zeros. The first two FFT stages just copy that sample.
        for (let i = 0; i < window; i++) {
            const k = center + i;
            const j = this.plan.reverse[i] * 4;
            const value = k >= 0 && k < pcm.length ? pcm[k] * taper[i] : 0;
            re[j] = value;
            re[j + 1] = value;
            re[j + 2] = value;
            re[j + 3] = value;
        }
        fft(re, im, this.plan);
        row = new Float32Array(this.bins);
        // The square root of the magnitude: loud peaks do not hide the weaker harmonics
        for (let b = 0; b < this.bins; b++) row[b] = Math.sqrt(Math.hypot(re[b], im[b]));
        // Bound memory even for long sustained notes and repeated alignment tries.
        if (this.rows.size >= 4096) this.rows.delete(this.rows.keys().next().value!);
        this.rows.set(frame, row);
        return row;
    }
}

/** A note to follow: seconds in the audio, and the written pitch with the tuning of the recording */
export interface Wanted {
    start: number;
    end: number;
    midi: number;
    bend?: [number, number, number];
    tail?: number;
}

export interface Followed {
    /** Where the curve starts, in seconds: 0.12 s before the written start */
    from: number;
    /** Cents over the written note every 5 ms, NaN where nothing sounds */
    cents: Float32Array;
    /** How strong the clearest pitch is at each point, which the drums do not move */
    level: Float32Array;
    /** Share of the written length with a pitch */
    voiced: number;
    /** How clear its harmonics are along the line, about 1 for a usual note of the song */
    salience: number;
    ambiguity: number;
}

/** Seconds before the written start where a note is looked for */
export const EARLY_S = 0.12;

interface Grid {
    salience: Float32Array;
    level: Float32Array;
    frames: number;
    first: number;
}

/** How much each possible pitch sounds at each frame, before it is compared with the rest of the song */
function grid(spectrum: Spectrogram, note: Wanted): Grid {
    const first = Math.max(0, Math.round((note.start - EARLY_S) / HOP_S));
    const frames = clamp(Math.round((note.end + (note.tail ?? 0) - first * HOP_S) / HOP_S), 0, spectrum.frames - first);
    const reference = hzOf(note.midi);
    const low = reference * 2 ** (-BELOW / 1200);
    const high = reference * 2 ** (ABOVE / 1200);
    const harmonics = clamp(Math.floor(TOP_HZ / high), 2, 10);
    const { binHz } = spectrum;
    const b0 = Math.max(1, Math.floor((low * 0.5) / binHz));
    const b1 = Math.min(spectrum.bins - 2, Math.ceil((high * (harmonics + 1)) / binHz));
    const salience = new Float32Array(frames * STATES);
    const level = new Float32Array(frames);
    const row = new Float32Array(spectrum.bins);
    const background = new Float32Array(spectrum.bins);
    const attack = Math.round(note.start / HOP_S);
    const before = Math.max(0, attack - 24);
    const until = Math.max(before, attack - 8);
    for (let frame = before; frame < until; frame += 2) {
        const sample = spectrum.row(frame);
        for (let b = b0; b <= b1; b++) background[b] += sample[b] / Math.ceil((until - before) / 2);
    }
    const bounds = note.bend ?? [0, 0, 0];
    // Adjacent frets share spectral bins. Preserve the expected attack when the
    // preceding note is close enough for its window to cover these harmonics.
    const expected = reference * 2 ** (bounds[0] / 1200);
    for (let h = 1; h <= harmonics; h++) {
        const center = Math.round(expected * h / binHz);
        for (let b = Math.max(0, center - 4); b <= Math.min(b1, center + 4); b++) background[b] *= 0.15;
    }
    const bottom = Math.min(...bounds);
    const top = Math.max(...bounds);
    const prior = Float32Array.from({ length: STATES }, (_, k) => {
        const distance = Math.max(0, bottom - cents(k), cents(k) - top);
        return 1 / (1 + distance / (note.bend ? 500 : 220));
    });
    const reach = Math.max(3, Math.round(60 / binHz));
    // The frequencies of every state and harmonic, the same in each frame
    const halfCount = Math.min(4, harmonics);
    const stride = harmonics + halfCount;
    const bins = new Uint32Array(STATES * stride);
    const fractions = new Float32Array(bins.length);
    const weights = Float32Array.from({ length: stride }, (_, h) => 1 / Math.sqrt(h < harmonics ? h + 1 : h - harmonics + 1.5));
    for (let k = 0; k < STATES; k++) {
        const f = reference * 2 ** (cents(k) / 1200);
        for (let h = 0; h < stride; h++) {
            const multiple = h < harmonics ? h + 1 : h - harmonics + 1.5;
            const position = Math.fround(multiple * f / binHz);
            const index = k * stride + h;
            bins[index] = Math.floor(position);
            fractions[index] = position - bins[index];
        }
    }
    const at = (index: number) => {
        const j = bins[index];
        const u = fractions[index];
        const left = row[j], right = row[j + 1];
        return Math.max(left * (1 - u) + right * u, 0.85 * Math.max(left, right));
    };
    for (let i = 0; i < frames; i++) {
        const raw = spectrum.row(first + i);
        const attenuation = note.bend ? clamp((note.end - (first + i) * HOP_S) * 2, 0, 0.65) : 0.65;
        // Without the slow tilt and the noise of the drums: what is left are the peaks
        let sum = 0;
        let count = 0;
        for (let b = b0; b <= Math.min(b1, b0 + reach); b++) {
            sum += raw[b];
            count++;
        }
        for (let b = b0; b <= b1; b++) {
            const mean = sum / count;
            const add = b + reach + 1;
            const drop = b - reach;
            if (add <= b1) {
                sum += raw[add];
                count++;
            }
            if (drop >= b0) {
                sum -= raw[drop];
                count--;
            }
            const peak = Math.max(0, raw[b] - mean);
            row[b] = Math.max(peak * 0.22, peak - attenuation * background[b]);
        }
        let strongest = 0;
        for (let k = 0; k < STATES; k++) {
            let s = 0;
            const start = k * stride;
            for (let h = 0; h < harmonics; h++) s += at(start + h) * weights[h];
            // A pitch whose half steps between harmonics are also full is a lower one, or another sound
            let o = 0;
            for (let h = harmonics; h < stride; h++) o += at(start + h) * weights[h];
            salience[i * STATES + k] = Math.max(0, s - 0.5 * o) * prior[k];
            strongest = Math.max(strongest, salience[i * STATES + k]);
        }
        level[i] = strongest;
    }
    return { salience, level, frames, first };
}

/** Exact 98th percentile. Nonnegative floats sort in the same order as their
 * unsigned bit patterns. Count only the bucket containing the desired rank. */
function loudness(salience: Float32Array): number {
    if (!salience.length) return 0;
    const bits = new Uint32Array(salience.buffer, salience.byteOffset, salience.length);
    const counts = new Uint32Array(256);
    let rank = Math.floor(bits.length * 0.98);
    let prefix = 0;
    for (let shift = 24; shift >= 0; shift -= 8) {
        counts.fill(0);
        for (let i = 0; i < bits.length; i++) {
            const value = bits[i];
            if (shift === 24 || value >>> (shift + 8) === prefix) counts[(value >>> shift) & 255]++;
        }
        let bucket = 0;
        while (rank >= counts[bucket]) rank -= counts[bucket++];
        prefix = (prefix << 8) | bucket;
    }
    return new Float32Array(new Uint32Array([prefix]).buffer)[0];
}

/**
 * @param reference The usual loudness of the notes of this song, from {@link loudness}
 */
export function follow(spectrum: Spectrogram, note: Wanted, reference: number): Followed {
    return trace(grid(spectrum, note), note, reference);
}

/** Reuse the initial grids to calibrate the level and trace the first notes. */
export function calibrate(spectrum: Spectrogram, notes: Wanted[], reuse = true) {
    const grids: (Grid | undefined)[] = [];
    let remaining = 4096;
    const levels = notes.map((note) => {
        const g = grid(spectrum, note);
        const written = clamp(Math.round((note.end - g.first * HOP_S) / HOP_S), 0, g.frames);
        // A tail can extend the trace, but must not change its reference level.
        if (reuse && g.frames <= remaining) {
            grids.push(g);
            remaining -= g.frames;
        } else grids.push(undefined);
        return loudness(g.salience.subarray(0, written * STATES));
    }).filter((v) => v > 0).sort((a, b) => a - b);
    const reference = levels[levels.length >> 1] || 1e-9;
    return { reference, lines: grids.map((g, i) => g && trace(g, notes[i], reference)) };
}

function trace({ salience, level, frames, first }: Grid, note: Wanted, reference: number): Followed {
    const n = frames;
    const scale = reference > 0 ? 1 / reference : 0;
    for (let q = 0; q < salience.length; q++) salience[q] = Math.min(2.5, salience[q] * scale);

    // The most likely line, where silence is the last state
    const silence = STATES;
    const states = STATES + 1;
    let previous = new Float32Array(states);
    let current = new Float32Array(states);
    // 193 pitches plus silence fit in one byte.
    const back = new Uint8Array(n * states);
    const reach = Math.round(MAX_STEP / STEP);
    const cost = MOVE * STEP / 100;
    if (n) {
        previous.set(salience.subarray(0, STATES));
        previous[silence] = SILENCE;
    }
    for (let i = 1; i < n; i++) {
        let best = -1e9;
        let bestAt = 0;
        for (let k = 0; k < STATES; k++) {
            if (previous[k] > best) {
                best = previous[k];
                bestAt = k;
            }
        }
        for (let k = 0; k < STATES; k++) {
            let value = previous[silence] - 0.2;
            let from = silence;
            if (best - LEAP > value) [value, from] = [best - LEAP, bestAt];
            // No other local candidate can beat the current pitch if even the
            // strongest one would lose after a single step.
            const stay = previous[k];
            const reachHere = stay > best - cost ? 0 : reach;
            const left = Math.max(0, k - reachHere);
            const right = Math.min(STATES - 1, k + reachHere);
            for (let j = left; j <= right; j++) {
                const v = previous[j] - cost * Math.abs(j - k);
                if (v > value) {
                    value = v;
                    from = j;
                }
            }
            current[k] = value + salience[i * STATES + k];
            back[i * states + k] = from;
        }
        let quiet = previous[silence];
        let quietFrom = silence;
        if (best - 0.2 > quiet) [quiet, quietFrom] = [best - 0.2, bestAt];
        current[silence] = quiet + SILENCE;
        back[i * states + silence] = quietFrom;
        [previous, current] = [current, previous];
    }
    const line = new Float32Array(n).fill(NaN);
    let k = 0;
    for (let j = 1; j < states; j++) if (previous[j] > previous[k]) k = j;
    for (let i = n - 1; i >= 0; i--) {
        if (k < STATES) {
            // Between two steps of the grid
            const [l, c, r] = [salience[i * STATES + Math.max(0, k - 1)], salience[i * STATES + k], salience[i * STATES + Math.min(STATES - 1, k + 1)]];
            const d = l - 2 * c + r;
            line[i] = cents(k + (d < 0 ? clamp((0.5 * (l - r)) / d, -0.5, 0.5) : 0));
        }
        k = back[i * states + k];
    }
    // A median of five takes the single wrong readings away
    const smooth = new Float32Array(n).fill(NaN);
    const near: number[] = [];
    for (let i = 0; i < n; i++) {
        if (Number.isNaN(line[i])) continue;
        near.length = 0;
        for (let j = Math.max(0, i - 2); j <= Math.min(n - 1, i + 2); j++) if (!Number.isNaN(line[j])) near.push(line[j]);
        near.sort((a, b) => a - b);
        smooth[i] = near[near.length >> 1];
    }
    const written = Math.min(n, Math.max(0, Math.round(note.start / HOP_S) - first));
    const end = Math.min(n, Math.round(note.end / HOP_S) - first);

    let ambiguous = 0;
    let voiced = 0;
    let clear = 0;
    for (let i = written; i < end; i++) {
        if (Number.isNaN(line[i])) continue;
        voiced++;
        const chosen = Math.round((line[i] + BELOW) / STEP);
        const value = salience[i * STATES + chosen];
        clear += value;
        let rival = 0;
        for (let j = 0; j < STATES; j++) {
            if (Math.abs(j - chosen) >= 16) rival = Math.max(rival, salience[i * STATES + j]);
        }
        if (rival > value * 0.87) ambiguous++;
    }
    return { from: first * HOP_S, cents: smooth, level, voiced: voiced / Math.max(1, end - written), salience: voiced ? clear / voiced : 0, ambiguity: ambiguous / Math.max(1, voiced) };
}
