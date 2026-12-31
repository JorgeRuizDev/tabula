//! A passive bank of open strings driven by the other strings on the same staff.
use super::Guitar;
use std::f32::consts::TAU;

const PARTIALS: usize = 10;
// alphaTab mixes 64 frames at a time. Leave room for several successive input
// blocks before an insert runs, without allocating anything in the audio path.
const QUEUE: usize = 1024;

struct Group {
    rack: usize,
    staff: usize,
    drive: [f32; QUEUE],
    head: usize,
    pending: usize,
}

impl Group {
    fn new(rack: usize, staff: usize) -> Self {
        Self {
            rack,
            staff,
            drive: [0.0; QUEUE],
            head: 0,
            pending: 0,
        }
    }
}

#[derive(Clone, Copy, Default)]
struct Partial {
    x: f32,
    y: f32,
    real: f32,
    imag: f32,
    gain: f32,
}

struct Receiver {
    group: usize,
    modes: [Partial; PARTIALS],
    written: usize,
    held: usize,
    ringing: bool,
}

impl Receiver {
    fn new(rate: f32, hz: f32) -> Self {
        let mut modes = [Partial::default(); PARTIALS];
        let gauge = (110.0 / hz).clamp(0.35, 3.5);
        for (i, mode) in modes.iter_mut().enumerate() {
            let n = (i + 1) as f32;
            let f = hz * n * (1.0 + 0.000049 * gauge * (n * n - 1.0)).sqrt();
            if f >= rate * 0.46 || f > 6000.0 {
                break;
            }
            // A broader bandwidth than a plucked string allows neighboring
            // harmonics to couple even when their inharmonicity differs.
            let loss = 2.8 + 0.005 * f + (f / 1500.0).powi(2);
            let radius = (-loss / rate).exp();
            mode.gain = (1.0 - radius) * 0.58 / n.sqrt();
            let (s, c) = (TAU * f / rate).sin_cos();
            mode.real = c * radius;
            mode.imag = s * radius;
        }
        Self {
            group: 0,
            modes,
            written: 0,
            held: 0,
            ringing: false,
        }
    }

    fn clear(&mut self) {
        self.held = 0;
        self.written = 0;
        self.ringing = false;
        for m in &mut self.modes {
            m.x = 0.0;
            m.y = 0.0;
        }
    }

    fn ring(&mut self, group: &Group, out: &mut [f32], damp: f32, level: &[f32]) {
        self.written = self.written.saturating_sub(out.len());
        if !self.ringing && (group.pending == 0 || self.held >= out.len()) {
            self.held = self.held.saturating_sub(out.len());
            return;
        }
        for (i, dst) in out.iter_mut().enumerate() {
            // A plucked or stopped string cannot resonate at its open pitch.
            // Fade any previous vibration when the player touches it.
            let held = self.held > 0;
            self.held = self.held.saturating_sub(1);
            let drive = if held {
                0.0
            } else {
                group.drive[(group.head + i) % QUEUE]
            };
            let mut sum = 0.0;
            for m in &mut self.modes {
                if m.gain == 0.0 {
                    break;
                }
                let x = m.x * m.real - m.y * m.imag + drive * m.gain;
                let y = m.x * m.imag + m.y * m.real;
                let decay = if held { damp } else { 1.0 };
                m.x = x * decay;
                m.y = y * decay;
                sum += m.x;
            }
            *dst += sum * level[i];
        }
        self.ringing = false;
        for m in &mut self.modes {
            if m.x * m.x + m.y * m.y < 1e-18 {
                m.x = 0.0;
                m.y = 0.0;
            } else {
                self.ringing = true;
            }
        }
    }
}

pub struct Coupling {
    groups: Vec<Group>,
    strings: Vec<Receiver>,
    damp: f32,
    hold: usize,
}

impl Coupling {
    pub fn new(guitar: &Guitar) -> Self {
        let mut groups = Vec::with_capacity(guitar.open.len() + 1);
        groups.push(Group::new(0, 0));
        Self {
            groups,
            strings: guitar
                .open
                .iter()
                .map(|&hz| Receiver::new(guitar.rate, hz))
                .collect(),
            damp: (-650.0 / guitar.rate).exp(),
            hold: (0.055 * guitar.rate) as usize,
        }
    }

    pub fn clear(&mut self) {
        for group in &mut self.groups {
            group.drive.fill(0.0);
            group.head = 0;
            group.pending = 0;
        }
        for string in &mut self.strings {
            string.clear();
        }
    }

    pub fn set_open(&mut self, slot: usize, rate: f32, hz: f32) {
        if let Some(string) = self.strings.get_mut(slot) {
            let group = string.group;
            *string = Receiver::new(rate, hz);
            string.group = group;
        }
    }

    pub fn assign(&mut self, slot: usize, rack: usize, staff: usize) {
        let Some(string) = self.strings.get_mut(slot) else {
            return;
        };
        let group = self
            .groups
            .iter()
            .position(|g| g.rack == rack && g.staff == staff);
        let index = group.unwrap_or_else(|| {
            self.groups.push(Group::new(rack, staff));
            self.groups.len() - 1
        });
        if string.group != index {
            string.clear();
            string.group = index;
        }
    }

    pub fn excite(&mut self, index: usize, samples: &[f32], gain: f32, muted: bool) {
        let Some(string) = self.strings.get_mut(index) else {
            return;
        };
        let group = &mut self.groups[string.group];
        let count = samples.len().min(QUEUE - string.written);
        if !muted {
            group.pending = group.pending.max(string.written + count);
            for (i, &sample) in samples[..count].iter().enumerate() {
                group.drive[(group.head + string.written + i) % QUEUE] += sample * gain;
            }
        }
        string.written += count;
        string.held = string.written + self.hold;
    }

    pub fn process(&mut self, rack: usize, out: &mut [f32], level: &[f32]) {
        for string in &mut self.strings {
            let group = &self.groups[string.group];
            if group.rack == rack {
                string.ring(group, out, self.damp, level);
            }
        }
        for group in &mut self.groups {
            if group.rack == rack {
                group.pending = group.pending.saturating_sub(out.len());
                for _ in 0..out.len() {
                    group.drive[group.head] = 0.0;
                    group.head = (group.head + 1) % QUEUE;
                }
            }
        }
    }
}
