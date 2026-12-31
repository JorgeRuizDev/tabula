/**
 * New frequencies in a sound. A distorted or slurred guitar goes from one note to the next without getting louder,
 * so the rise in energy of `listen-detect.ts` does not see it, but its spectrum changes at once.
 */

/** Samples of a window, a power of two */
const SIZE = 1024;
const MAX_HZ = 5000;
/** Compared with the window this many steps before, which shares little with the present one */
const LAG = 3;
/** And with these ones before it: a cycle of a bass is longer than a window */
const CYCLE = 6;
/** What is this much quieter than the loudest frequency of the last moments does not count */
const RANGE = 100;
const FORGET = 0.985;

export class Flux {
    readonly hop: number;
    private window = Float32Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE));
    private re = new Float32Array(SIZE);
    private im = new Float32Array(SIZE);
    private last: Float32Array[] = [];
    private loudest = 0;
    private bins: number;

    constructor(rate: number) {
        this.hop = Math.round(rate * 0.006);
        this.bins = Math.min(SIZE / 2, Math.ceil((MAX_HZ * SIZE) / rate));
    }

    get size(): number {
        return SIZE;
    }

    reset(): void {
        this.last = [];
        this.loudest = 0;
    }

    /** How much is new in a window, from 0 to about 1. Vibrato moves to the next frequency and does not count. */
    read(samples: Float32Array): number {
        for (let i = 0; i < SIZE; i++) {
            this.re[i] = samples[i] * this.window[i];
            this.im[i] = 0;
        }
        transform(this.re, this.im);
        const size = new Float32Array(this.bins);
        let loudest = 0;
        for (let k = 1; k < this.bins; k++) {
            size[k] = Math.hypot(this.re[k], this.im[k]);
            loudest = Math.max(loudest, size[k]);
        }
        this.loudest = Math.max(loudest, this.loudest * FORGET);
        for (let k = 1; k < this.bins; k++) {
            size[k] = Math.log1p((RANGE * size[k]) / (this.loudest || 1)) / Math.log1p(RANGE);
        }
        const before = this.last.length === LAG + CYCLE ? this.last[0].map((value, k) => Math.max(value, ...this.last.slice(1, CYCLE + 1).map((other) => other[k]))) : null;
        let fresh = 0;
        let all = 0;
        for (let k = 1; before && k < this.bins; k++) {
            fresh += Math.max(0, size[k] - Math.max(before[k - 1], before[k], before[k + 1] ?? 0));
            all += size[k];
        }
        this.last.push(size);
        if (this.last.length > LAG + CYCLE) {
            this.last.shift();
        }
        return all > 0 ? fresh / all : 0;
    }
}

/** Fourier transform in place, of a length that is a power of two. */
function transform(re: Float32Array, im: Float32Array): void {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
        let bit = n >> 1;
        for (; j & bit; bit >>= 1) {
            j ^= bit;
        }
        j ^= bit;
        if (i < j) {
            [re[i], re[j]] = [re[j], re[i]];
            [im[i], im[j]] = [im[j], im[i]];
        }
    }
    for (let length = 2; length <= n; length <<= 1) {
        const angle = (-2 * Math.PI) / length;
        const [stepRe, stepIm] = [Math.cos(angle), Math.sin(angle)];
        for (let i = 0; i < n; i += length) {
            let [turnRe, turnIm] = [1, 0];
            for (let k = i; k < i + length / 2; k++) {
                const m = k + length / 2;
                const partRe = re[m] * turnRe - im[m] * turnIm;
                const partIm = re[m] * turnIm + im[m] * turnRe;
                re[m] = re[k] - partRe;
                im[m] = im[k] - partIm;
                re[k] += partRe;
                im[k] += partIm;
                [turnRe, turnIm] = [turnRe * stepRe - turnIm * stepIm, turnRe * stepIm + turnIm * stepRe];
            }
        }
    }
}
