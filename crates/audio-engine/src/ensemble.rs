//! Optional polyphonic voices. The caller owns slot lifetime and the mix.
use std::cell::RefCell;
use std::f32::consts::TAU;

mod keys;
mod percussion;
mod voices;

const BLOCK: usize = 128;
const MODES: usize = 32;
const MAX_VOICES: usize = 512;
// Across 32 modes, 3 noise bands and the stolen-note residual the
// accumulated pruning error stays below -90 dBFS per voice.
const COMPONENT_FLOOR: f32 = 0.0000005;
const VOICE_FLOOR: f32 = 0.00001;

fn decay(rate: f32, seconds: f32) -> f32 {
    (-1.0 / (rate * seconds)).exp()
}

// A folded, degree-seven sine approximation works for arbitrary pitch
// changes without recomputing oscillator coefficients or accumulating drift.
fn sine(phase: f32) -> f32 {
    let x = (0.25 - (phase - 0.5).abs()) * TAU;
    let x2 = x * x;
    x * (1.0 + x2 * (-1.0 / 6.0 + x2 * (1.0 / 120.0 - x2 / 5040.0)))
}

#[derive(Clone, Copy, Default)]
struct Partial {
    phase: f32,
    ratio: f32,
    gain: f32,
    decay: f32,
    /// How much of it has not come in yet, and how fast it does
    missing: f32,
    rise: f32,
}

#[derive(Clone, Copy, Default)]
struct Noise {
    low: f32,
    high: f32,
    lo: f32,
    hi: f32,
    gain: f32,
    decay: f32,
}

impl Noise {
    fn sample(&mut self, white: f32) -> f32 {
        self.low += (white - self.low) * self.lo;
        self.high += (white - self.high) * self.hi;
        let y = (self.high - self.low) * self.gain;
        self.gain *= self.decay;
        y
    }
}

#[derive(Clone, Copy, Default)]
struct Voice {
    rate: f32,
    hz: f32,
    key: u32,
    track: u32,
    drum: bool,
    velocity: f32,
    seed: u32,
    age: usize,
    modes: [Partial; MODES],
    count: usize,
    noises: [Noise; 3],
    bands: usize,
    attack: f32,
    level: f32,
    gain: f32,
    release: f32,
    damping: f32,
    duration: usize,
    sweep: f32,
    sweep_decay: f32,
    burst_period: usize,
    bursts: usize,
    lfo: f32,
    lfo_step: f32,
    vibrato: f32,
    tremolo: f32,
    /// A player lets the note sound before shaking it: samples until then, and how much it shakes by now
    calm: f32,
    shaking: f32,
    /// Breath and lips are never still
    unsteady: f32,
    wander: f32,
    /// One breath can play several notes
    blown: bool,
    /// Samples since its end
    ended: Option<usize>,
    residual: f32,
    last: f32,
}

impl Voice {
    fn random(&mut self) -> f32 {
        self.seed ^= self.seed << 13;
        self.seed ^= self.seed >> 17;
        self.seed ^= self.seed << 5;
        self.seed as i32 as f32 / 2147483648.0
    }

    fn envelope(&mut self, attack: f32, release: f32, duration: f32, gain: f32) {
        self.attack = decay(self.rate, attack);
        self.release = decay(self.rate, release);
        self.duration = if duration >= 120.0 {
            usize::MAX
        } else {
            (duration * self.rate) as usize
        };
        self.gain = gain * self.velocity.powf(1.35);
    }

    fn modulate(&mut self, hz: f32, pitch: f32, volume: f32) {
        self.lfo_step = hz / self.rate;
        self.vibrato = pitch;
        self.tremolo = volume;
    }

    fn bend(&mut self, amount: f32, seconds: f32) {
        self.sweep = amount;
        self.sweep_decay = decay(self.rate, seconds);
    }

    fn burst(&mut self, period: f32, count: usize) {
        self.burst_period = (period * self.rate) as usize;
        self.bursts = count;
    }

    fn mode(&mut self, ratio: f32, gain: f32, seconds: f32) {
        if self.count == MODES || ratio * self.hz >= self.rate * 0.47 || gain.abs() < 0.0001 {
            return;
        }
        self.modes[self.count] = Partial {
            ratio,
            gain,
            decay: decay(self.rate, seconds),
            phase: 0.25,
            ..Partial::default()
        };
        self.count += 1;
    }

    fn spectrum(&mut self, ratios: &[f32], levels: &[f32], seconds: f32) {
        for (&ratio, &gain) in ratios.iter().zip(levels) {
            self.mode(ratio, gain, seconds / (1.0 + 0.12 * ratio));
        }
    }

    fn harmonics(&mut self, levels: &[f32], seconds: f32) {
        for (i, &gain) in levels.iter().enumerate() {
            self.mode((i + 1) as f32, gain, seconds);
        }
    }

    fn noise(&mut self, low: f32, high: f32, seconds: f32, gain: f32) {
        let pole = |hz: f32| 1.0 - (-TAU * hz / self.rate).exp();
        self.noises[self.bands] = Noise {
            lo: pole(low),
            hi: pole(high),
            decay: decay(self.rate, seconds),
            gain,
            ..Noise::default()
        };
        self.bands += 1;
    }

    /// The high harmonics of a blown note come in after the low ones.
    fn bloom(&mut self, seconds: f32) {
        for mode in &mut self.modes[..self.count] {
            mode.missing = 1.0;
            mode.rise = decay(self.rate, seconds * (0.3 + 0.32 * mode.ratio));
        }
    }

    /// Goes on from another note of the same breath instead of starting again.
    fn slur(&mut self, old: &Voice) {
        for (mode, before) in self.modes[..self.count].iter_mut().zip(&old.modes) {
            mode.phase = before.phase;
            mode.missing *= 0.25;
        }
        self.level = 0.72 * old.level;
        self.attack = decay(self.rate, 0.012);
        self.sweep = (old.hz / self.hz - 1.0).clamp(-0.5, 1.0);
        self.sweep_decay = decay(self.rate, 0.011);
        for noise in &mut self.noises[1..] {
            noise.gain *= 0.2;
        }
        self.lfo = old.lfo;
        self.residual = 0.0;
    }

    fn note_off(&mut self, quick: bool) {
        self.ended.get_or_insert(self.age);
        if quick {
            self.damping = decay(self.rate, 0.0015);
        } else if !self.drum {
            self.damping = self.damping.min(self.release);
        }
    }

    fn prune(&mut self) -> bool {
        if self.sweep.abs() < 1e-10 {
            self.sweep = 0.0;
        }
        if self.residual.abs() < COMPONENT_FLOOR {
            self.residual = 0.0;
        }
        let scale = self.gain * (1.0 + self.tremolo.abs());
        let mut total = self.residual.abs();
        let mut count = 0;
        for i in 0..self.count {
            let mode = self.modes[i];
            let amplitude = mode.gain.abs() * scale;
            if amplitude >= COMPONENT_FLOOR {
                self.modes[count] = mode;
                count += 1;
                total += amplitude;
            }
        }
        self.count = count;
        let mut bands = 0;
        for i in 0..self.bands {
            let noise = self.noises[i];
            // Both one-pole filters have unity gain and bounded state.
            let amplitude = 2.0 * noise.gain.abs() * scale;
            if amplitude >= COMPONENT_FLOOR {
                self.noises[bands] = noise;
                bands += 1;
                total += amplitude;
            }
        }
        self.bands = bands;
        self.age < self.duration && total >= VOICE_FLOOR
    }

    fn sample(&mut self, hz: f32) -> f32 {
        let modulation = if self.lfo_step != 0.0 {
            self.lfo += self.lfo_step;
            if self.lfo >= 1.0 {
                self.lfo -= 1.0;
            }
            if self.calm > 0.0 {
                self.calm -= 1.0;
            } else {
                self.shaking += (1.0 - self.shaking) * 4.0 / self.rate;
            }
            sine(self.lfo) * self.shaking
        } else {
            0.0
        };
        if self.unsteady != 0.0 {
            let white = self.random();
            self.wander += (white * 38.0 - self.wander) * 22.0 / self.rate;
        }
        let wander = self.unsteady * self.wander;
        let step =
            hz / self.rate * (1.0 + self.sweep + self.vibrato * modulation + 0.0016 * wander);
        self.sweep *= self.sweep_decay;
        let mut y = 0.0;
        for partial in &mut self.modes[..self.count] {
            let advance = step * partial.ratio;
            if advance < 0.48 {
                y += sine(partial.phase) * partial.gain * (1.0 - partial.missing);
                partial.missing *= partial.rise;
                partial.phase += advance;
                partial.phase -= (partial.phase >= 1.0) as u8 as f32;
            }
            partial.gain *= partial.decay;
        }
        self.mix(y * (1.0 + 0.07 * wander), modulation)
    }

    fn mix(&mut self, mut y: f32, modulation: f32) -> f32 {
        self.age += 1;
        self.level += (1.0 - self.level) * (1.0 - self.attack);
        if self.bands > 0 {
            let white = self.random();
            for noise in &mut self.noises[..self.bands] {
                y += noise.sample(white);
            }
        }
        if self.bursts > 0 && self.age < self.burst_period * self.bursts {
            let phase = (self.age % self.burst_period) as f32 / self.burst_period as f32;
            y *= 0.12 + 0.88 * (1.0 - phase).powi(3);
        }
        let fade = ((self.duration - self.age) as f32 * 100.0 / self.rate).min(1.0);
        let value = self.gain * self.level * y * fade * (1.0 + self.tremolo * modulation);
        self.gain *= self.damping;
        self.last = (value + self.residual).clamp(-1.0, 1.0);
        self.residual *= 0.985;
        self.last
    }

    fn render(&mut self, buffer: &mut [f32], target: f32) {
        let delta = (target - self.hz) / buffer.len().max(1) as f32;
        let frames = buffer.len().min(self.duration.saturating_sub(self.age));
        buffer[frames..].fill(0.0);
        let samples = &mut buffer[..frames];
        if delta == 0.0 && self.sweep == 0.0 && self.lfo_step == 0.0 {
            // Fixed-pitch tones can share the same step across the block.
            // Keep each oscillator in registers for the entire inner loop.
            samples.fill(0.0);
            let step = self.hz / self.rate;
            for mode in &mut self.modes[..self.count] {
                let advance = step * mode.ratio;
                let mut phase = mode.phase;
                let mut gain = mode.gain;
                if advance < 0.48 {
                    for x in samples.iter_mut() {
                        *x += sine(phase) * gain;
                        phase += advance;
                        phase -= (phase >= 1.0) as u8 as f32;
                        gain *= mode.decay;
                    }
                } else {
                    for _ in 0..frames {
                        gain *= mode.decay;
                    }
                }
                mode.phase = phase;
                mode.gain = gain;
            }
            for x in samples {
                *x = self.mix(*x, 0.0);
            }
        } else {
            for x in samples {
                self.hz += delta;
                *x = self.sample(self.hz);
            }
        }
        self.hz = target;
    }
}

#[derive(Default)]
struct Bank {
    rate: f32,
    voices: Vec<Voice>,
}

thread_local! {
    static BANK: RefCell<Bank> = RefCell::new(Bank::default());
    static OUTPUT: RefCell<[f32; BLOCK]> = const { RefCell::new([0.0; BLOCK]) };
}

pub fn reset() {
    BANK.with_borrow_mut(|bank| bank.voices.fill(Voice::default()));
    OUTPUT.with_borrow_mut(|buffer| buffer.fill(0.0));
}

#[no_mangle]
pub extern "C" fn ensemble_init(rate: f32, max_voices: usize) -> *const f32 {
    if !(8000.0..=192000.0).contains(&rate) || !(1..=MAX_VOICES).contains(&max_voices) {
        return std::ptr::null();
    }
    BANK.with_borrow_mut(|bank| {
        bank.rate = rate;
        bank.voices = vec![Voice::default(); max_voices];
    });
    OUTPUT.with_borrow_mut(|buffer| {
        buffer.fill(0.0);
        buffer.as_ptr()
    })
}

#[no_mangle]
pub extern "C" fn ensemble_supports(program: u32, key: u32, drum: u32) -> bool {
    match drum {
        0 => matches!(program, 0..=23 | 38..=119) && key <= 127,
        1 => (27..=87).contains(&key) && program <= 127,
        _ => false,
    }
}

#[no_mangle]
pub extern "C" fn ensemble_start(
    slot: usize,
    program: u32,
    key: u32,
    hz: f32,
    velocity: f32,
    seed: u32,
    drum: u32,
    track: u32,
) -> bool {
    if !ensemble_supports(program, key, drum)
        || !(8.0..=12550.0).contains(&hz)
        || !(0.0..=1.0).contains(&velocity)
        || velocity == 0.0
    {
        return false;
    }
    BANK.with_borrow_mut(|bank| {
        if slot >= bank.voices.len() {
            return false;
        }
        let mut voice = Voice {
            rate: bank.rate,
            hz,
            key,
            drum: drum == 1,
            track,
            velocity,
            seed: seed.wrapping_mul(0x9e3779b9).max(1),
            damping: 1.0,
            lfo: 0.25,
            shaking: 1.0,
            residual: bank.voices[slot].last,
            ..Voice::default()
        };
        if voice.drum {
            percussion::start(&mut voice, program);
            if matches!(key, 42 | 44 | 46 | 80) {
                for old in &mut bank.voices {
                    if old.drum
                        && old.track == track
                        && ((old.key == 46 && key != 80) || (old.key == 81 && key == 80))
                    {
                        old.note_off(true);
                    }
                }
            }
        } else if program < 24 {
            keys::start(&mut voice, program);
        } else {
            voices::start(&mut voice, program);
        }
        if voice.count == 0 && (!voice.drum || voice.bands == 0) {
            return false;
        }
        if voice.blown {
            // The note that ends as this one starts, or has just ended, is of the same breath
            let gap = (0.045 * bank.rate) as usize;
            let before = bank
                .voices
                .iter_mut()
                .filter(|old| {
                    old.blown
                        && old.track == track
                        && old.key != key
                        && old.duration > 0
                        && old.age > gap
                        && old.ended.is_none_or(|at| old.age - at < gap)
                })
                .min_by_key(|old| old.key.abs_diff(key));
            if let Some(old) = before {
                voice.slur(old);
                // Nothing else goes on from it
                old.blown = false;
                old.damping = decay(bank.rate, 0.006);
            }
        }
        bank.voices[slot] = voice;
        true
    })
}

#[no_mangle]
pub extern "C" fn ensemble_render(slot: usize, frames: usize, hz: f32, release: u32) -> bool {
    OUTPUT.with_borrow_mut(|output| {
        let buffer = &mut output[..frames.min(BLOCK)];
        BANK.with_borrow_mut(|bank| {
            let Some(voice) = bank.voices.get_mut(slot) else {
                buffer.fill(0.0);
                return false;
            };
            if release != 0 {
                voice.note_off(release >= 2);
            }
            let target = if voice.drum || !(8.0..=12550.0).contains(&hz) {
                voice.hz
            } else {
                hz
            };
            voice.render(buffer, target);
            let alive = voice.prune();
            if !alive {
                voice.last = 0.0;
                voice.duration = 0;
            }
            alive
        })
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn start(slot: usize, program: u32, key: u32, drum: u32, track: u32) {
        assert!(ensemble_start(
            slot, program, key, 261.63, 0.8, 943, drum, track
        ));
    }

    fn render(slot: usize, frames: usize, release: u32) -> Vec<f32> {
        let mut output = Vec::new();
        while output.len() < frames {
            let n = (frames - output.len()).min(BLOCK);
            ensemble_render(slot, n, 261.63, release);
            OUTPUT.with_borrow(|buffer| output.extend_from_slice(&buffer[..n]));
        }
        output
    }

    fn rms(samples: &[f32]) -> f32 {
        (samples.iter().map(|x| x * x).sum::<f32>() / samples.len() as f32).sqrt()
    }

    #[test]
    fn all_programs_and_drum_keys_are_distinct_and_audible() {
        for rate in [44100.0, 48000.0] {
            assert!(!ensemble_init(rate, 1).is_null());
            let mut signatures = std::collections::HashSet::new();
            for drum in 0..=1 {
                for id in 0..=127 {
                    let (program, key) = if drum == 0 { (id, 60) } else { (0, id) };
                    if !ensemble_supports(program, key, drum) {
                        assert!(if drum == 0 {
                            matches!(id, 24..=37 | 120..=127)
                        } else {
                            !(27..=87).contains(&id)
                        });
                        continue;
                    }
                    reset();
                    start(0, program, key, drum, 4);
                    let audio = render(0, 4096, 0);
                    assert!(audio.iter().all(|x| x.is_finite() && x.abs() <= 1.0));
                    assert!(rms(&audio) > 0.001, "program {program}, key {key}");
                    let signature = audio.iter().map(|x| x.to_bits()).collect::<Vec<_>>();
                    assert!(
                        signatures.insert(signature),
                        "duplicate program {program}, key {key}"
                    );
                }
            }
        }
    }

    #[test]
    fn hi_hat_choke_is_local_to_the_track() {
        ensemble_init(48000.0, 3);
        start(0, 0, 46, 1, 7);
        start(1, 0, 46, 1, 8);
        assert_eq!(render(0, 1024, 0), render(1, 1024, 0));
        start(2, 0, 42, 1, 7);
        assert!(rms(&render(0, 2048, 0)[1024..]) < 0.0001);
        assert!(rms(&render(1, 2048, 0)[1024..]) > 0.001);
        reset();
        assert!(!ensemble_render(1, BLOCK, 440.0, 0));
        assert_eq!(rms(&render(1, BLOCK, 0)), 0.0);
    }

    #[test]
    fn release_mute_reuse_and_pitch() {
        ensemble_init(48000.0, 1);
        start(0, 0, 60, 0, 0);
        let original = render(0, 4096, 0);
        assert!(rms(&original) > 0.03);
        assert!(rms(&render(0, 24000, 1)[23000..]) < 0.0001);
        assert!(!ensemble_render(0, 128, 261.63, 0));
        start(0, 0, 60, 0, 0);
        assert_eq!(render(0, 4096, 0), original);
        start(0, 16, 60, 0, 0);
        assert!(ensemble_render(0, BLOCK, 523.26, 0));
        BANK.with_borrow(|bank| assert_eq!(bank.voices[0].hz, 523.26));
        render(0, 1024, 2);
        assert!(!ensemble_render(0, 128, 523.26, 0));
        assert!(!ensemble_start(1, 0, 60, 261.63, 0.8, 0, 0, 0));
        assert!(!ensemble_start(0, 0, 60, f32::NAN, 0.8, 0, 0, 0));
        ensemble_init(8000.0, 1);
        assert!(!ensemble_start(0, 0, 127, 12500.0, 0.8, 0, 0, 0));
    }

    #[test]
    fn drum_kits_vary_and_ignore_melodic_note_off() {
        ensemble_init(48000.0, 1);
        let mut previous = Vec::new();
        for kit in [0, 8, 32, 40] {
            reset();
            start(0, kit, 38, 1, 1);
            let audio = render(0, 4096, 0);
            assert_ne!(audio, previous);
            reset();
            start(0, kit, 38, 1, 1);
            assert_eq!(render(0, 4096, 1), audio);
            previous = audio;
        }
    }

    /// Starts a note after another one: the level and the pitch it starts from, and how long the old one lasts.
    fn change(gap: usize, second_track: u32) -> (f32, f32, usize) {
        ensemble_init(44100.0, 8);
        assert!(ensemble_start(0, 65, 60, 261.63, 0.8, 1, 0, 0));
        for _ in 0..200 {
            ensemble_render(0, BLOCK, 261.63, 0);
        }
        for _ in 0..gap {
            ensemble_render(0, BLOCK, 261.63, 1);
        }
        assert!(ensemble_start(1, 65, 62, 293.66, 0.8, 2, 0, second_track));
        let (level, sweep) = BANK.with_borrow(|bank| (bank.voices[1].level, bank.voices[1].sweep));
        let mut left = 0;
        while ensemble_render(0, BLOCK, 261.63, 1) {
            left += 1;
        }
        reset();
        (level, sweep, left)
    }

    #[test]
    fn one_breath_joins_its_notes() {
        let (level, sweep, left) = change(0, 0);
        // It is already sounding, comes from the lower pitch, and the old note does not overlap
        assert!(level > 0.6 && sweep < -0.1, "{level} {sweep}");
        let apart = change(0, 1);
        assert!(
            apart.0 == 0.0 && apart.1 > -0.05 && left * 4 < apart.2,
            "{left} {}",
            apart.2
        );
        // After a rest there is a new breath
        assert_eq!(change(40, 0).0, 0.0);
    }

    #[test]
    fn vibrato_waits_for_the_note_to_settle() {
        ensemble_init(44100.0, 8);
        assert!(ensemble_start(0, 65, 60, 261.63, 0.8, 1, 0, 0));
        BANK.with_borrow_mut(|bank| {
            let voice = &mut bank.voices[0];
            for _ in 0..8820 {
                voice.sample(261.63);
            }
            assert_eq!(voice.shaking, 0.0);
            for _ in 0..44100 {
                voice.sample(261.63);
            }
            assert!(voice.shaking > 0.9);
        });
        reset();
    }
}
