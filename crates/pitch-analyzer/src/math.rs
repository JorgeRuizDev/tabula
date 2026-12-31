//! The few functions `core` does not offer, so the WASM build needs neither `std` nor `libm`.

use core::f32::consts::{FRAC_PI_2, LN_2, SQRT_2};

pub fn sqrt(x: f32) -> f32 {
    if x <= 0.0 {
        return 0.0;
    }
    let mut y = f32::from_bits((x.to_bits() >> 1) + 0x1fbd_1df5);
    for _ in 0..3 {
        y = 0.5 * (y + x / y);
    }
    y
}

/// `x` must be positive and normal.
pub fn log2(x: f32) -> f32 {
    let bits = x.to_bits();
    let mut exp = (bits >> 23) as i32 - 127;
    let mut m = f32::from_bits((bits & 0x7f_ffff) | 0x3f80_0000);
    if m > SQRT_2 {
        m *= 0.5;
        exp += 1;
    }
    let s = (m - 1.0) / (m + 1.0);
    let q = s * s;
    let ln = 2.0 * s * (1.0 + q * (1.0 / 3.0 + q * (0.2 + q * (1.0 / 7.0 + q / 9.0))));
    exp as f32 + ln / LN_2
}

/// Valid for the exponents of a normal `f32`.
pub fn exp2(x: f32) -> f32 {
    let mut i = x as i32;
    if (i as f32) > x {
        i -= 1;
    }
    let f = (x - i as f32) * LN_2;
    let mut sum = 1.0;
    let mut k = 8.0;
    while k > 0.0 {
        sum = 1.0 + sum * f / k;
        k -= 1.0;
    }
    sum * f32::from_bits(((i + 127) as u32) << 23)
}

/// Sine and cosine for `x` in `[0, pi]`.
pub fn sin_cos(x: f32) -> (f32, f32) {
    let s = quarter_sine(x * 0.5);
    let c = quarter_sine(FRAC_PI_2 - x * 0.5);
    (2.0 * s * c, 1.0 - 2.0 * s * s)
}

fn quarter_sine(x: f32) -> f32 {
    let q = x * x;
    x * (1.0 - q / 6.0 * (1.0 - q / 20.0 * (1.0 - q / 42.0 * (1.0 - q / 72.0 * (1.0 - q / 110.0)))))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_std() {
        for i in 1..20_000 {
            let x = i as f32 * 0.37;
            assert!((sqrt(x) / x.sqrt() - 1.0).abs() < 1e-6, "sqrt {x}");
            // 1e-5 octaves is about 0.01 cents
            assert!((log2(x) - x.log2()).abs() < 1e-5, "log2 {x}");
            let e = (i as f32 - 10_000.0) * 0.001;
            assert!((exp2(e) / e.exp2() - 1.0).abs() < 1e-6, "exp2 {e}");
            let a = i as f32 / 20_000.0 * core::f32::consts::PI;
            let (s, c) = sin_cos(a);
            assert!((s - a.sin()).abs() < 1e-6 && (c - a.cos()).abs() < 1e-6, "sin_cos {a}");
        }
    }
}
