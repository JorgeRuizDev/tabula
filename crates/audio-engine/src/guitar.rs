//! The instrument: a voice for each string, tuned, played and rendered together.
use super::*;

pub struct Guitar {
    pub(crate) rate: f32,
    pub(crate) strings: Vec<StringVoice>,
    pub(crate) open: Vec<f32>,
}

impl Guitar {
    pub fn new(rate: f32, tuning: &[f32]) -> Self {
        assert!((8000.0..=192000.0).contains(&rate));
        Self {
            rate,
            strings: vec![StringVoice::default(); tuning.len()],
            open: tuning.to_vec(),
        }
    }

    pub fn pluck(&mut self, index: usize, fret: f32, pick: Pick, seed: u32) {
        let Some(&open) = self.open.get(index) else {
            return;
        };
        self.attack(index, open * (fret / 12.0).exp2(), fret, pick, seed, 27);
    }

    pub fn set_pickup(&mut self, index: usize, kind: u32, blend: f32) {
        let Some(v) = self.strings.get_mut(index) else {
            return;
        };
        if kind > 2 || !blend.is_finite() {
            return;
        }
        v.pickup = Pickup {
            kind,
            blend: blend.clamp(0.0, 1.0),
        };
        if !v.acoustic && v.count > 0 {
            v.wind(self.rate);
            for mode in &mut v.modes[..v.count] {
                mode.target = v
                    .pickup
                    .sensitivity(mode.partial, v.pickup_position, v.scale);
            }
        }
    }

    pub fn set_technique(&mut self, index: usize, flags: u32) {
        if let Some(v) = self.strings.get_mut(index) {
            v.technique = flags;
        }
    }

    /// From 0, an amplifier that the string does not hear, to 1. For the next stroke on.
    pub fn set_feedback(&mut self, index: usize, amount: f32) {
        if let Some(v) = self.strings.get_mut(index) {
            v.feedback = if amount.is_finite() {
                amount.clamp(0.0, 1.0)
            } else {
                0.0
            };
        }
    }

    /// The next stroke on this string releases it after so many samples. The
    /// pick only rests on it for the last ones, and until then it sounds on.
    pub fn set_wait(&mut self, index: usize, frames: usize, rest: usize) {
        if let Some(v) = self.strings.get_mut(index) {
            v.wait = frames.min((self.rate * 0.2) as usize);
            v.rest = rest;
        }
    }

    /// The sounding frequency can include capo, transposition or a bend.
    pub fn attack(&mut self, index: usize, hz: f32, fret: f32, pick: Pick, seed: u32, program: u8) {
        let Some(v) = self.strings.get_mut(index) else {
            return;
        };
        if !(0.0..=48.0).contains(&fret)
            || ![pick.position, pick.pickup, pick.strength, pick.palm]
                .iter()
                .all(|n| n.is_finite())
            || !(8.0..=12000.0).contains(&hz)
            || hz >= self.rate * 0.46
        {
            return;
        }
        let pluck = Pluck {
            hz,
            fret,
            pick,
            seed,
            program,
            cut: None,
        };
        if v.wait > 0 {
            v.next = Some(pluck);
            // The previous note ended just to start this one: nobody stops the string.
            if v.touch.is_some() && v.pressed < (self.rate * 0.02) as usize {
                v.touch = None;
                v.press = 0.0;
                v.level = 1.0;
                for m in &mut v.modes[..v.count] {
                    m.radius = (-m.loss / self.rate).exp();
                    m.tune(v.step);
                }
            }
        } else {
            v.release(self.rate, self.open[index], pluck);
        }
    }

    pub fn slide(&mut self, index: usize, fret: f32, frames: usize) {
        if let Some(&open) = self.open.get(index) {
            self.retune(index, open * (fret / 12.0).exp2(), frames);
        }
    }

    pub fn retune(&mut self, index: usize, hz: f32, frames: usize) {
        let Some(v) = self.strings.get_mut(index) else {
            return;
        };
        if let Some(next) = &mut v.next {
            if (8.0..=12000.0).contains(&hz) && hz < self.rate * 0.46 {
                next.hz = hz;
            }
            return;
        }
        if v.count == 0 || !(8.0..self.rate * 0.46).contains(&hz) {
            return;
        }
        v.target = TAU * hz * v.octave / self.rate;
        v.glide = frames.max(1);
    }

    pub fn connect(&mut self, index: usize, hz: f32) -> bool {
        let Some(v) = self.strings.get_mut(index) else {
            return false;
        };
        if v.count == 0 || v.level < 0.03 || v.next.is_some() {
            return false;
        }
        // A preceding note-off may have started to stop the string already.
        v.level = 1.0;
        v.touch = None;
        v.press = 0.0;
        v.age = 0;
        v.node_left = 0;
        let hz = hz * v.octave;
        // A finger that hammers down, or that pulls the string as it leaves,
        // sets it moving again, and more softly than a pick.
        let up = TAU * hz / self.rate > v.step;
        let push = v.force * if up { 0.3 } else { 0.38 };
        let place = if up { 0.47 } else { 0.8 };
        let own = v.noise;
        for (i, m) in v.modes[..v.count].iter_mut().enumerate() {
            m.radius = (-m.loss / self.rate).exp();
            if !m.twin {
                let n = m.partial;
                let soft = 1.0 / (1.0 + (hz * n / 1900.0).powi(2));
                let uneven = 1.0 + 0.25 * quirk(own, i as u32);
                m.y -= push * soft * uneven * (TAU * 0.5 * n * place).sin() / n;
            }
        }
        v.noise_gain = v.noise_gain.max(push * 0.02);
        v.target = TAU * hz / self.rate;
        v.glide = (self.rate * 0.003).max(1.0) as usize;
        true
    }

    /// A sliding finger lands on the next fret. The string hits it and turns
    /// bright: in real takes, what sounds between 1.5 and 3 kHz rises 15 to 30 dB
    /// and rings on, and the body of the note loses less than 1 dB.
    pub fn cross_fret(&mut self, index: usize, hz: f32, force: f32) {
        let frames = (self.rate * 0.0006) as usize;
        self.retune(index, hz, frames);
        let Some(v) = self.strings.get_mut(index) else {
            return;
        };
        if v.count == 0 || v.next.is_some() || !force.is_finite() {
            return;
        }
        // The heavy string of a bass lands on the fret with much less of a snap
        // and on an acoustic no pickup listens to it from so near
        let knock = KNOCK
            * if v.acoustic {
                0.12
            } else if v.is_bass {
                0.3
            } else {
                1.0
            };
        let (own, hit) = (v.noise, knock * v.force * force.clamp(0.0, 2.0));
        for (i, m) in v.modes[..v.count].iter_mut().enumerate() {
            let f = hz * m.partial;
            // The finger takes part of the highs that were there
            let keep = 1.0 - (0.01 + 0.4 * f * f / (f * f + 4e6)) * force.min(1.0);
            m.x *= keep;
            m.y *= keep;
            if !m.twin {
                let shape = (f / 900.0).min(1.0) / (1.0 + (f / 2300.0).powi(2));
                m.y -= hit
                    * shape
                    * (0.6 + 0.4 * quirk(own, 300 + i as u32))
                    * if quirk(own, 600 + i as u32) > 0.0 {
                        1.0
                    } else {
                        -1.0
                    };
            }
        }
    }

    /// The hand moves along a string that it touches, at so many meters per second.
    pub fn scrape(&mut self, index: usize, speed: f32, seconds: f32, level: f32) {
        if ![speed, seconds, level].iter().all(|x| x.is_finite()) {
            return;
        }
        let Some(&open) = self.open.get(index) else {
            return;
        };
        let v = &mut self.strings[index];
        // Turns of about a third of a millimeter, and thicker ones on a bass
        let is_wound = open < 170.0;
        let turn = if open < 70.0 { 0.0005 } else { 0.00034 };
        let hz = if is_wound { speed / turn } else { 5200.0 };
        let hz = hz.clamp(500.0, 6500.0).min(self.rate * 0.15);
        v.scrape.tune = 2.0 * (TAU * 0.5 * hz / self.rate).sin();
        v.scrape.damp = if is_wound { 0.35 } else { 1.2 };
        let weight = if is_wound { 1.0 } else { 0.22 };
        v.scrape.target = 0.011 * weight * level.clamp(0.0, 2.0) * speed.clamp(0.0, 4.0).sqrt();
        v.scrape.left = (seconds.clamp(0.0, 0.5) * self.rate) as usize;
    }

    pub fn damp(&mut self, index: usize, touch: Touch) {
        if let Some(v) = self.strings.get_mut(index) {
            if let Some(next) = &mut v.next {
                next.cut = Some(touch);
            } else if v.count > 0 && v.touch != Some(touch) {
                v.lay(self.rate, touch);
            }
        }
    }

    /// Whether the string sounds or is about to.
    pub fn is_alive(&self, index: usize) -> bool {
        self.strings
            .get(index)
            .is_some_and(|v| v.count > 0 || v.next.is_some())
    }

    pub fn render(&mut self, out: &mut [f32]) {
        Self::mix(self.rate, &self.open, &mut self.strings, out);
    }

    pub fn render_one(&mut self, index: usize, out: &mut [f32]) -> bool {
        let Some(v) = self.strings.get_mut(index) else {
            out.fill(0.0);
            return false;
        };
        let open = &self.open[index..=index];
        Self::mix(self.rate, open, std::slice::from_mut(v), out);
        v.count > 0 || v.next.is_some()
    }

    pub(crate) fn mix(rate: f32, open: &[f32], strings: &mut [StringVoice], out: &mut [f32]) {
        out.fill(0.0);
        for (v, &open) in strings.iter_mut().zip(open) {
            if v.count == 0 && v.next.is_none() {
                continue;
            }
            // Limit retuning to a small control window, including the exact end of a slide.
            let mut offset = 0;
            while offset < out.len() {
                let mut len = out.len() - offset;
                if let Some(next) = v.next {
                    if v.wait == 0 {
                        v.release(rate, open, next);
                        if let Some(touch) = next.cut {
                            v.lay(rate, touch);
                        }
                    } else if v.touch == Some(Touch::Pick) {
                        len = len.min(v.wait);
                    } else if v.wait <= v.rest {
                        v.lay(rate, Touch::Pick);
                        len = len.min(v.wait);
                    } else {
                        len = len.min(v.wait - v.rest);
                    }
                }
                if v.node_left > 0 {
                    len = len.min(v.node_left);
                }
                let is_pressing = v.touch.is_some() && v.press < 1.0;
                if v.glide > 0 || is_pressing {
                    len = len.min(16);
                    if v.glide > 0 {
                        len = len.min(v.glide);
                        v.step += (v.target - v.step) * len as f32 / v.glide as f32;
                        v.glide -= len;
                    }
                    if is_pressing {
                        v.press = (v.press + v.press_step * len as f32).min(1.0);
                    }
                    for mode in &mut v.modes[..v.count] {
                        if is_pressing {
                            let node = if v.node_left > 0 { mode.node } else { 0.0 };
                            let loss = mode.loss + mode.grip * v.press + node;
                            mode.radius = (-loss / rate).exp();
                        }
                        mode.tune(v.step);
                    }
                }
                if v.touch == Some(Touch::Hand) {
                    len = len.min(128);
                }
                let is_moving = v.modes[..v.count]
                    .iter()
                    .any(|m| (m.target - m.sensor).abs() > 1e-4);
                if is_moving {
                    len = len.min(16);
                    let step = 1.0 - (-180.0 * len as f32 / rate).exp();
                    for m in &mut v.modes[..v.count] {
                        m.sensor += (m.target - m.sensor) * step;
                    }
                }
                // A hand that has settled closes on the last of the sound.
                let fade = if v.touch == Some(Touch::Hand) && v.pressed > (rate * 0.045) as usize {
                    (-420.0 / rate).exp()
                } else {
                    1.0
                };
                v.pressed += len;
                if v.next.is_some() {
                    v.wait = v.wait.saturating_sub(len);
                }
                let mut bank = Bank::load(&v.modes[..v.count]);
                let mut tail = Bank::load(&v.tail[..v.tail_count]);
                for (i, sample) in out[offset..offset + len].iter_mut().enumerate() {
                    let (mut sum, mut shift) = bank.next();
                    let mut scraped = 0.0;
                    if v.slap && v.age + offset + i == (rate * 0.0032) as usize {
                        // The string strikes the fretboard shortly after the thumb.
                        v.noise_gain *= 2.8;
                    }
                    if v.noise_gain > 1e-6 || v.scrape.is_heard() {
                        v.noise ^= v.noise << 13;
                        v.noise ^= v.noise >> 17;
                        v.noise ^= v.noise << 5;
                        let noise = (v.noise as i32) as f32 / i32::MAX as f32;
                        v.noise_filter += v.noise_color * (noise - v.noise_filter);
                        // The top of the guitar gives back a dull thump, and a pickup only the edge
                        let rubbed = if v.acoustic {
                            v.noise_filter
                        } else {
                            v.noise_filter - v.last_noise
                        };
                        sum += rubbed * v.noise_gain;
                        v.last_noise = v.noise_filter;
                        v.noise_gain *= v.noise_decay;
                        if v.scrape.is_heard() {
                            scraped = v.scrape.next(noise);
                        }
                    }
                    v.contact += (1.0 - v.contact) * v.contact_rate;
                    sum = sum * v.contact + scraped;
                    if v.tail_count > 0 {
                        let (old, old_shift) = tail.next();
                        sum += old;
                        shift += old_shift;
                    }
                    if !v.acoustic {
                        // The field is stronger near the magnet: the string is heard
                        // louder as it swings in. This mixes its partials together.
                        let shift = (v.magnet * shift).clamp(-0.6, 0.9);
                        sum = v.coil.run(sum * (1.0 + shift + 0.4 * shift * shift));
                    }
                    *sample += sum * v.level;
                    v.level *= fade;
                }
                bank.store(&mut v.modes[..v.count]);
                tail.store(&mut v.tail[..v.tail_count]);
                if v.node_left > 0 {
                    v.node_left -= len;
                    if v.node_left == 0 {
                        // The finger leaves the node and the harmonic rings on alone
                        for m in &mut v.modes[..v.count] {
                            m.radius = (-(m.loss + m.grip * v.press) / rate).exp();
                            m.tune(v.step);
                        }
                    }
                }
                offset += len;
            }
            v.age += out.len();
            v.sing(rate, out.len());
            if v.age > (rate * 0.11) as usize {
                v.tail_count = 0;
            }
            // Retire inaudible partials before they enter the subnormal range.
            // Preserve order so the result does not depend on swap-removal.
            let floor = if v.touch.is_some() { 1e-11 } else { 1e-16 };
            let mut active = 0;
            for i in 0..v.count {
                let m = v.modes[i];
                if m.x * m.x + m.y * m.y > floor {
                    if active != i {
                        v.modes[active] = m;
                    }
                    active += 1;
                }
            }
            v.count = active;
            if v.level < 1e-5 || v.age > (rate * 12.0) as usize {
                v.count = 0;
            }
        }
    }
}
