//! A mono insert per track. Only prepare allocates, controls are smoothed at audio rate.
use crate::convolver::Cabinet;
use crate::fx::{Amp, Effects, Voicing, NEUTRAL};
use std::f32::consts::TAU;

const ORDER: [usize; 10] = [6, 0, 7, 1, 2, 3, 8, 4, 5, 9];

fn decode_order<const N: usize>(packed: u64) -> Option<[usize; N]> {
    let mut order = [0; N];
    let mut seen = 0;
    for (i, effect) in order.iter_mut().enumerate() {
        *effect = ((packed >> (4 * i)) & 15) as usize;
        if *effect >= N || seen & (1 << *effect) != 0 {
            return None;
        }
        seen |= 1 << *effect;
    }
    Some(order)
}

fn expand_order(packed: u32) -> [usize; 10] {
    let Some(legacy) = decode_order::<6>(packed.into()) else {
        return ORDER;
    };
    let mut order = ORDER;
    let mut index = 0;
    for id in legacy {
        if let Some(extra) = match id {
            0 => Some(6),
            1 => Some(7),
            4 => Some(8),
            _ => None,
        } {
            order[index] = extra;
            index += 1;
        }
        order[index] = id;
        index += 1;
    }
    order
}

#[derive(Default)]
pub(crate) struct Pole {
    pub(crate) value: f32,
    k: f32,
}

impl Pole {
    pub(crate) fn new(rate: f32, hz: f32) -> Self {
        Self {
            value: 0.0,
            k: 1.0 - (-TAU * hz / rate).exp(),
        }
    }
    pub(crate) fn low(&mut self, x: f32) -> f32 {
        self.value += self.k * (x - self.value);
        if self.value.abs() < 1e-18 {
            self.value = 0.0;
        }
        self.value
    }
}

struct Resonator {
    a: f32,
    b: f32,
    gain: f32,
    y1: f32,
    y2: f32,
}
impl Resonator {
    fn new(rate: f32, hz: f32, q: f32) -> Self {
        let w = TAU * hz.min(rate * 0.45) / rate;
        let alpha = w.sin() / (2.0 * q);
        Self {
            a: 2.0 * w.cos() / (1.0 + alpha),
            b: (alpha - 1.0) / (1.0 + alpha),
            gain: alpha / (1.0 + alpha),
            y1: 0.0,
            y2: 0.0,
        }
    }
    fn band(&mut self, x: f32) -> f32 {
        // Resonant bandpass, evaluated as the difference of adjacent states.
        let y = self.gain * x + self.a * self.y1 + self.b * self.y2;
        let out = y - self.y2;
        self.y2 = self.y1;
        self.y1 = if y.abs() < 1e-18 { 0.0 } else { y };
        out
    }
}

struct Body {
    modes: [Resonator; 6],
    gains: [f32; 6],
}

impl Body {
    fn new(rate: f32, frequencies: [f32; 6], gains: [f32; 6]) -> Self {
        let q = [5.0, 7.5, 9.0, 11.0, 8.0, 5.0];
        Self {
            modes: std::array::from_fn(|i| Resonator::new(rate, frequencies[i], q[i])),
            gains,
        }
    }

    fn clear(&mut self) {
        for mode in &mut self.modes {
            mode.y1 = 0.0;
            mode.y2 = 0.0;
        }
    }

    fn process(&mut self, x: f32) -> f32 {
        let mut y = 0.0;
        for (mode, gain) in self.modes.iter_mut().zip(self.gains) {
            y += gain * mode.band(x);
        }
        y
    }
}

pub struct Rack {
    rate: f32,
    target: [f32; 7],
    current: [f32; 7],
    amp: u32,
    cabinet: u32,
    ir: Cabinet,
    resonance: f32,
    current_resonance: f32,
    order: [usize; 10],
    requested_order: [usize; 10],
    bypass: u32,
    wet: [f32; 6],
    fade: f32,
    started: bool,
    smooth: f32,
    hp: Pole,
    color: Pole,
    cab1: Pole,
    cab2: Pole,
    air: Resonator,
    bite: Resonator,
    amplifier: Amp,
    voicing: Voicing,
    effects: Effects,
    controls: [f32; 7],
    bodies: [Body; 3],
    body: usize,
    weights: [f32; 3],
    env: f32,
    phase: f32,
    chorus: Vec<f32>,
    chorus_head: usize,
    ring: Vec<f32>,
    head: usize,
}

impl Rack {
    pub fn new(rate: f32) -> Self {
        let dry = [1.0, 0.5, 0.0, 0.0, 0.0, 0.0, 0.0];
        Self {
            rate,
            target: dry,
            current: dry,
            amp: 1,
            cabinet: 0,
            ir: Cabinet::new(rate),
            resonance: 0.3,
            current_resonance: 0.3,
            order: ORDER,
            requested_order: ORDER,
            bypass: 0,
            wet: [0.0, 0.0, 0.0, 1.0, 1.0, 1.0],
            fade: 1.0,
            started: false,
            smooth: 1.0 - (-180.0 / rate).exp(),
            hp: Pole::new(rate, 75.0),
            color: Pole::new(rate, 1150.0),
            cab1: Pole::new(rate, 4200.0),
            cab2: Pole::new(rate, 5200.0),
            air: Resonator::new(rate, 103.0, 5.0),
            bite: Resonator::new(rate, 2150.0, 1.3),
            amplifier: Amp::new(rate),
            voicing: Voicing::new(rate),
            effects: Effects::new(rate),
            controls: NEUTRAL,
            bodies: [
                // Air, soundboard, back and higher plate modes for steel, nylon and bass.
                Body::new(
                    rate,
                    [103.0, 211.0, 263.0, 395.0, 612.0, 1280.0],
                    [0.84, 0.61, 0.42, 0.25, 0.22, 0.15],
                ),
                Body::new(
                    rate,
                    [94.0, 192.0, 246.0, 343.0, 536.0, 913.0],
                    [0.74, 0.80, 0.48, 0.32, 0.19, 0.11],
                ),
                Body::new(
                    rate,
                    [58.0, 114.0, 167.0, 224.0, 352.0, 587.0],
                    [0.92, 0.78, 0.42, 0.32, 0.17, 0.10],
                ),
            ],
            body: 0,
            weights: [1.0, 0.0, 0.0],
            env: 0.0,
            phase: 0.0,
            chorus: vec![0.0; (rate * 0.019).ceil() as usize + 1],
            chorus_head: 0,
            ring: vec![0.0; (rate * 0.285).ceil() as usize],
            head: 0,
        }
    }

    pub fn clear(&mut self) {
        self.ring.fill(0.0);
        self.chorus.fill(0.0);
        self.chorus_head = 0;
        self.ir.clear();
        self.started = false;
        self.current_resonance = self.resonance;
        self.order = self.requested_order;
        self.fade = 1.0;
        self.wet = self.enabled();
        self.phase = 0.0;
        self.head = 0;
        self.env = 0.0;
        self.amplifier.clear();
        self.voicing.clear();
        self.effects.clear();
        for body in &mut self.bodies {
            body.clear();
        }
        self.weights = std::array::from_fn(|i| if i == self.body { 1.0 } else { 0.0 });
        for p in [
            &mut self.hp,
            &mut self.color,
            &mut self.cab1,
            &mut self.cab2,
        ] {
            p.value = 0.0;
        }
        for r in [&mut self.air, &mut self.bite] {
            r.y1 = 0.0;
            r.y2 = 0.0;
        }
        self.current = self.target;
    }

    /// Presets: DI, clean combo, crunch, high gain, bass, acoustic body.
    pub fn set(&mut self, amp: u32, drive: f32, tone: f32, chorus: f32, delay: f32) {
        if ![drive, tone, chorus, delay].iter().all(|n| n.is_finite()) {
            return;
        }
        let gain = match amp {
            2 => 1.35,
            3 => 8.0,
            4 => 34.0,
            5 => 2.1,
            _ => 1.0,
        };
        let gain = gain * (drive.clamp(0.0, 1.0) * 4.0 - 2.0).exp2();
        self.amp = amp;
        self.voicing.select(amp);
        self.target = [
            gain,
            tone.clamp(0.0, 1.0),
            chorus.clamp(0.0, 1.0),
            delay.clamp(0.0, 1.0),
            if matches!(amp, 2..=4) { 1.0 } else { 0.0 },
            0.0,
            0.0,
        ];
        self.select_cabinet();
    }

    pub fn set_board(&mut self, order: u32, bypass: u32, cabinet: u32, resonance: f32) {
        self.requested_order = expand_order(order);
        self.bypass = bypass;
        self.effects.set(self.controls, bypass, !self.started);
        self.cabinet = if cabinet <= 4 { cabinet } else { 0 };
        if resonance.is_finite() {
            self.resonance = resonance.clamp(0.0, 1.0);
        }
        self.select_cabinet();
    }

    pub fn set_order(&mut self, lo: u32, hi: u32) {
        let packed = (u64::from(hi) << 32) | u64::from(lo);
        self.requested_order = decode_order(packed).unwrap_or(ORDER);
        if !self.started {
            self.order = self.requested_order;
        }
    }

    pub fn set_fx(&mut self, controls: [f32; 7]) {
        if controls.iter().all(|v| v.is_finite()) {
            self.controls = controls.map(|v| v.clamp(0.0, 1.0));
            self.effects.set(self.controls, self.bypass, !self.started);
            if !self.started {
                self.wet = self.enabled();
            }
        }
    }

    pub fn set_instrument(&mut self, program: u8) {
        self.body = match program {
            24 => 1,
            32 => 2,
            _ => 0,
        };
        if !self.started {
            self.weights = std::array::from_fn(|i| if i == self.body { 1.0 } else { 0.0 });
        }
    }

    pub fn load_ir(&mut self, samples: &[f32], rate: f32) -> bool {
        self.ir.load(samples, rate)
    }

    pub fn resonance(&mut self, levels: &mut [f32]) {
        if !self.started {
            self.current_resonance = self.resonance;
        }
        for level in levels {
            self.current_resonance += self.smooth * (self.resonance - self.current_resonance);
            *level = self.current_resonance;
        }
    }

    fn select_cabinet(&mut self) {
        let choice = match (self.cabinet, self.amp) {
            (0, 2) => 3,
            (0, 3 | 4) => 2,
            (0, 6) => 1,
            (cabinet, _) => cabinet,
        };
        self.ir.set(if self.bypass & (1 << 3) == 0 {
            choice
        } else {
            0
        });
        self.target[5] = if choice == 1 && self.amp != 6 {
            1.0
        } else {
            0.0
        };
        self.target[6] = if choice == 1 && self.amp == 6 {
            1.0
        } else {
            0.0
        };
        if !self.started {
            self.current = self.target;
            self.wet = self.enabled();
            self.order = self.requested_order;
        }
    }

    fn enabled(&self) -> [f32; 6] {
        std::array::from_fn(|id| {
            let active = self.bypass & (1 << id) == 0;
            let preset = match id {
                0 | 1 => !matches!(self.amp, 1 | 6),
                2 => self.amp != 1 || self.controls[2..5] != NEUTRAL[2..5],
                _ => true,
            };
            if active && preset {
                1.0
            } else {
                0.0
            }
        })
    }

    fn effect(&mut self, id: usize, x: f32) -> f32 {
        let [drive, tone, chorus, delay, electric, speaker, body] = self.current;
        match id {
            0 => {
                self.env = x.abs().max(self.env * (1.0 - 9.0 / self.rate));
                x / (1.0 + 0.8 * (self.env - 0.18).max(0.0))
            }
            1 => {
                let input = x - self.hp.low(x) * (0.14 + 0.78 * electric);
                let driven = self.amplifier.process(input, drive);
                self.voicing.process(driven)
            }
            2 => {
                let tone = if self.amp == 1 { 0.5 } else { tone };
                let colored = x + (x - self.color.low(x)) * (tone * 1.7 - 0.85);
                self.effects.equalize(colored)
            }
            3 => {
                let air = self.air.band(x);
                let mut acoustic = 0.0;
                if body > 0.0 {
                    for (i, weight) in self.weights.iter_mut().enumerate() {
                        let target = if i == self.body { 1.0 } else { 0.0 };
                        *weight += (target - *weight).clamp(-self.smooth, self.smooth);
                        if *weight > 0.0 {
                            acoustic += *weight * self.bodies[i].process(x);
                        }
                    }
                }
                let legacy = self
                    .cab2
                    .low(self.cab1.low(x + 0.32 * self.bite.band(x) + 0.26 * air));
                let ir = self.ir.process(x);
                ir + (legacy - x) * speaker + acoustic * body
            }
            4 => {
                let len = self.chorus.len();
                let d = self.rate * (0.016 + 0.0025 * self.phase.sin());
                let j = (self.chorus_head + len - d as usize) % len;
                let k = if j == 0 { len - 1 } else { j - 1 };
                let tap = self.chorus[j] + d.fract() * (self.chorus[k] - self.chorus[j]);
                self.chorus[self.chorus_head] = x;
                self.chorus_head = (self.chorus_head + 1) % len;
                self.phase += TAU * 0.81 / self.rate;
                if self.phase >= TAU {
                    self.phase -= TAU;
                }
                x + (tap - x) * chorus * 0.42
            }
            5 => {
                let echo = self.ring[self.head];
                self.ring[self.head] = x + echo * delay * self.wet[id] * 0.43;
                self.head = (self.head + 1) % self.ring.len();
                x + echo * delay * 0.52
            }
            _ => x,
        }
    }

    pub fn process(&mut self, samples: &mut [f32]) {
        let enabled = self.enabled();
        let step = 1.0 / (self.rate * 0.004);
        self.started = true;
        for sample in samples {
            self.effects.smooth(step);
            for (p, t) in self.current.iter_mut().zip(self.target) {
                *p += self.smooth * (t - *p);
            }
            // Fade through dry before rewiring. The effects keep their own
            // histories, including delay repeats and cabinet tails.
            if self.order != self.requested_order {
                self.fade = (self.fade - step).max(0.0);
                if self.fade == 0.0 {
                    self.order = self.requested_order;
                }
            } else {
                self.fade = (self.fade + step).min(1.0);
            }
            let x = *sample;
            let mut y = x;
            for id in self.order {
                if id >= 6 {
                    y = match id {
                        6 => self.effects.gate(y),
                        7 => self.effects.pedal(y),
                        8 => self.effects.flange(y),
                        9 => self.effects.reverb(y),
                        _ => y,
                    };
                    continue;
                }
                self.wet[id] += (enabled[id] - self.wet[id]).clamp(-step, step);
                let processed = self.effect(id, y);
                y += (processed - y) * self.wet[id];
            }
            *sample = x + (y - x) * self.fade;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ten_effects_decode_across_words_and_rewire_while_playing() {
        let mut rack = Rack::new(48000.0);
        rack.set(3, 0.6, 0.5, 0.0, 0.0);
        rack.set_fx([0.0, 1.0, 0.5, 0.5, 0.5, 0.5, 0.5]);
        rack.set_board(0x543210, 0, 0, 0.3);
        assert_eq!(rack.order, ORDER);
        let mut input = [0.0; 4096];
        input[0] = 0.5;
        let mut normal = input;
        rack.process(&mut normal);
        rack.set_order(0x23456789, 0x01);
        rack.process(&mut [0.0; 512]);
        assert_eq!(rack.order, [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]);
        rack.clear();
        rack.process(&mut input);
        assert_ne!(input, normal);
        rack.set_order(0x23456789, 0x11);
        rack.clear();
        assert_eq!(rack.order, ORDER);
    }

    #[test]
    fn bodies_and_extended_effects_are_independent() {
        let mut rack = Rack::new(48000.0);
        rack.set(6, 0.5, 0.5, 0.0, 0.0);
        let mut responses = Vec::new();
        for program in [24, 25, 32] {
            rack.set_instrument(program);
            rack.clear();
            let mut impulse = [0.0; 4096];
            impulse[0] = 0.4;
            rack.process(&mut impulse);
            assert!(!responses.contains(&impulse));
            responses.push(impulse);
        }
        rack.set(1, 0.5, 0.5, 0.0, 0.0);
        for (index, bypass) in [(0, 6), (1, 7), (2, 2), (3, 2), (4, 2), (5, 8), (6, 9)] {
            let mut controls = NEUTRAL;
            controls[index] = 1.0;
            rack.set_fx(controls);
            rack.set_board(0x543210, 0, 0, 0.0);
            rack.clear();
            let mut input = [0.0; 4096];
            input[0] = 0.01;
            let mut wet = input;
            rack.process(&mut wet);
            assert_ne!(wet, input);
            assert!(wet.iter().all(|x| x.is_finite()));
            rack.set_board(0x543210, 1 << bypass, 0, 0.0);
            rack.clear();
            rack.process(&mut input);
            assert_eq!(input[0], 0.01);
            assert!(input[1..].iter().all(|&x| x == 0.0));
        }
    }

    #[test]
    fn extreme_gain_and_all_effects_remain_finite_at_sample_rate_limits() {
        for rate in [8000.0, 48000.0, 192000.0] {
            let mut rack = Rack::new(rate);
            rack.set(4, 1.0, 1.0, 1.0, 1.0);
            rack.set_fx([1.0; 7]);
            let mut block = [0.0; 128];
            for i in 0..300 {
                block.fill(0.0);
                block[0] = if i < 10 { 1.0 } else { 0.0 };
                rack.process(&mut block);
                assert!(block.iter().all(|x| x.is_finite() && x.abs() < 8.0));
            }
            rack.clear();
            block.fill(0.0);
            rack.process(&mut block);
            assert_eq!(block, [0.0; 128]);
        }
    }

    #[test]
    fn order_changes_processing_and_bypass_is_dry() {
        let mut rack = Rack::new(48000.0);
        rack.set(3, 0.7, 0.8, 0.0, 0.0);
        let input = [0.35, -0.5, 0.3, 0.1];
        let mut normal = input;
        rack.process(&mut normal);
        rack.clear();
        rack.set_board(0x543012, 0, 0, 0.0);
        let mut reversed = input;
        rack.process(&mut reversed);
        assert_ne!(normal, reversed);
        rack.clear();
        rack.set_board(0x111111, 0, 0, 0.0);
        let mut invalid = input;
        rack.process(&mut invalid);
        assert_eq!(normal, invalid);
        rack.clear();
        rack.set_board(0x543210, 0x3f, 0, 0.0);
        let mut dry = input;
        rack.process(&mut dry);
        assert_eq!(dry, input);
    }

    #[test]
    fn reordering_while_playing_fades_through_dry_and_reaches_the_new_order() {
        let mut rack = Rack::new(48000.0);
        rack.set(3, 0.7, 0.4, 0.0, 0.0);
        rack.set_board(0x543210, 0, 1, 0.0);
        let mut warmup = [0.2; 4096];
        rack.process(&mut warmup);
        rack.set_board(0x543012, 0, 1, 0.0);
        let mut samples = [0.2; 512];
        rack.process(&mut samples);
        assert_eq!(rack.order, [2, 7, 1, 6, 0, 3, 8, 4, 5, 9]);
        assert_eq!(rack.fade, 1.0);
        assert!(samples.iter().all(|x| x.is_finite()));
        assert!((samples[192] - 0.2).abs() < 0.01);
        assert!(samples
            .windows(2)
            .all(|pair| (pair[0] - pair[1]).abs() < 0.01));
    }

    #[test]
    fn auto_cabinets_follow_electric_presets_and_custom_load_survives_reset() {
        let mut rack = Rack::new(48000.0);
        let mut render = |amp, cabinet| {
            rack.clear();
            rack.set(amp, 0.5, 0.5, 0.0, 0.0);
            rack.set_board(0x543210, 0, cabinet, 0.0);
            let mut out = [0.0; 256];
            out[0] = 0.35;
            rack.process(&mut out);
            out
        };
        for (amp, cab) in [(2, 3), (3, 2), (4, 2)] {
            assert_eq!(render(amp, 0), render(amp, cab));
            assert_ne!(render(amp, 0), render(amp, 1));
        }
        assert!(rack.load_ir(&[0.0, 0.0, 1.0], 48000.0));
        rack.set_board(0x543210, 0, 4, 0.0);
        rack.set(1, 0.5, 0.5, 0.0, 0.0);
        rack.clear();
        let mut input = [0.5, 0.0, 0.0, 0.0];
        rack.process(&mut input);
        assert_eq!(input, [0.0, 0.0, 0.5, 0.0]);
    }

    #[test]
    fn bypass_echo_and_reset() {
        let mut rack = Rack::new(48000.0);
        rack.set(1, 0.5, 0.5, 0.0, 0.0);
        let mut dry = [0.1, -0.2, 0.35];
        rack.process(&mut dry);
        assert_eq!(dry, [0.1, -0.2, 0.35]);
        rack.set(4, 1.0, 0.8, 0.5, 1.0);
        rack.clear();
        let mut x = vec![0.0; 16000];
        x[0] = 0.5;
        rack.process(&mut x);
        assert!(x.iter().all(|s| s.is_finite()));
        assert!(x[13680..].iter().any(|s| s.abs() > 0.001));
        rack.clear();
        x.fill(0.0);
        rack.process(&mut x);
        assert!(x.iter().all(|s| *s == 0.0));
    }
}
