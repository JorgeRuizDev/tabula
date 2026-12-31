//! Stiff strings, struck bars, tine pickups and tonewheel registrations.
use super::{Voice, TAU};

pub(super) fn start(v: &mut Voice, program: u32) {
    match program {
        0..=3 => piano(v, program),
        4..=7 => electric(v, program),
        8..=15 => mallet(v, program),
        16..=20 => organ(v, program),
        _ => reeds(v, program),
    }
}

fn piano(v: &mut Voice, program: u32) {
    let bright = [0.0, 0.25, 0.46, 0.1][program as usize];
    let register = ((v.key as f32 - 60.0) / 36.0).clamp(-1.0, 1.0);
    let stiffness = 0.00022 * (register * 3.2).exp() + 0.0001 * register.min(0.0).powi(2);
    let position = 0.115 - 0.014 * register;
    let sustain = 1.48 - 0.76 * register;
    let release = if v.key >= 90 {
        1.0
    } else {
        0.039 + 0.016 * (-register).max(0.0)
    };
    v.envelope(0.0009, release, sustain * 9.0, 0.24);
    let unisons = if v.key < 31 {
        1
    } else if v.key < 44 {
        2
    } else {
        3
    };
    let detune = if program == 3 { 0.005 } else { 0.00065 };
    let spread = 1.0 + 0.28 * v.random();
    let cutoff = 2.4 + 8.0 * v.velocity + 5.0 * bright - register;
    for n in 1..=16 {
        let harmonic = n as f32;
        // Stiff strings sharpen their overtones. The hammer position
        // places a spectral notch near the ninth partial.
        let ratio = harmonic * ((1.0 + stiffness * harmonic * harmonic) / (1.0 + stiffness)).sqrt();
        let strike = (0.5 * TAU * position * harmonic).sin() / (0.5 * TAU * position).sin();
        let strength = strike * (-harmonic / cutoff).exp() / harmonic.powf(1.23 - bright * 0.4);
        let lifetime = sustain / (1.0 + 0.24 * (harmonic - 1.0).powf(1.4));
        let strings = if n <= 6 { unisons } else { 1 };
        for s in 0..strings {
            let cents = if s == 0 {
                0.0
            } else if s == 1 {
                -detune * spread
            } else {
                detune * 1.22
            };
            v.mode(
                ratio * (1.0 + cents),
                strength / strings as f32,
                lifetime * (1.0 - 0.09 * s as f32),
            );
        }
    }
    v.noise(1100.0, 5800.0, 0.012, 0.14 + 0.48 * v.velocity);
    v.noise(85.0, 300.0, 0.042, 0.35);
}

fn electric(v: &mut Voice, program: u32) {
    let touch = v.velocity;
    match program {
        4 => {
            // Tine, tone bar and the velocity-dependent pickup bark.
            v.envelope(0.002, 0.048, 12.0, 0.29);
            v.mode(1.0, 0.8, 1.65);
            v.mode(1.001, 0.28, 1.16);
            v.mode(2.0, 0.18 + 0.4 * touch, 0.31);
            v.mode(3.0, touch * 0.42, 0.14);
            v.mode(4.0, 0.19 * touch, 0.085);
            v.mode(6.96, 0.15 + 0.28 * touch, 0.32);
            v.modulate(4.6, 0.0, 0.13);
        }
        5 => {
            v.envelope(0.001, 0.05, 8.0, 0.24);
            v.harmonics(
                &[1.0, 0.15, 0.47 * touch, 0.09, 0.24 * touch, 0.1, 0.1],
                0.65,
            );
            v.mode(2.76, 0.22, 0.08);
            v.modulate(6.4, 0.0, 0.22);
        }
        6 => {
            v.envelope(0.0006, 0.019, 6.0, 0.21);
            for h in 1..=15 {
                let n = h as f32;
                v.mode(n, (n * 0.78).sin() / n.powf(0.71), 0.81 / n.sqrt());
                if h <= 5 {
                    v.mode(2.002 * n, 0.21 / n, 0.28);
                }
            }
        }
        _ => {
            v.envelope(0.0006, 0.015, 3.0, 0.24);
            v.harmonics(
                &[0.73, 0.54, 0.3, 0.02, -0.21, -0.17, -0.12, 0.0, 0.11, 0.1],
                0.32,
            );
            v.bend(0.018, 0.02);
        }
    }
    v.noise(900.0, 6300.0, 0.009, 0.29);
}

fn mallet(v: &mut Voice, program: u32) {
    // Tuned wooden bars use a different second bending mode from metal bars.
    let (ratios, levels, sustain, strike): (&[f32], &[f32], f32, f32) = match program {
        8 => (
            &[1.0, 2.76, 5.4, 8.93],
            &[1.0, 0.41, 0.21, 0.13],
            1.45,
            0.13,
        ),
        9 => (
            &[1.0, 3.01, 5.94, 8.22],
            &[0.89, 0.43, 0.17, 0.08],
            0.74,
            0.1,
        ),
        10 => (
            &[1.0, 2.02, 3.94, 5.01, 7.08],
            &[1.0, 0.12, 0.32, 0.09, 0.05],
            1.1,
            0.12,
        ),
        11 => (&[1.0, 4.0, 9.8], &[1.0, 0.21, 0.09], 1.35, 0.08),
        12 => (&[1.0, 4.0, 10.1], &[1.0, 0.21, 0.07], 0.32, 0.3),
        13 => (&[1.0, 3.0, 6.25, 10.1], &[1.0, 0.54, 0.26, 0.1], 0.17, 0.54),
        14 => (
            &[0.5, 1.0, 1.19, 1.5, 2.03, 2.73, 3.55],
            &[0.24, 1.0, 0.21, 0.34, 0.36, 0.21, 0.09],
            2.1,
            0.2,
        ),
        _ => (
            &[1.0, 2.0, 2.42, 3.0, 4.13, 5.0],
            &[1.0, 0.33, 0.23, 0.18, 0.19, 0.07],
            0.43,
            0.23,
        ),
    };
    v.envelope(
        0.0008,
        if program == 11 { 0.11 } else { 0.29 },
        sustain * 9.0,
        0.23,
    );
    v.spectrum(ratios, levels, sustain);
    if program == 11 {
        v.modulate(5.1, 0.0, 0.27);
    }
    v.noise(1000.0, 7200.0, 0.011, strike);
}

fn organ(v: &mut Voice, program: u32) {
    let drawbars: [f32; 9] = match program {
        16 => [0.64, 0.32, 0.9, 0.37, 0.09, 0.21, 0.09, 0.0, 0.08],
        17 => [0.45, 0.32, 1.0, 0.2, 0.07, 0.0, 0.0, 0.0, 0.0],
        18 => [0.88, 0.6, 1.0, 0.54, 0.38, 0.24, 0.19, 0.14, 0.13],
        19 => [0.33, 0.0, 0.93, 0.43, 0.21, 0.17, 0.08, 0.05, 0.03],
        _ => [0.0, 0.0, 1.0, 0.47, 0.3, 0.27, 0.12, 0.15, 0.09],
    };
    let pipe = program >= 19;
    v.envelope(
        if pipe { 0.036 } else { 0.004 },
        if pipe { 0.1 } else { 0.016 },
        120.0,
        // The driven one comes out of its speaker louder
        if program == 18 { 0.13 } else { 0.19 },
    );
    for (ratio, gain) in [0.5, 1.5, 1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 8.0]
        .into_iter()
        .zip(drawbars)
    {
        v.mode(ratio, gain, 1000.0);
        if pipe && ratio <= 2.0 {
            v.mode(ratio * 1.003, gain * 0.35, 1000.0);
        }
    }
    if !pipe {
        v.mode(3.0, if program == 17 { 0.88 } else { 0.23 }, 0.13);
        // The contacts of the key. The rotating speaker is of the whole organ: `rotor.ts`
        v.noise(1650.0, 8500.0, 0.007, 0.63);
    } else {
        v.noise(480.0, 5100.0, 0.18, 0.19);
    }
}

fn reeds(v: &mut Voice, program: u32) {
    let levels: &[f32] = match program {
        21 => &[0.82, 0.52, 0.31, 0.21, 0.13, 0.1, 0.05],
        22 => &[0.85, 0.3, 0.61, 0.25, 0.23, 0.1, 0.13],
        _ => &[0.91, 0.61, 0.22, 0.3, 0.17, 0.09, 0.08],
    };
    v.envelope(0.024, 0.041, 120.0, 0.17);
    v.harmonics(levels, 1000.0);
    if program != 22 {
        for (i, &gain) in levels[..5].iter().enumerate() {
            v.mode(
                (i + 1) as f32 * if program == 21 { 1.004 } else { 1.009 },
                gain * 0.75,
                1000.0,
            );
        }
    } else {
        v.bend(-0.02, 0.06);
        v.modulate(5.4, 0.006, 0.11);
    }
    v.noise(900.0, 5800.0, 1000.0, 0.12);
}
