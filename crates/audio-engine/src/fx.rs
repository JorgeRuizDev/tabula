//! Additional stages for the six-slot insert. All delay storage is prepared up front.
use crate::rack::Pole;
use std::f32::consts::TAU;

pub const NEUTRAL: [f32; 7] = [0.0, 0.0, 0.5, 0.5, 0.5, 0.0, 0.0];

/// One triode gain stage: grid conduction clips the top softly, cutoff the
/// bottom harder, and the coupling capacitor that follows removes the shift.
struct Stage {
    coupling: Pole,
    smooth: Pole,
    tight: Pole,
}

impl Stage {
    fn new(oversampled: f32, smooth: f32, tight: f32) -> Self {
        Self {
            coupling: Pole::new(oversampled, 22.0),
            smooth: Pole::new(oversampled, smooth),
            tight: Pole::new(oversampled, tight),
        }
    }

    fn clear(&mut self) {
        for pole in [&mut self.coupling, &mut self.smooth, &mut self.tight] {
            pole.value = 0.0;
        }
    }

    fn process(&mut self, x: f32, gain: f32) -> f32 {
        // Cut the lows that would turn into mud and the highs that would turn into fizz.
        let x = x - self.tight.low(x);
        let x = self.smooth.low(x) * gain;
        let y = if x > 0.0 {
            x / (1.0 + x * x).sqrt()
        } else {
            // A harder knee and a lower ceiling: the even harmonics of a real stage.
            let x = x * 1.4;
            let square = x * x;
            x / (1.0 + square * square).sqrt().sqrt() * 0.75
        };
        y - self.coupling.low(y)
    }
}

#[derive(Clone, Copy, Default)]
struct Section {
    b: [f32; 3],
    a: [f32; 2],
    z: [f32; 2],
}

impl Section {
    /// A bell of `gain` dB, or everything over `hz` when `shelf` is set.
    fn new(rate: f32, hz: f32, q: f32, gain: f32, shelf: bool) -> Self {
        let (sin, cos) = (TAU * hz.min(rate * 0.45) / rate).sin_cos();
        let alpha = sin / (2.0 * q);
        let a = 10.0_f32.powf(gain / 40.0);
        let (b, a0, rest) = if shelf {
            let (up, down, edge) = (a + 1.0, a - 1.0, 2.0 * a.sqrt() * alpha);
            (
                [
                    a * (up + down * cos + edge),
                    -2.0 * a * (down + up * cos),
                    a * (up + down * cos - edge),
                ],
                up - down * cos + edge,
                [2.0 * (down - up * cos), up - down * cos - edge],
            )
        } else {
            (
                [1.0 + alpha * a, -2.0 * cos, 1.0 - alpha * a],
                1.0 + alpha / a,
                [-2.0 * cos, 1.0 - alpha / a],
            )
        };
        Self {
            b: b.map(|x| x / a0),
            a: rest.map(|x| x / a0),
            z: [0.0; 2],
        }
    }

    fn run(&mut self, x: f32) -> f32 {
        let y = self.b[0] * x + self.z[0];
        self.z[0] = self.b[1] * x - self.a[0] * y + self.z[1];
        self.z[1] = self.b[2] * x - self.a[1] * y;
        if self.z[0].abs() + self.z[1].abs() < 1e-18 {
            self.z = [0.0; 2];
        }
        y
    }
}

/// The tone stack of a guitar amplifier with its knobs at noon, and the presence
/// of the power stage. They are never flat: the mids sink and the highs rise.
/// Without it even a real guitar sounds as if it were under a blanket.
pub struct Voicing {
    rate: f32,
    amp: u32,
    sections: [Section; 2],
}

impl Voicing {
    pub fn new(rate: f32) -> Self {
        Self {
            rate,
            amp: 0,
            sections: [Section::default(); 2],
        }
    }

    pub fn select(&mut self, amp: u32) {
        if self.amp == amp {
            return;
        }
        self.amp = amp;
        let states = self.sections.map(|s| s.z);
        let Some((mid, high)) = Self::curve(amp) else {
            return;
        };
        self.sections = [
            Section::new(self.rate, mid.0, 0.6, mid.1, false),
            Section::new(self.rate, high.0, 0.7, high.1, true),
        ];
        for (section, z) in self.sections.iter_mut().zip(states) {
            section.z = z;
        }
    }

    /// Center and depth of the mids, and corner and height of the highs.
    fn curve(amp: u32) -> Option<((f32, f32), (f32, f32))> {
        match amp {
            2 => Some(((480.0, -7.0), (1700.0, 6.5))),
            3 => Some(((560.0, -4.0), (1900.0, 5.0))),
            4 => Some(((600.0, -4.5), (2000.0, 5.0))),
            5 => Some(((440.0, -7.0), (2600.0, 2.0))),
            _ => None,
        }
    }

    pub fn process(&mut self, x: f32) -> f32 {
        if Self::curve(self.amp).is_none() {
            return x;
        }
        let [mid, high] = &mut self.sections;
        high.run(mid.run(x))
    }

    pub fn clear(&mut self) {
        for section in &mut self.sections {
            section.z = [0.0; 2];
        }
    }
}

pub struct Amp {
    previous: f32,
    stages: [Stage; 3],
    bright: Pole,
    sag: Pole,
    down: [Pole; 4],
}

impl Amp {
    pub fn new(rate: f32) -> Self {
        let oversampled = 4.0 * rate;
        let top = (rate * 0.45).min(16000.0);
        Self {
            previous: 0.0,
            // The later stages hear less low end and less top, as in a cascaded high-gain preamp.
            stages: [
                Stage::new(oversampled, top.min(12000.0), 30.0),
                Stage::new(oversampled, top.min(7200.0), 140.0),
                Stage::new(oversampled, top.min(5600.0), 210.0),
            ],
            bright: Pole::new(oversampled, 900.0),
            sag: Pole::new(oversampled, 8.0),
            down: std::array::from_fn(|_| Pole::new(oversampled, rate * 0.38)),
        }
    }

    pub fn clear(&mut self) {
        self.previous = 0.0;
        for stage in &mut self.stages {
            stage.clear();
        }
        self.bright.value = 0.0;
        self.sag.value = 0.0;
        for pole in &mut self.down {
            pole.value = 0.0;
        }
    }

    pub fn process(&mut self, input: f32, gain: f32) -> f32 {
        // Interpolate the input, run the nonlinear stages at 4x, then
        // remove upper harmonics before returning to the host sample rate.
        // Clean amps use one stage, crunch two and high gain three, sharing the gain.
        let stages = if gain > 14.0 {
            3
        } else if gain > 3.0 {
            2
        } else {
            1
        };
        let each = gain.max(1e-3).powf(1.0 / stages as f32);
        let bright = (gain / 30.0).clamp(0.0, 1.0) * 0.9;
        let mut y = 0.0;
        for i in 1..=4 {
            let x = self.previous + (input - self.previous) * (i as f32 * 0.25);
            // A bright cap lets the pick attack through the first stage.
            let mut s = x + bright * (x - self.bright.low(x));
            for stage in &mut self.stages[..stages] {
                s = stage.process(s, each * if stages > 1 { 1.6 } else { 1.0 });
            }
            let supply = 1.0 - 0.29 * self.sag.low(s.abs()).min(1.0);
            let power = s * 1.18 / supply;
            y = power * supply / (1.0 + 0.32 * power * power).sqrt();
            for pole in &mut self.down {
                y = pole.low(y);
            }
        }
        self.previous = input;
        y / (1.0 + 0.17 * (gain - 1.0))
    }
}

struct Line {
    samples: Vec<f32>,
    head: usize,
    low: Pole,
}

impl Line {
    fn new(rate: f32, seconds: f32) -> Self {
        Self {
            samples: vec![0.0; (rate * seconds).round() as usize],
            head: 0,
            low: Pole::new(rate, 4800.0),
        }
    }

    fn clear(&mut self) {
        self.samples.fill(0.0);
        self.head = 0;
        self.low.value = 0.0;
    }

    fn write(&mut self, value: f32) {
        self.samples[self.head] = value;
        self.head = (self.head + 1) % self.samples.len();
    }
}

pub struct Effects {
    rate: f32,
    target: [f32; 7],
    current: [f32; 7],
    gate: Pole,
    gate_gain: Pole,
    pedal_hp: Pole,
    pedal_lp: Pole,
    bass: Pole,
    mid: Pole,
    flange: Line,
    phase: f32,
    room: [Line; 4],
}

impl Effects {
    pub fn new(rate: f32) -> Self {
        Self {
            rate,
            target: NEUTRAL,
            current: NEUTRAL,
            gate: Pole::new(rate, 6.0),
            gate_gain: Pole::new(rate, 350.0),
            pedal_hp: Pole::new(rate, 380.0),
            pedal_lp: Pole::new(rate, 4300.0),
            bass: Pole::new(rate, 220.0),
            mid: Pole::new(rate, 1550.0),
            flange: Line::new(rate, 0.008),
            phase: 0.0,
            room: [0.0297, 0.0371, 0.0411, 0.0437].map(|s| Line::new(rate, s)),
        }
    }

    pub fn set(&mut self, controls: [f32; 7], bypass: u32, fresh: bool) {
        self.target = controls;
        for (i, index) in [0, 1, 5, 6].into_iter().enumerate() {
            if bypass & (1 << (i + 6)) != 0 {
                self.target[index] = 0.0;
            }
        }
        if fresh {
            self.current = self.target;
        }
    }

    pub fn clear(&mut self) {
        self.current = self.target;
        for pole in [
            &mut self.gate,
            &mut self.gate_gain,
            &mut self.pedal_hp,
            &mut self.pedal_lp,
            &mut self.bass,
            &mut self.mid,
        ] {
            pole.value = 0.0;
        }
        self.flange.clear();
        self.phase = 0.0;
        for line in &mut self.room {
            line.clear();
        }
    }

    pub fn smooth(&mut self, step: f32) {
        for (value, target) in self.current.iter_mut().zip(self.target) {
            *value += (target - *value).clamp(-step, step);
        }
    }

    pub fn gate(&mut self, x: f32) -> f32 {
        let gate = self.current[0];
        let envelope = self.gate.low(x.abs()).max(x.abs());
        self.gate.value = envelope;
        let threshold = 0.04 * gate * gate;
        let open = ((envelope - threshold * 0.5) / (threshold + 1e-6)).clamp(0.0, 1.0);
        x * (1.0 - (1.0 - self.gate_gain.low(open)) * (gate * 20.0).min(1.0))
    }

    pub fn pedal(&mut self, x: f32) -> f32 {
        let pedal = self.current[1];
        let input = x - 0.82 * self.pedal_hp.low(x);
        let boost = input * (1.0 + pedal * 14.0);
        let clipped = boost / (1.0 + boost * boost).sqrt();
        let driven = self.pedal_lp.low(clipped) / (1.0 + pedal * 2.8);
        x + (driven - x) * pedal
    }

    pub fn equalize(&mut self, x: f32) -> f32 {
        let low = self.bass.low(x);
        let upper = self.mid.low(x);
        x + (self.current[2] - 0.5) * 1.6 * low
            + (self.current[3] - 0.5) * 1.6 * (upper - low)
            + (self.current[4] - 0.5) * 1.6 * (x - upper)
    }

    pub fn flange(&mut self, x: f32) -> f32 {
        let wet = self.current[5];
        let len = self.flange.samples.len();
        let d = self.rate * (0.0035 + 0.0029 * self.phase.sin());
        let j = (self.flange.head + len - d as usize) % len;
        let next = (j + len - 1) % len;
        let a = self.flange.samples[j];
        let tap = a + d.fract() * (self.flange.samples[next] - a);
        self.flange.write(x + tap * 0.54 * wet);
        self.phase += TAU * 0.23 / self.rate;
        if self.phase >= TAU {
            self.phase -= TAU;
        }
        x + (tap - x) * 0.48 * wet
    }

    pub fn reverb(&mut self, x: f32) -> f32 {
        let wet = self.current[6];
        let taps = self
            .room
            .each_mut()
            .map(|line| line.low.low(line.samples[line.head]));
        // Householder scattering keeps the feedback matrix energy preserving.
        let sum = taps.iter().sum::<f32>();
        for (i, line) in self.room.iter_mut().enumerate() {
            let input = if i % 2 == 0 { x } else { -x };
            let feedback = (taps[i] - 0.5 * sum) * 0.84;
            line.write(input * wet + feedback);
        }
        x + (taps[0] + taps[1] - taps[2] - taps[3]) * 0.24 * wet
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn level(amp: u32, hz: f32) -> f32 {
        let mut voicing = Voicing::new(48000.0);
        voicing.select(amp);
        let mut sum = 0.0;
        for i in 0..9600 {
            let y = voicing.process((TAU * hz * i as f32 / 48000.0).sin());
            if i >= 4800 {
                sum += y * y;
            }
        }
        10.0 * (sum / 2400.0).log10()
    }

    #[test]
    fn guitar_amplifiers_sink_the_mids_and_raise_the_highs() {
        for amp in 2..=4 {
            assert!(level(amp, 3500.0) - level(amp, 520.0) > 7.0);
            assert!(level(amp, 80.0).abs() < 1.5);
        }
        for amp in [1, 6] {
            assert!(level(amp, 520.0).abs() < 0.01);
        }
    }
}
