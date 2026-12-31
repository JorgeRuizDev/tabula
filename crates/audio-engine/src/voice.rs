//! One string: its bank of modes, which advance four at a time, and how it is struck, damped,
//! bent and stopped.
use super::*;

#[derive(Clone, Copy)]
pub(crate) struct StringVoice {
    pub(crate) modes: [Mode; MODES],
    pub(crate) count: usize,
    pub(crate) step: f32,
    pub(crate) target: f32,
    pub(crate) glide: usize,
    pub(crate) level: f32,
    pub(crate) wait: usize,
    /// How long before the stroke the pick lands on the string.
    pub(crate) rest: usize,
    pub(crate) next: Option<Pluck>,
    /// What still sounds of the previous note under the new one.
    pub(crate) tail: [Mode; TAIL],
    pub(crate) tail_count: usize,
    pub(crate) touch: Option<Touch>,
    pub(crate) press: f32,
    pub(crate) press_step: f32,
    pub(crate) pressed: usize,
    pub(crate) coil: Coil,
    /// How near the string is to a loud amplifier, and the partial that it prefers.
    pub(crate) feedback: f32,
    pub(crate) singer: f32,
    /// How long the finger stays on the node of a harmonic.
    pub(crate) node_left: usize,
    /// A harmonic without its kind is written where it sounds, an octave over the string.
    pub(crate) octave: f32,
    pub(crate) scrape: Scrape,
    pub(crate) magnet: f32,
    pub(crate) force: f32,
    pub(crate) noise: u32,
    pub(crate) noise_gain: f32,
    pub(crate) noise_decay: f32,
    pub(crate) noise_filter: f32,
    pub(crate) noise_color: f32,
    pub(crate) contact: f32,
    pub(crate) contact_rate: f32,
    pub(crate) slap: bool,
    pub(crate) pickup: Pickup,
    pub(crate) pickup_position: f32,
    pub(crate) scale: f32,
    pub(crate) acoustic: bool,
    pub(crate) is_bass: bool,
    pub(crate) technique: u32,
    pub(crate) rack: usize,
    pub(crate) last_noise: f32,
    pub(crate) age: usize,
    #[cfg(any(test, target_arch = "wasm32"))]
    pub(crate) muted: bool,
}

impl Default for StringVoice {
    fn default() -> Self {
        Self {
            modes: [Mode::default(); MODES],
            count: 0,
            step: 0.0,
            target: 0.0,
            glide: 0,
            level: 1.0,
            wait: 0,
            rest: 0,
            next: None,
            tail: [Mode::default(); TAIL],
            tail_count: 0,
            touch: None,
            press: 0.0,
            press_step: 0.0,
            pressed: 0,
            coil: Coil::default(),
            feedback: 0.0,
            singer: 2.0,
            node_left: 0,
            octave: 1.0,
            scrape: Scrape::default(),
            magnet: 0.0,
            force: 0.0,
            noise: 1,
            noise_gain: 0.0,
            noise_decay: 0.0,
            noise_filter: 0.0,
            noise_color: 0.0,
            contact: 0.0,
            contact_rate: 0.0,
            slap: false,
            pickup: Pickup::default(),
            pickup_position: 0.0,
            scale: 1.0,
            acoustic: false,
            is_bass: false,
            technique: 0,
            rack: 0,
            last_noise: 0.0,
            age: 0,
            #[cfg(any(test, target_arch = "wasm32"))]
            muted: false,
        }
    }
}

#[derive(Clone, Copy)]
pub struct Pick {
    /// Position along the *open* scale, measured from the bridge.
    pub position: f32,
    pub pickup: f32,
    pub strength: f32,
    pub palm: f32,
}

impl Default for Pick {
    fn default() -> Self {
        Self {
            position: 0.145,
            pickup: 0.19,
            strength: 0.75,
            palm: 0.0,
        }
    }
}

pub(crate) const LANES: usize = 4;
pub(crate) type Lane = [f32; LANES];

/// The modes of one string side by side, so that four advance at a time.
pub(crate) struct Bank {
    pub(crate) x: [Lane; MODES / LANES],
    pub(crate) y: [Lane; MODES / LANES],
    pub(crate) real: [Lane; MODES / LANES],
    pub(crate) imag: [Lane; MODES / LANES],
    pub(crate) sensor: [Lane; MODES / LANES],
    pub(crate) shift: [Lane; MODES / LANES],
    pub(crate) count: usize,
}

impl Bank {
    pub(crate) fn load(modes: &[Mode]) -> Self {
        let empty = [[0.0; LANES]; MODES / LANES];
        let mut bank = Self {
            x: empty,
            y: empty,
            real: empty,
            imag: empty,
            sensor: empty,
            shift: empty,
            count: modes.len().div_ceil(LANES),
        };
        for (i, m) in modes.iter().enumerate() {
            let (k, l) = (i / LANES, i % LANES);
            bank.x[k][l] = m.x;
            bank.y[k][l] = m.y;
            bank.real[k][l] = m.real;
            bank.imag[k][l] = m.imag;
            bank.sensor[k][l] = m.sensor;
            bank.shift[k][l] = m.sensor * m.under;
        }
        bank
    }

    pub(crate) fn store(&self, modes: &mut [Mode]) {
        for (i, m) in modes.iter_mut().enumerate() {
            m.x = self.x[i / LANES][i % LANES];
            m.y = self.y[i / LANES][i % LANES];
        }
    }

    /// Velocity and displacement at the pickup, and one sample forward.
    #[inline(always)]
    pub(crate) fn next(&mut self) -> (f32, f32) {
        let (mut sum, mut shift) = ([0.0; LANES], [0.0; LANES]);
        for k in 0..self.count.min(MODES / LANES) {
            let (x, y) = (self.x[k], self.y[k]);
            let (real, imag) = (self.real[k], self.imag[k]);
            let (sensor, under) = (self.sensor[k], self.shift[k]);
            for l in 0..LANES {
                sum[l] += x[l] * sensor[l];
                shift[l] += y[l] * under[l];
                self.x[k][l] = x[l] * real[l] - y[l] * imag[l];
                self.y[k][l] = x[l] * imag[l] + y[l] * real[l];
            }
        }
        (sum.iter().sum(), shift.iter().sum())
    }
}

impl StringVoice {
    pub(crate) fn wind(&mut self, rate: f32) {
        let (hz, q) = if self.is_bass {
            // Few turns and a preamplifier next to them: less is lost in the cable
            (5200.0, 0.8)
        } else if self.pickup.kind == 2 {
            (2700.0, 0.95)
        } else {
            (3300.0, 0.95)
        };
        self.coil.tune(rate, hz, q);
    }

    /// A loud amplifier shakes the string and gives back part of what it loses.
    /// A long note sustains, and little by little one of its harmonics takes over.
    pub(crate) fn sing(&mut self, rate: f32, frames: usize) {
        if self.feedback <= 0.0 || self.touch.is_some() || self.next.is_some() || self.node_left > 0
        {
            return;
        }
        let seconds = self.age as f32 / rate;
        let near = ((seconds - 0.35) / 1.2).clamp(0.0, 1.0) * self.feedback;
        if near <= 0.0 {
            return;
        }
        let time = frames as f32 / rate;
        for m in &mut self.modes[..self.count] {
            let f = self.step * m.ratio * rate / TAU;
            // The speaker hardly gives anything over some kHz
            let reach = near / (1.0 + (f / 1400.0).powi(2));
            let size = m.x.hypot(m.y);
            let mut push = 0.75 * m.loss * reach;
            if m.partial == self.singer && !m.twin {
                // It grows until the amplifier has no more to give
                let room = 1.0 - size / (0.1 * self.force).max(1e-9);
                push = (m.loss + 2.2) * reach * room.clamp(0.0, 1.0);
            }
            let gain = (push * time).exp();
            m.x *= gain;
            m.y *= gain;
        }
    }

    pub(crate) fn lay(&mut self, rate: f32, touch: Touch) {
        for m in &mut self.modes[..self.count] {
            // Losses under the touch start from what the last one left.
            m.loss += m.grip * self.press;
            let f = self.step * m.ratio * rate / TAU;
            m.grip = match touch {
                Touch::Hand => 44.0 + 0.024 * f.min(4000.0),
                Touch::Lift => 15.0 + 0.016 * f.min(4000.0),
                Touch::Ring => 0.15,
                Touch::Pick => 215.0 + 0.05 * f.min(3000.0),
            };
        }
        let seconds = match touch {
            Touch::Hand => 0.014,
            Touch::Lift => 0.03,
            Touch::Ring => 0.05,
            Touch::Pick => 0.0025,
        };
        self.press = 0.0;
        self.press_step = 1.0 / (seconds * rate);
        self.pressed = 0;
        self.touch = Some(touch);
    }

    /// The pick lets the string go.
    pub(crate) fn release(&mut self, rate: f32, open: f32, pluck: Pluck) {
        let v = self;
        let Pluck {
            hz,
            fret,
            pick,
            seed,
            program,
            ..
        } = pluck;
        let length_ratio = (fret / 12.0).exp2();
        let open = open.clamp(20.0, 880.0);
        // Approximate gauge from the open pitch, including basses and reentrant tunings.
        let gauge = (110.0 / open).clamp(0.35, 3.5);
        let nylon = program == 24;
        let bass = (32..=37).contains(&program);
        let acoustic = matches!(program, 24 | 25 | 32);
        // The page works out which steel-string parts no pick could play
        let flesh = v.technique & (1 << 31) != 0;
        let finger = flesh || matches!(program, 24 | 26 | 32 | 33 | 35);
        let fretless = program == 35;
        let node = Node::of(v.technique, program);
        let harmonic = node.is_some();
        let octave = if harmonic && (v.technique >> 8) & 7 == 0 {
            0.5
        } else {
            1.0
        };
        let hz = hz * octave;
        let slap = matches!(program, 36 | 37) || v.technique & 32 != 0;
        let dead = v.technique & 2 != 0;
        let character = open as u32 * 64 + fret as u32;
        // Air and internal friction, from the measured decay of each partial.
        // The body of an acoustic guitar takes the energy out of the strings, so its
        // notes fall fast from the start. Measured in records, as those of the bass.
        let (still, rub) = if nylon {
            (1.6, 0.0060)
        } else if acoustic && !bass {
            (1.9, 0.0052)
        } else if bass {
            (0.75, 0.0036)
        } else {
            (0.32, 0.0021)
        };
        // The pick pushes the string to the other side on the way up.
        let way = if v.technique & 128 != 0 { -1.0 } else { 1.0 };
        let pop = program == 37;
        let position = if pop {
            pick.position * 1.6
        } else {
            pick.position
        };
        // A player never strikes twice in the same way: a reproducible spread of
        // force and pick position per note keeps repeated notes from sounding stamped.
        let mut chance = seed.max(1) ^ 0x9e37_79b9;
        let mut vary = || {
            chance ^= chance << 13;
            chance ^= chance >> 17;
            chance ^= chance << 5;
            (chance as f32 / u32::MAX as f32) * 2.0 - 1.0
        };
        let (spread_force, spread_place, spread_beat) = (vary(), vary(), vary());
        let position = position * (1.0 + 0.11 * spread_place);
        let pos = match node {
            Some(node) => node.place * (1.0 + 0.08 * spread_place),
            None => (position.clamp(0.035, 0.35) * length_ratio).min(0.94),
        };
        let pickup_position = pick.pickup.clamp(0.035, 0.28);
        let strength =
            (pick.strength * (1.0 + if bass { 0.22 } else { 0.13 } * spread_force)).clamp(0.0, 1.0);
        let mute = if dead { 1.0 } else { pick.palm.clamp(0.0, 1.0) };
        let stiffness = (if nylon { 0.000009 } else { 0.000049 * gauge }) * length_ratio.powi(2);
        let step = TAU * hz / rate;
        // A hard pluck stretches the string: the pitch starts a few cents sharp
        // and settles as the vibration loses energy (tension modulation).
        let sharp = if dead || harmonic {
            0.0
        } else {
            strength
                * strength
                * (1.0 - 0.8 * pick.palm.clamp(0.0, 1.0))
                * if nylon {
                    0.0012
                } else if bass {
                    0.0042
                } else {
                    0.0026
                }
        };
        let gain = 0.19 * strength.powf(1.25) * if dead { 0.32 } else { 1.0 };
        let gain = gain * node.map_or(1.0, |node| node.force);
        let noise = if dead {
            0.4
        } else if harmonic {
            0.03
        } else if pop {
            0.74
        } else if slap {
            0.52
        } else if finger {
            // The fingertip rubs the thick winding as it lets go
            if bass {
                0.14
            } else if acoustic {
                // The skin and the nail against a string that nothing filters
                if nylon {
                    1.4
                } else {
                    4.5
                }
            } else {
                0.025
            }
        } else {
            0.055
        };
        let color = if slap {
            9100.0
        } else if acoustic && finger {
            2600.0
        } else if bass || acoustic {
            7000.0
        } else if finger {
            2400.0
        } else {
            6900.0
        };
        let contact_time = if slap {
            0.00012
        } else if finger {
            0.00088
        } else {
            0.00032
        };
        // The same length of string picked again keeps what the pick did not stop.
        let before = *v;
        let kept = before.count > 0 && (before.step / step - 1.0).abs() < 0.004;
        *v = StringVoice {
            coil: if before.count > 0 {
                before.coil
            } else {
                Coil::default()
            },
            feedback: if dead || mute > 0.0 { 0.0 } else { v.feedback },
            // The place in the room decides it: the octave, the fifth above it or two octaves
            singer: [2.0, 3.0, 4.0][(character % 3) as usize],
            node_left: node.map_or(0, |node| (node.seconds * rate) as usize),
            octave,
            scrape: if before.count > 0 {
                before.scrape
            } else {
                Scrape::default()
            },
            // A bass string swings farther from its magnet for its size
            magnet: if acoustic {
                0.0
            } else if bass {
                0.9
            } else {
                2.2
            },
            force: gain,
            step: step * (1.0 + sharp) * if fretless { 0.989 } else { 1.0 },
            target: step,
            glide: if fretless {
                (rate * 0.038) as usize
            } else if sharp > 0.0 {
                (rate * 0.07) as usize
            } else {
                0
            },
            noise: seed.max(1),
            noise_gain: gain * strength * noise,
            noise_decay: (-(if slap {
                340.0
            } else if acoustic {
                170.0
            } else {
                690.0
            }) / rate)
                .exp(),
            noise_color: 1.0 - (-TAU * color / rate).exp(),
            contact_rate: 1.0 - (-1.0 / (contact_time * rate)).exp(),
            pickup: v.pickup,
            pickup_position,
            scale: length_ratio,
            rack: v.rack,
            slap,
            acoustic,
            is_bass: bass,
            #[cfg(any(test, target_arch = "wasm32"))]
            muted: mute >= 0.5,
            ..StringVoice::default()
        };
        if !acoustic {
            v.wind(rate);
        }
        // Triangular initial displacement, converted to velocity at the pickup.
        // Model the finite width of the pick and pickup with a soft spectral rolloff.
        // The flesh of a finger is wide and soft: it leaves out the high partials.
        let (soft, hard) = if pop {
            (1500.0, 11500.0)
        } else if slap {
            (1500.0, 6500.0)
        } else if fretless {
            (400.0, 350.0)
        } else if bass && finger {
            (380.0, 700.0)
        } else if bass {
            (650.0, 1300.0)
        } else if acoustic && finger {
            (800.0, 1200.0)
        } else if acoustic {
            // Nothing between the string and the air: no coil and no speaker
            (2600.0, 3900.0)
        } else if finger {
            (1500.0, 1800.0)
        } else {
            (1500.0, 3900.0)
        };
        let cutoff = (soft + hard * strength * strength) / (1.0 + 1.9 * mute);
        for (i, m) in v.modes.iter_mut().enumerate() {
            let n = (i + 1) as f32;
            m.partial = n;
            m.ratio = n * ((1.0 + stiffness * n * n) / (1.0 + stiffness)).sqrt();
            m.under = 1.0 / m.ratio;
            let f = hz * m.ratio;
            if f >= rate * 0.46 || f > if slap || acoustic { 14000.0 } else { 10000.0 } {
                break;
            }
            m.sensor = if acoustic {
                1.0
            } else {
                v.pickup.sensitivity(n, pickup_position, length_ratio)
            };
            m.target = m.sensor;
            let shape = blur((TAU * 0.5 * n * pos).sin(), 0.012);
            let response = 1.0 / (1.0 + (f / cutoff).powi(2));
            // Every partial finds its own way out through the neck and bridge.
            let own = (0.32 * quirk(character, i as u32)).exp();
            let short = if fret > 0.0 { hz / 1000.0 } else { 0.0 };
            let edge = n * std::f32::consts::PI * 0.036 * length_ratio;
            m.loss = (still + rub * f / (1.0 + f / 9000.0) + 1.5 * short * short)
                * own
                * if fretless {
                    1.4
                } else {
                    1.0
                }
                // The palm rests next to the bridge: it holds the high partials,
                // which move there, much more than the low ones.
                + mute * (13.0 + 82.0 * edge.min(1.57).sin().powi(2))
                + if dead { 60.0 + 0.03 * f } else { 0.0 };
            m.node = node.map_or(0.0, |node| {
                node.weight * (std::f32::consts::PI * n / node.part).sin().powi(2)
            });
            m.radius = (-(m.loss + m.node) / rate).exp();
            // The pick never leaves exactly the same corner in the string.
            let uneven = 1.0 + (0.05 + 0.012 * n).min(0.3) * quirk(seed, 977 + i as u32);
            m.y = -gain * way * shape * response * uneven / (n * (pos * (1.0 - pos)).sqrt());
            m.x = 0.0;
            m.tune(v.step);
            v.count += 1;
        }
        // Each partial vibrates in two planes with slightly different pitch and
        // loss. The pair beats slowly and decays in two stages, as real strings do.
        if !dead {
            let pairs = v.count.min(8).min(MODES - v.count);
            for i in 0..pairs {
                let mut twin = v.modes[i];
                let own = quirk(character, 131 + i as u32);
                let beat = (0.35 + 0.22 * (i as f32) + 0.2 * spread_beat) * (1.0 + 0.5 * own);
                let share = 0.24 + 0.12 * own;
                twin.twin = true;
                twin.ratio += beat / hz.max(20.0);
                twin.loss *= if acoustic { 0.35 } else { 0.6 };
                twin.radius = (-(twin.loss + twin.node) / rate).exp();
                twin.y *= share;
                twin.tune(v.step);
                v.modes[i].y *= 1.0 - share;
                v.modes[v.count] = twin;
                v.count += 1;
            }
        }
        // The pick takes half of the vibration with it, or all of it when the
        // finger has moved to another fret. That half dies away under the new
        // note instead of stopping dead.
        let share = if kept { 0.5 } else { 1.0 };
        let fade = (-85.0 / rate).exp();
        v.tail_count = before.count.min(TAIL);
        for (tail, old) in v.tail.iter_mut().zip(&before.modes[..v.tail_count]) {
            *tail = *old;
            tail.x *= share * before.level * before.contact;
            tail.y *= share * before.level * before.contact;
            tail.real *= fade;
            tail.imag *= fade;
        }
        if kept {
            for old in &before.modes[..before.count] {
                let same = |m: &&mut Mode| m.partial == old.partial && m.twin == old.twin;
                if let Some(m) = v.modes[..v.count].iter_mut().find(same) {
                    m.x += old.x * before.level * (1.0 - share);
                    m.y += old.y * before.level * (1.0 - share);
                }
            }
        }
    }
}
