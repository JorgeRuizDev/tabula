//! Finds the regular up and down of a vibrato (in pitch) or a tremolo (in level).

/// Most turning points looked at in one note.
const MAX_TURNS: usize = 256;

pub struct Limits {
    /// Movements smaller than this are noise.
    pub min_swing: f32,
    pub max_swing: f32,
    /// Frames between two consecutive turning points.
    pub min_half: usize,
    pub max_half: usize,
    /// Frames of a whole cycle.
    pub min_cycle: usize,
}

/// A run of turning points of similar size.
pub struct Wobble {
    turns: [(usize, f32); MAX_TURNS],
    count: usize,
}

impl Wobble {
    pub fn find(curve: &[f32], limits: &Limits) -> Option<Wobble> {
        let mut turns = [(0usize, 0.0f32); MAX_TURNS];
        let n = turning_points(curve, limits.min_swing, &mut turns);
        let (mut best, mut best_len) = (0, 0);
        for a in 0..n {
            let mut mean = 0.0;
            let mut b = a;
            while b + 1 < n {
                let swing = (turns[b + 1].1 - turns[b].1).abs();
                let half = turns[b + 1].0 - turns[b].0;
                let odd_size = b > a && !(0.45 * mean..=2.2 * mean).contains(&swing);
                let too_fast = b > a && turns[b + 1].0 - turns[b - 1].0 < limits.min_cycle;
                if odd_size || too_fast || swing > limits.max_swing || half < limits.min_half || half > limits.max_half {
                    break;
                }
                mean = if b == a { swing } else { 0.5 * (mean + swing) };
                b += 1;
            }
            if b - a + 1 > best_len {
                (best, best_len) = (a, b - a + 1);
            }
        }
        // One and a half cycles. Less could be a bend and its release.
        if best_len < 4 {
            return None;
        }
        turns.copy_within(best..best + best_len, 0);
        Some(Wobble { turns, count: best_len })
    }

    fn turns(&self) -> &[(usize, f32)] {
        &self.turns[..self.count]
    }

    pub fn first(&self) -> usize {
        self.turns[0].0
    }

    /// Mean frames per cycle.
    pub fn cycle(&self) -> f32 {
        2.0 * (self.turns[self.count - 1].0 - self.first()) as f32 / (self.count - 1) as f32
    }

    /// Mean distance from the center to the turning points.
    pub fn amplitude(&self) -> f32 {
        let sum: f32 = self.turns().windows(2).map(|t| (t[1].1 - t[0].1).abs()).sum();
        0.5 * sum / (self.count - 1) as f32
    }

    /// Share of each cycle spent going up. Small when every cycle starts with an attack.
    pub fn rising(&self) -> f32 {
        let (mut up, mut all) = (0, 0);
        // Whole cycles only
        for t in self.turns()[..(self.count - 1) / 2 * 2 + 1].windows(2) {
            let len = t[1].0 - t[0].0;
            all += len;
            if t[1].1 > t[0].1 {
                up += len;
            }
        }
        up as f32 / all as f32
    }

    /// Flattens the wobble, leaving the slower movement it rides on.
    pub fn remove_from(&self, curve: &mut [f32]) {
        let turns = self.turns();
        let mid = |k: usize| 0.5 * (turns[k].1 + turns[k + 1].1);
        let last = self.count - 2;
        for k in 0..=last {
            let (a, b) = (turns[k].0, turns[k + 1].0);
            for i in a..=b {
                // Straight lines between the centers of consecutive swings
                let t = (i - a) as f32 / (b - a) as f32 - 0.5;
                let other = if t < 0.0 { k.saturating_sub(1) } else { (k + 1).min(last) };
                curve[i] = mid(k) + (mid(other) - mid(k)) * t.abs();
            }
        }
        // The unfinished cycles at both ends
        let reach = 1.3 * self.amplitude();
        let near = |v: f32, m: f32| v.is_nan() || (v - m).abs() <= reach;
        let (head, tail) = (mid(0), mid(last));
        for v in curve[..turns[0].0].iter_mut().rev() {
            if !near(*v, head) {
                break;
            }
            *v = head;
        }
        for v in &mut curve[turns[last + 1].0 + 1..] {
            if !near(*v, tail) {
                break;
            }
            *v = tail;
        }
    }
}

/// Alternating highs and lows at least `min_swing` apart. The first and last stretch are left out
/// because they are cut short by the note itself.
fn turning_points(curve: &[f32], min_swing: f32, out: &mut [(usize, f32)]) -> usize {
    let mut n = 0;
    let mut dir = 0;
    let (mut hi, mut lo) = ((0, f32::MIN), (0, f32::MAX));
    for (i, &v) in curve.iter().enumerate() {
        if v.is_nan() {
            continue;
        }
        if v > hi.1 {
            hi = (i, v);
        }
        if v < lo.1 {
            lo = (i, v);
        }
        let turn = if dir >= 0 && hi.1 - v >= min_swing {
            lo = (i, v);
            Some((hi, -1))
        } else if dir <= 0 && v - lo.1 >= min_swing {
            hi = (i, v);
            Some((lo, 1))
        } else {
            None
        };
        if let Some((point, new_dir)) = turn {
            if dir != 0 && n < out.len() {
                out[n] = point;
                n += 1;
            }
            dir = new_dir;
        }
    }
    n
}
