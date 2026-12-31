//! Pitch and level tracking inside the narrow band around one expected note.

use crate::math::{exp2, log2, sin_cos, sqrt};
use crate::HOP_S;

/// Search band around the written note, in cents. It never depends on the written bend, because that
/// may be wrong, and it stays under one octave so octave errors are impossible.
const BELOW: f32 = 400.0;
const ABOVE: f32 = 560.0;

/// Pitch candidates kept per frame.
const CANDS: usize = 3;
/// `f32`s of scratch each frame needs: candidates (cents, clarity, back pointer).
pub const SCRATCH_PER_FRAME: usize = CANDS * 3;
/// Frames whose best match is worse than this carry no pitch.
const VOICED: f32 = 0.45;

pub fn midi_to_hz(midi: f32) -> f32 {
    440.0 * exp2((midi - 69.0) / 12.0)
}

/// Correlation of two equally long slices, normalised to `[-1, 1]`.
fn correlation(a: &[f32], b: &[f32]) -> f32 {
    let (ab, aa, bb) = products(a, b);
    let energy = aa * bb;
    if energy < 1e-16 {
        0.0
    } else {
        ab / sqrt(energy)
    }
}

/// Sums of `a * b`, `a * a` and `b * b`. Nearly all the time goes here, and with `opt-level = "s"` the
/// compiler does not vectorise it by itself.
#[cfg(target_arch = "wasm32")]
fn products(a: &[f32], b: &[f32]) -> (f32, f32, f32) {
    use core::arch::wasm32::*;
    let zero = f32x4_splat(0.0);
    let (mut ab, mut aa, mut bb) = (zero, zero, zero);
    for (x, y) in a.as_chunks::<4>().0.iter().zip(b.as_chunks::<4>().0) {
        // SAFETY: both chunks are 16 bytes long, and `v128_load` takes any alignment.
        let (x, y) = unsafe { (v128_load(x.as_ptr().cast()), v128_load(y.as_ptr().cast())) };
        ab = f32x4_add(ab, f32x4_mul(x, y));
        aa = f32x4_add(aa, f32x4_mul(x, x));
        bb = f32x4_add(bb, f32x4_mul(y, y));
    }
    let sum = |v| f32x4_extract_lane::<0>(v) + f32x4_extract_lane::<1>(v) + f32x4_extract_lane::<2>(v) + f32x4_extract_lane::<3>(v);
    (sum(ab), sum(aa), sum(bb))
}

#[cfg(not(target_arch = "wasm32"))]
fn products(a: &[f32], b: &[f32]) -> (f32, f32, f32) {
    let mut sums = [[0.0f32; 4]; 3];
    for (x, y) in a.as_chunks::<4>().0.iter().zip(b.as_chunks::<4>().0) {
        for i in 0..4 {
            sums[0][i] += x[i] * y[i];
            sums[1][i] += x[i] * x[i];
            sums[2][i] += y[i] * y[i];
        }
    }
    let [ab, aa, bb] = sums.map(|v| v[0] + v[1] + v[2] + v[3]);
    (ab, aa, bb)
}

/// Similarity between the audio just before and just after `center`, `lag` samples apart. Being
/// symmetric, a pitch that is gliding is read at `center` and not earlier or later.
fn similarity(x: &[f32], center: usize, lag: usize, window: usize) -> f32 {
    let half = (lag + window) / 2;
    if center < half {
        return 0.0;
    }
    let a = center - half;
    if a + lag + window > x.len() {
        return 0.0;
    }
    correlation(&x[a..a + window], &x[a + lag..a + lag + window])
}

/// Offset and height of the top of the parabola through three equidistant points.
fn parabola(l: f32, c: f32, r: f32) -> (f32, f32) {
    let d = l - 2.0 * c + r;
    if d >= 0.0 {
        return (0.0, c);
    }
    let p = 0.5 * (l - r) / d;
    (p, c - 0.25 * (l - r) * p)
}

/// Second order Butterworth filter, in place.
fn filter(x: &mut [f32], cutoff: f32, sr: f32, high_pass: bool) {
    let (sin, cos) = sin_cos(core::f32::consts::TAU * cutoff / sr);
    let alpha = sin * core::f32::consts::FRAC_1_SQRT_2;
    let a0 = 1.0 + alpha;
    let sign = if high_pass { -1.0 } else { 1.0 };
    let b1 = (1.0 - sign * cos) / a0;
    let b0 = b1 * 0.5;
    let (b1, a1, a2) = (b1 * sign, -2.0 * cos / a0, (1.0 - alpha) / a0);
    let (mut z1, mut z2) = (0.0, 0.0);
    for v in x {
        let i = *v;
        let o = b0 * i + z1;
        z1 = b1 * i - a1 * o + z2;
        z2 = b0 * i - a2 * o;
        *v = o;
    }
}

/// Fills `cents` (relative to `midi`, NaN without a pitch) and `level`, one value per hop.
/// Frame `i` is centered on sample `first + i * HOP_S * sr` of `x`, which gets filtered in place.
#[allow(clippy::too_many_arguments)]
pub fn track(x: &mut [f32], sr: f32, first: f32, midi: f32, cents: &mut [f32], level: &mut [f32], scratch: &mut [f32]) {
    let f0 = midi_to_hz(midi);
    let nyquist = sr * 0.45;
    // Drop bass and kick below the note, and cymbals above it.
    filter(x, 0.6 * f0, sr, true);
    filter(x, 0.6 * f0, sr, true);
    filter(x, (5.0 * f0).clamp(2500.0, 8000.0).min(nyquist), sr, false);

    let period = sr / f0;
    let window = ((period * 2.0).max(sr * 0.012) as usize) & !3;
    let min_lag = ((period * exp2(-ABOVE / 1200.0)) as usize).max(3);
    let max_lag = (period * exp2(BELOW / 1200.0)) as usize + 1;
    // Whole periods, so the waveform itself does not ripple the level.
    let level_len = (period * ((sr * 0.01 / period) as usize + 1) as f32) as usize;
    let hop = HOP_S * sr;
    let to_cents = |lag: f32| 1200.0 * log2(period / lag);

    let n = cents.len();
    let (cand_cents, rest) = scratch.split_at_mut(n * CANDS);
    let (cost, back) = rest.split_at_mut(n * CANDS);

    for i in 0..n {
        let center = (first + i as f32 * hop) as usize;
        let from = center.saturating_sub(level_len / 2).min(x.len());
        let part = &x[from..(from + level_len).min(x.len())];
        level[i] = sqrt(part.iter().map(|v| v * v).sum::<f32>() / level_len as f32);

        let mut best = [(0.0f32, 0.0f32); CANDS];
        let mut l = similarity(x, center, min_lag - 1, window);
        let mut c = similarity(x, center, min_lag, window);
        for lag in min_lag..=max_lag {
            let r = similarity(x, center, lag + 1, window);
            if c > l && c >= r && c > 0.3 {
                let (p, top) = parabola(l, c, r);
                let mut new = (to_cents(lag as f32 + p), top.min(1.0));
                for b in &mut best {
                    if new.1 > b.1 {
                        core::mem::swap(b, &mut new);
                    }
                }
            }
            l = c;
            c = r;
        }

        // Cheapest path so far: prefer clear candidates, but do not hop around between them. The
        // price of a jump is capped, since real notes do change.
        for (k, b) in best.iter().enumerate() {
            let (mut price, mut from) = (0.0, 0);
            if i > 0 {
                price = f32::MAX;
                for j in 0..CANDS {
                    let q = (i - 1) * CANDS + j;
                    let p = cost[q] + ((b.0 - cand_cents[q]).abs() * 0.002).min(0.3);
                    if p < price {
                        price = p;
                        from = j;
                    }
                }
            }
            let q = i * CANDS + k;
            cand_cents[q] = b.0;
            cost[q] = price + 1.0 - b.1;
            back[q] = from as f32;
        }
    }

    let mut k = 0;
    if n > 0 {
        for j in 1..CANDS {
            if cost[(n - 1) * CANDS + j] < cost[(n - 1) * CANDS + k] {
                k = j;
            }
        }
    }
    for i in (0..n).rev() {
        let c = cand_cents[i * CANDS + k];
        k = back[i * CANDS + k] as usize;
        let center = (first + i as f32 * hop) as usize;
        let lag = period * exp2(-c / 1200.0);
        let r = similarity(x, center, (lag + 0.5) as usize, window);
        if r < VOICED {
            cents[i] = f32::NAN;
            continue;
        }
        cents[i] = c;
        // Compare several periods apart: the same timing error then weighs that much less.
        let m = ((sr * 0.008 / lag) as usize).min(6);
        if m > 1 {
            let at = (lag * m as f32 + 0.5) as usize;
            let (l, mid, r) = (similarity(x, center, at - 1, window), similarity(x, center, at, window), similarity(x, center, at + 1, window));
            let (p, _) = parabola(l, mid, r);
            if mid > VOICED && p.abs() <= 1.0 {
                cents[i] = to_cents((at as f32 + p) / m as f32);
            }
        }
    }
}
