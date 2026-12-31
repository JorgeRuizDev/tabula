const HALF = 15;
/** Low-pass filter under a quarter of the rate */
const kernel = Float32Array.from({ length: 2 * HALF + 1 }, (_, i) => {
    const x = i - HALF;
    const sinc = x ? Math.sin((Math.PI * x) / 2) / (Math.PI * x) : 0.5;
    return sinc * (0.54 + 0.46 * Math.cos((Math.PI * x) / (HALF + 1)));
});

/** Half of the samples. Finding the beats does not need more, and it is twice as fast. */
export function halve(pcm: Float32Array): Float32Array {
    const out = new Float32Array(pcm.length >> 1);
    for (let i = 0; i < out.length; i++) {
        let sum = 0;
        for (let k = -HALF; k <= HALF; k++) sum += (pcm[2 * i + k] ?? 0) * kernel[k + HALF];
        out[i] = sum;
    }
    return out;
}
