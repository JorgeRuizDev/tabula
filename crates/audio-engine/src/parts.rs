//! The pieces a string is made of: its modes, the coil of the pickup, the pluck, the node
//! where a finger stops it and the scrape of the pick along a wound string.
use super::*;

/// Enough for the low E of a bass to reach past 4 kHz.
pub(crate) const MODES: usize = 112;
pub(crate) const TAIL: usize = 32;
#[derive(Default, Clone, Copy)]
pub(crate) struct Mode {
    // Complex amplitude contains phase as well as velocity. Retuning only changes the rotation.
    pub(crate) x: f32,
    pub(crate) y: f32,
    pub(crate) real: f32,
    pub(crate) imag: f32,
    pub(crate) ratio: f32,
    /// Amplitude decay without anyone touching the string, in nepers per second.
    pub(crate) loss: f32,
    /// The same, added by a finger, hand or pick that rests on it.
    pub(crate) grip: f32,
    /// And by the finger that touches the node of a harmonic.
    pub(crate) node: f32,
    pub(crate) radius: f32,
    pub(crate) twin: bool,
    /// From velocity to displacement: one over the ratio.
    pub(crate) under: f32,
    pub(crate) partial: f32,
    pub(crate) sensor: f32,
    pub(crate) target: f32,
}

impl Mode {
    pub(crate) fn tune(&mut self, step: f32) {
        let w = step * self.ratio;
        if w > 0.94 * TAU * 0.5 {
            self.x = 0.0;
            self.y = 0.0;
        }
        let (s, c) = w.sin_cos();
        self.real = c * self.radius;
        self.imag = s * self.radius;
    }
}

/// Who touches a sounding string, and so how it goes quiet.
#[derive(Clone, Copy, PartialEq)]
pub enum Touch {
    /// The palm and the fingers stop it.
    Hand,
    /// The fretting finger loosens and leaves while the music goes on elsewhere.
    Lift,
    /// The finger stays down: an arpeggio runs into itself.
    Ring,
    /// The pick rests on the string just before the next stroke.
    Pick,
}

/// A two-pole low-pass: the coil against the capacitance of the cable.
#[derive(Clone, Copy, Default)]
pub(crate) struct Coil {
    pub(crate) b: f32,
    pub(crate) a1: f32,
    pub(crate) a2: f32,
    pub(crate) z1: f32,
    pub(crate) z2: f32,
}

impl Coil {
    pub(crate) fn tune(&mut self, rate: f32, hz: f32, q: f32) {
        let (sin, cos) = (TAU * hz.min(rate * 0.4) / rate).sin_cos();
        let alpha = sin / (2.0 * q);
        let a0 = 1.0 + alpha;
        self.b = (1.0 - cos) * 0.5 / a0;
        self.a1 = -2.0 * cos / a0;
        self.a2 = (1.0 - alpha) / a0;
    }

    pub(crate) fn run(&mut self, x: f32) -> f32 {
        let y = self.b * x + self.z1;
        self.z1 = 2.0 * self.b * x - self.a1 * y + self.z2;
        self.z2 = self.b * x - self.a2 * y;
        y
    }
}

/// A stroke whose pick has already landed on the string.
#[derive(Clone, Copy)]
pub(crate) struct Pluck {
    pub(crate) hz: f32,
    pub(crate) fret: f32,
    pub(crate) pick: Pick,
    pub(crate) seed: u32,
    pub(crate) program: u8,
    /// The note ended before the string was even released.
    pub(crate) cut: Option<Touch>,
}

/// The ends of a real string give a little and it turns as it swings, so no
/// partial has a perfect node at the pickup or under the pick.
pub(crate) fn blur(x: f32, floor: f32) -> f32 {
    (x * x + floor).sqrt().copysign(x)
}

/// A finger that touches the string at one of its nodes. Everything that moves
/// there dies, and the partials that stand still are the harmonic.
#[derive(Clone, Copy)]
pub(crate) struct Node {
    /// The string is touched at one part in so many.
    pub(crate) part: f32,
    /// How firmly, in nepers per second, and for how long.
    pub(crate) weight: f32,
    pub(crate) seconds: f32,
    /// Where the pick strikes, and its force against a plain note.
    pub(crate) place: f32,
    pub(crate) force: f32,
}

impl Node {
    /// The kind and the interval above the string travel with the technique.
    pub(crate) fn of(technique: u32, program: u8) -> Option<Self> {
        let (kind, semitones) = ((technique >> 8) & 7, (technique >> 12) & 63);
        let is_plain = kind == 0 && (program == 31 || technique & 4 != 0);
        let part = if is_plain {
            2.0
        } else {
            (semitones as f32 / 12.0).exp2().round()
        };
        if part < 2.0 || (kind == 0 && !is_plain) {
            return None;
        }
        // Midway between two nodes, the pick drives the harmonic the most
        let between = 0.5 / part;
        let (weight, seconds, place, force) = match kind {
            // The thumb brushes the string as the pick leaves it: the root is still there
            3 => (1500.0, 0.0019, between, 1.3 * part.sqrt()),
            5 => (900.0, 0.0018, between, part.sqrt()),
            // The other hand hits the string over the node
            4 => (800.0, 0.022, 0.2_f32.min(between), 0.75 * part.sqrt()),
            2 | 6 => (800.0, 0.028, between, part.sqrt()),
            _ => (800.0, 0.04, 0.16_f32.min(between), 0.9 * part.sqrt()),
        };
        Some(Self {
            part,
            weight,
            seconds,
            place,
            force,
        })
    }
}

/// Skin or nail along the string. Over a wound one, each turn of the winding
/// is a tooth, so the noise has a pitch that follows the speed of the hand.
#[derive(Clone, Copy, Default)]
pub(crate) struct Scrape {
    pub(crate) left: usize,
    pub(crate) level: f32,
    pub(crate) target: f32,
    pub(crate) tune: f32,
    pub(crate) damp: f32,
    pub(crate) low: f32,
    pub(crate) band: f32,
}

impl Scrape {
    pub(crate) fn next(&mut self, noise: f32) -> f32 {
        if self.left == 0 {
            self.target = 0.0;
        } else {
            self.left -= 1;
        }
        self.level += (self.target - self.level) * 0.004;
        self.low += self.tune * self.band;
        let high = noise - self.low - self.damp * self.band;
        self.band += self.tune * high;
        self.band * self.level
    }

    pub(crate) fn is_heard(&self) -> bool {
        self.left > 0 || self.level > 1e-6
    }
}

/// Force of a fret against the string in a slide, next to the pick.
pub(crate) const KNOCK: f32 = 0.135;

/// A fixed number in -1..1 for each combination, so a string keeps its character.
pub(crate) fn quirk(a: u32, b: u32) -> f32 {
    let mut h = a.wrapping_mul(0x9e37_79b1) ^ b.wrapping_mul(0x85eb_ca77);
    h ^= h >> 15;
    h = h.wrapping_mul(0xc2b2_ae3d);
    h ^= h >> 13;
    h = h.wrapping_mul(0x27d4_eb2f);
    h ^= h >> 16;
    h as f32 / u32::MAX as f32 * 2.0 - 1.0
}

#[derive(Clone, Copy)]
pub(crate) struct Pickup {
    pub(crate) kind: u32,
    pub(crate) blend: f32,
}

impl Default for Pickup {
    fn default() -> Self {
        Self {
            kind: 0,
            blend: 0.5,
        }
    }
}

impl Pickup {
    pub(crate) fn sensitivity(self, n: f32, position: f32, scale: f32) -> f32 {
        let response = |center: f32| {
            let center = (center * scale).min(0.96);
            let angle = std::f32::consts::PI * n;
            let width = if self.kind == 2 { 0.021 } else { 0.009 };
            let aperture = angle * width * scale;
            let coil = blur((angle * center).sin(), 0.035) * aperture.sin() / aperture;
            // Reverse polarity and reverse winding cancel common-mode noise.
            // The string signals add, with a notch from the coil separation.
            if self.kind == 2 {
                coil * (angle * 0.026 * scale).cos() * 1.15
            } else {
                coil
            }
        };
        if self.kind == 0 && self.blend == 0.5 {
            return response(position);
        }
        let bridge = response(0.075);
        let neck = response(0.235);
        bridge + (neck - bridge) * self.blend
    }
}
