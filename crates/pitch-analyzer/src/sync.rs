//! Finds where a recording plays each beat of a tab, from a few short pieces of it.
//!
//! 1. Chroma of each piece against the whole tab, at several tempos: a handful of candidate places.
//! 2. The most likely sequence of places, as a performance only moves forward at a similar tempo.
//! 3. Around each place, the path of the beats that best explains the written notes and hits.

use crate::math::{exp2, log2, sin_cos};
use core::f32::consts::PI;

/// Something written that starts at a time of the tab, in seconds.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default)]
pub struct Event {
    pub start: f32,
    pub end: f32,
    /// Negative for percussion.
    pub midi: f32,
    pub weight: f32,
}

/// A piece of the recording.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default)]
pub struct Probe {
    /// Where it starts in the recording, in seconds.
    pub time: f32,
    /// Its samples inside the audio.
    pub from: f32,
    pub len: f32,
}

#[repr(C)]
#[derive(Clone, Copy, Debug)]
pub struct Beat {
    /// Seconds in the recording. NaN when no piece has it.
    pub time: f32,
    /// 0 to 1: how much better this place is than any other nearby or in the rest of the tab.
    pub confidence: f32,
}

impl Beat {
    pub const NONE: Beat = Beat { time: f32::NAN, confidence: 0.0 };
}

/// Fine frames per second.
const FPS: f32 = 100.0;
/// Fine frames in a coarse one.
const COARSE: usize = 20;
/// Tab rows per second in the coarse search.
const TAB_FPS: f32 = 10.0;
const LOW: usize = 28;
const PITCHES: usize = 80;
/// Harmonics that tell a note, in semitones, and their weight in the chroma of the tab.
const HARMONICS: [(usize, f32); 3] = [(0, 1.0), (12, 0.6), (19, 0.35)];
/// Tab seconds per second of the recording.
const TEMPOS: [f32; 9] = [0.85, 0.885, 0.922, 0.96, 1.0, 1.042, 1.085, 1.13, 1.177];
const CANDIDATES: usize = 8;
/// Two places this close, in seconds, are the same.
const SAME: f32 = 1.5;
/// Farthest a beat can be from the coarse place, in frames.
const REACH: usize = 120;
const OFFSETS: usize = 2 * REACH + 1;
/// Fastest change of the offset between two beats, in frames.
const STEP: usize = 12;
/// Beats at each side that decide the confidence of one.
const AROUND: usize = 4;
/// A gap in the tab (a piece that is cut or repeated) costs no more than this.
const CUT: f32 = 0.3;
const TUNINGS: usize = 20;
/// Similarity with the wrong song or the wrong place, and with the right one. Measured on real and made up songs.
const WRONG: f32 = 0.22;
const RIGHT: f32 = 0.32;
/// The spectrum sees an attack this late, in seconds.
const LATE: f32 = 0.008;

fn round(x: f32) -> isize {
    (if x < 0.0 { x - 0.5 } else { x + 0.5 }) as isize
}

fn frames(probe: &Probe, sample_rate: f32) -> usize {
    (probe.len / sample_rate * FPS) as usize
}

fn fft_size(sample_rate: f32) -> usize {
    ((sample_rate * 0.17) as usize).next_power_of_two()
}

struct Sizes {
    fft: usize,
    levels: usize,
    flux: usize,
    coarse: usize,
    tab: usize,
    places: usize,
    beats: usize,
}

fn sizes(sample_rate: f32, probes: &[Probe], events: &[Event], beats: usize) -> Sizes {
    let count: usize = probes.iter().map(|p| frames(p, sample_rate)).sum();
    let end = events.iter().fold(0.0f32, |end, e| end.max(e.end.min(e.start + 30.0)));
    Sizes {
        fft: fft_size(sample_rate) * 4,
        // One more row for each piece: they are running sums
        levels: (count + probes.len()) * PITCHES,
        flux: count,
        coarse: count / COARSE * 12 + 12,
        tab: ((end * TAB_FPS) as usize + 2) * 13,
        places: probes.len() * CANDIDATES * 6,
        beats: beats * OFFSETS * 2 + beats,
    }
}

/// Length of the scratch memory for [`sync`].
pub fn scratch_size(sample_rate: f32, probes: &[Probe], events: &[Event], beats: usize) -> usize {
    let s = sizes(sample_rate, probes, events, beats);
    s.fft + s.levels + s.flux + s.coarse + s.tab + s.places + s.beats
}

/// Whether the pieces are inside the audio and the lists are in order.
fn is_valid(samples: usize, sample_rate: f32, probes: &[Probe], events: &[Event], beats: &[f32]) -> bool {
    let fits = |p: &Probe| p.time.is_finite() && p.from >= 0.0 && p.len >= 0.0 && p.from + p.len <= samples as f32;
    let sound = |e: &Event| e.start >= 0.0 && e.end >= e.start && e.end < 36_000.0 && e.midi.is_finite() && e.weight >= 0.0;
    (8000.0..=192_000.0).contains(&sample_rate) && probes.iter().all(fits) && events.iter().all(sound) && events.windows(2).all(|w| w[0].start <= w[1].start) && beats.windows(2).all(|w| w[0] < w[1])
}

/// Fills one [`Beat`] for each time of `beats`, in seconds of the tab like the events. Both in order.
/// Returns the tuning of the recording in cents over the tab, which can be some semitones away.
pub fn sync(pcm: &[f32], sample_rate: f32, probes: &[Probe], events: &[Event], beats: &[f32], out: &mut [Beat], scratch: &mut [f32]) -> f32 {
    out.fill(Beat::NONE);
    if !is_valid(pcm.len(), sample_rate, probes, events, beats) || probes.is_empty() || events.is_empty() {
        return f32::NAN;
    }
    scratch.fill(0.0);
    let s = sizes(sample_rate, probes, events, beats.len());
    let (fft, rest) = scratch.split_at_mut(s.fft);
    let (levels, rest) = rest.split_at_mut(s.levels);
    let (flux, rest) = rest.split_at_mut(s.flux);
    let (coarse, rest) = rest.split_at_mut(s.coarse);
    let (tab, rest) = rest.split_at_mut(s.tab);
    let (places, work) = rest.split_at_mut(s.places);

    let mut spectrum = Spectrum::new(fft, pcm, sample_rate);
    let tuning = find_tuning(&mut spectrum, probes);
    let (mut row, mut frame, mut coarse_rows) = (0, 0, 0);
    for probe in probes {
        let n = frames(probe, sample_rate);
        let rows = &mut levels[row * PITCHES..(row + n + 1) * PITCHES];
        spectrum.levels(probe, n, tuning, &mut rows[PITCHES..]);
        coarse_rows += fold(&rows[PITCHES..], &mut coarse[coarse_rows * 12..]);
        accumulate(rows, n);
        attacks(pcm, probe, sample_rate, &mut flux[frame..frame + n]);
        row += n + 1;
        frame += n;
    }
    center(&mut coarse[..coarse_rows * 12]);
    let (tab, energy) = tab.split_at_mut(s.tab / 13 * 12);
    write_chroma(events, tab, energy);

    let shift = find_places(coarse, tab, energy, probes, sample_rate, places);
    choose_places(probes, places);

    (row, frame) = (0, 0);
    for (i, probe) in probes.iter().enumerate() {
        let n = frames(probe, sample_rate);
        let place = Place::read(&places[i * CANDIDATES * 6..]);
        let piece = Piece { time: probe.time, frames: n, sums: &levels[row * PITCHES..(row + n + 1) * PITCHES], flux: &flux[frame..frame + n], place, shift };
        piece.follow(events, beats, out, work);
        row += n + 1;
        frame += n;
    }
    tuning + 100.0 * shift as f32
}

/// Power spectrum of two frames at a time.
struct Spectrum<'a> {
    pcm: &'a [f32],
    sample_rate: f32,
    size: usize,
    /// Cosine and sine of each angle, up to half a turn
    turns: &'a mut [f32],
    re: &'a mut [f32],
    im: &'a mut [f32],
    /// Power under which there is only noise
    floor: f32,
}

impl<'a> Spectrum<'a> {
    fn new(memory: &'a mut [f32], pcm: &'a [f32], sample_rate: f32) -> Self {
        let size = memory.len() / 4;
        let (turns, rest) = memory.split_at_mut(size * 2);
        let (re, im) = rest.split_at_mut(size);
        for i in 0..size / 2 {
            let (sin, cos) = sin_cos(2.0 * PI * i as f32 / size as f32);
            turns[2 * i] = cos;
            turns[2 * i + 1] = sin;
        }
        let mean = pcm.iter().map(|x| x * x).sum::<f32>() / pcm.len().max(1) as f32;
        let scale = size as f32 / 4.0;
        Spectrum { pcm, sample_rate, size, turns, re, im, floor: mean * scale * scale * 1e-4 + 1e-20 }
    }

    /// Transforms the frames centered in two samples of a piece.
    fn load(&mut self, probe: &Probe, a: f32, b: f32) {
        let n = self.size;
        let half = n as isize / 2;
        let (from, len) = (probe.from as isize, probe.len as isize);
        let at = |i: isize| if (0..len).contains(&i) { self.pcm.get((from + i) as usize).copied().unwrap_or(0.0) } else { 0.0 };
        let (a, b) = (a as isize - half, b as isize - half);
        for i in 0..n {
            // Hann window, from the same table
            let turn = if i < n / 2 { self.turns[2 * i] } else { -self.turns[2 * (i - n / 2)] };
            let w = 0.5 - 0.5 * turn;
            let j = i.reverse_bits() >> (usize::BITS - n.trailing_zeros());
            self.re[j] = w * at(a + i as isize);
            self.im[j] = w * at(b + i as isize);
        }
        let mut half = 1;
        while half < n {
            let stride = n / (2 * half);
            for start in (0..n).step_by(2 * half) {
                for k in 0..half {
                    let (c, s) = (self.turns[2 * k * stride], self.turns[2 * k * stride + 1]);
                    let (i, j) = (start + k, start + k + half);
                    let x = self.re[j] * c + self.im[j] * s;
                    let y = self.im[j] * c - self.re[j] * s;
                    self.re[j] = self.re[i] - x;
                    self.im[j] = self.im[i] - y;
                    self.re[i] += x;
                    self.im[i] += y;
                }
            }
            half *= 2;
        }
    }

    /// Power of the first and second frames in a bin.
    fn power(&self, bin: usize) -> [f32; 2] {
        let (r, i) = (self.re[bin], self.im[bin]);
        let (r2, i2) = (self.re[self.size - bin], self.im[self.size - bin]);
        let square = |x: f32, y: f32| 0.25 * (x * x + y * y);
        [square(r + r2, i - i2), square(i + i2, r - r2)]
    }

    /// Level of every pitch in each frame, in octaves of amplitude over the average of the frame.
    fn levels(&mut self, probe: &Probe, frames: usize, tuning: f32, out: &mut [f32]) {
        let hop = self.sample_rate / FPS;
        for f in (0..frames).step_by(2) {
            self.load(probe, f as f32 * hop, (f + 1) as f32 * hop);
            for p in 0..PITCHES {
                let bin = 440.0 * exp2(((LOW + p) as f32 - 69.0 + tuning / 100.0) / 12.0) * self.size as f32 / self.sample_rate;
                let last = self.size / 2 - 1;
                let (low, high) = ((bin * 0.98 + 0.5) as usize, (bin * 1.02 + 0.5) as usize);
                let mut most = [0.0f32; 2];
                for bin in low.min(last)..=high.min(last) {
                    let power = self.power(bin);
                    most = [most[0].max(power[0]), most[1].max(power[1])];
                }
                for k in 0..2.min(frames - f) {
                    out[(f + k) * PITCHES + p] = 0.5 * log2(most[k] + self.floor);
                }
            }
        }
        for row in out[..frames * PITCHES].chunks_exact_mut(PITCHES) {
            let mean = row.iter().sum::<f32>() / PITCHES as f32;
            row.iter_mut().for_each(|x| *x -= mean);
        }
    }
}

/// Cents between the recording and A = 440 Hz, from -50 to 50: where most of its peaks are.
fn find_tuning(spectrum: &mut Spectrum, probes: &[Probe]) -> f32 {
    let mut votes = [0.0f32; TUNINGS];
    let width = spectrum.sample_rate / spectrum.size as f32;
    for probe in probes {
        let step = spectrum.sample_rate * 0.25;
        let mut at = step;
        while at + step < probe.len {
            spectrum.load(probe, at, at + step);
            for bin in (200.0 / width) as usize..(2000.0 / width) as usize {
                let around = [spectrum.power(bin - 1), spectrum.power(bin), spectrum.power(bin + 1)];
                for k in 0..2 {
                    let [a, b, c] = [around[0][k], around[1][k], around[2][k]];
                    if b > a && b > c && b > 30.0 * spectrum.floor {
                        let [a, b, c] = [log2(a + 1e-20), log2(b), log2(c + 1e-20)];
                        let peak = bin as f32 + 0.5 * (a - c) / (a - 2.0 * b + c);
                        let semitones = 12.0 * log2(peak * width / 440.0) + 120.0;
                        let part = semitones - (semitones as usize) as f32;
                        votes[(part * TUNINGS as f32) as usize % TUNINGS] += 1.0;
                    }
                }
            }
            at += 2.0 * step;
        }
    }
    let smooth = |i: usize| (0..5).map(|d| votes[(i + TUNINGS + d - 2) % TUNINGS] * [1.0, 2.0, 3.0, 2.0, 1.0][d]).sum::<f32>();
    let best = (0..TUNINGS).fold(0, |best, i| if smooth(i) > smooth(best) { i } else { best });
    let cents = (best as f32 + 0.5) * 100.0 / TUNINGS as f32;
    if cents > 50.0 {
        cents - 100.0
    } else {
        cents
    }
}

/// Chroma of the audio, a row for every [`COARSE`] frames. Returns the rows.
fn fold(levels: &[f32], out: &mut [f32]) -> usize {
    let mut count = 0;
    for (rows, out) in levels.chunks_exact(COARSE * PITCHES).zip(out.chunks_exact_mut(12)) {
        for (i, level) in rows.iter().enumerate() {
            out[(LOW + i % PITCHES) % 12] += level.max(0.0);
        }
        normalize(out);
        count += 1;
    }
    count
}

fn normalize(row: &mut [f32]) {
    let most = row.iter().fold(0.0f32, |most, x| most.max(*x));
    if most > 0.0 {
        row.iter_mut().for_each(|x| *x /= most);
    }
}

/// Removes what all the rows share: the key of the song says nothing of the place. Silent rows stay empty.
fn center(rows: &mut [f32]) {
    let mut mean = [0.0f32; 12];
    let mut count = 0.0f32;
    for row in rows.chunks_exact(12).filter(|row| row.iter().any(|x| *x > 0.0)) {
        mean.iter_mut().zip(row).for_each(|(m, x)| *m += x);
        count += 1.0;
    }
    for row in rows.chunks_exact_mut(12).filter(|row| row.iter().any(|x| *x > 0.0)) {
        row.iter_mut().zip(&mean).for_each(|(x, m)| *x -= m / count);
        let rest = row.iter().sum::<f32>() / 12.0;
        row.iter_mut().for_each(|x| *x -= rest);
    }
}

/// Chroma that the tab should have, a row every tenth of a second.
fn write_chroma(events: &[Event], tab: &mut [f32], energy: &mut [f32]) {
    let rows = tab.len() / 12;
    for e in events.iter().filter(|e| e.midi >= 0.0) {
        let first = (e.start * TAB_FPS) as usize;
        let last = ((e.end * TAB_FPS) as usize).max(first + 1).min(rows);
        for row in first..last {
            // Plucked strings fade
            let level = e.weight / (1.0 + 0.15 * (row - first) as f32);
            for (semitones, share) in HARMONICS {
                tab[row * 12 + (round(e.midi) as usize + semitones) % 12] += level * share;
            }
        }
    }
    tab.chunks_exact_mut(12).for_each(normalize);
    center(tab);
    for (row, e) in tab.chunks_exact(12).zip(energy) {
        *e = row.iter().map(|x| x * x).sum();
    }
}

/// Turns the levels into running sums of what stands out over the average of each pitch.
/// The first row is zero.
fn accumulate(rows: &mut [f32], frames: usize) {
    for p in 0..PITCHES {
        let mean = (1..=frames).map(|f| rows[f * PITCHES + p]).sum::<f32>() / frames.max(1) as f32;
        let mut sum = 0.0;
        for f in 1..=frames {
            let at = f * PITCHES + p;
            sum += (rows[at] - mean).clamp(-3.0, 4.0);
            rows[at] = sum;
        }
    }
}

/// How suddenly the high sounds grow in each frame. About 1 in a clear hit.
fn attacks(pcm: &[f32], probe: &Probe, sample_rate: f32, out: &mut [f32]) {
    let hop = sample_rate / FPS;
    let audio = &pcm[probe.from as usize..(probe.from + probe.len) as usize];
    let mut before = [0.0f32; 4];
    let mut mean = 0.0;
    let mut floor = 0.0;
    for x in audio.windows(2) {
        floor += (x[1] - x[0]) * (x[1] - x[0]);
    }
    floor = floor / audio.len().max(1) as f32 * hop * 1e-2 + 1e-12;
    for f in 0..out.len() {
        // A frame is centered in its time, like those of the spectrum
        let from = ((f as f32 - 0.5) * hop).max(0.0) as usize;
        let to = (((f as f32 + 0.5) * hop) as usize).min(audio.len());
        let energy: f32 = audio[from.min(to)..to].windows(2).map(|x| (x[1] - x[0]) * (x[1] - x[0])).sum();
        let level = 0.5 * log2(energy + floor);
        let rise = level - before.iter().sum::<f32>() / 4.0;
        out[f] = if f < 4 { 0.0 } else { rise.max(0.0) };
        mean += out[f];
        before[f % 4] = level;
    }
    mean = (mean / out.len().max(1) as f32).max(0.05);
    out.iter_mut().for_each(|x| *x = (*x / (6.0 * mean)).min(1.5));
}

/// A place of the tab for a piece.
#[derive(Clone, Copy)]
struct Place {
    /// Tab time when the piece starts
    at: f32,
    tempo: f32,
    score: f32,
    /// Best sequence that ends here, and that starts here
    until: f32,
    since: f32,
    /// How much worse is the best sequence that goes through another place
    margin: f32,
}

impl Place {
    fn read(m: &[f32]) -> Place {
        Place { at: m[0], tempo: m[1], score: m[2], until: m[3], since: m[4], margin: m[5] }
    }

    fn write(self, m: &mut [f32]) {
        m[..6].copy_from_slice(&[self.at, self.tempo, self.score, self.until, self.since, self.margin]);
    }
}

/// Similarity of a piece with a place of the tab, from -1 to 1.
fn similarity(rows: &[f32], tab: &[f32], energy: &[f32], first: isize, tempo: f32, shift: usize) -> f32 {
    let (mut product, mut ours, mut theirs) = (0.0, 0.0, 0.0);
    for (i, row) in rows.chunks_exact(12).enumerate() {
        let own: f32 = row.iter().map(|x| x * x).sum();
        ours += own;
        // The middle of the coarse frame
        let at = first + round((i as f32 + 0.5) * COARSE as f32 / FPS * TAB_FPS * tempo);
        if at < 0 || at as usize >= energy.len() {
            continue;
        }
        let at = at as usize;
        theirs += energy[at];
        let written = &tab[at * 12..at * 12 + 12];
        for k in 0..12 {
            product += row[(k + shift) % 12] * written[k];
        }
    }
    // The square root of the product, without a square root
    let size = ours * theirs;
    if size > 1e-6 {
        product * exp2(-0.5 * log2(size))
    } else {
        0.0
    }
}

/// Writes the best places of each piece. Returns how many semitones higher the recording is.
fn find_places(coarse: &[f32], tab: &[f32], energy: &[f32], probes: &[Probe], sample_rate: f32, places: &mut [f32]) -> isize {
    let rows = |i: usize| {
        let from: usize = probes[..i].iter().map(|p| frames(p, sample_rate) / COARSE).sum();
        &coarse[from * 12..(from + frames(&probes[i], sample_rate) / COARSE) * 12]
    };
    let range = |rows: &[f32]| {
        let half = (rows.len() / 12) as isize;
        // Half of the piece can be before the tab starts or after it ends
        (-half, energy.len() as isize - half)
    };
    let mut best = (f32::MIN, 0);
    for shift in [0, 1, -1, 2, -2, 3, -3] {
        let mut total = 0.0;
        for i in 0..probes.len() {
            let (from, to) = range(rows(i));
            total += (from..to).step_by(2).fold(0.0f32, |most, at| most.max(similarity(rows(i), tab, energy, at, 1.0, (shift + 12) as usize % 12)));
        }
        // Another tuning than the written one has to be clearly better
        let total = total - if shift == 0 { 0.0 } else { 0.05 * probes.len() as f32 };
        if total > best.0 {
            best = (total, shift);
        }
    }
    let shift = best.1;
    for i in 0..probes.len() {
        let mine = &mut places[i * CANDIDATES * 6..(i + 1) * CANDIDATES * 6];
        let mut list = [Place { at: 0.0, tempo: 1.0, score: -1.0, until: 0.0, since: 0.0, margin: 0.0 }; CANDIDATES];
        let (from, to) = range(rows(i));
        let middle = rows(i).len() as f32 / 12.0 * COARSE as f32 / FPS / 2.0;
        for tempo in TEMPOS {
            for at in from..to {
                let score = similarity(rows(i), tab, energy, at, tempo, (shift + 12) as usize % 12);
                if score <= list[CANDIDATES - 1].score {
                    continue;
                }
                let place = Place { at: at as f32 / TAB_FPS, tempo, score, ..list[0] };
                // The same place keeps only its best tempo
                let near = |p: &Place| (p.at + middle * p.tempo - place.at - middle * tempo).abs() < SAME;
                match list.iter().position(|p| p.score >= 0.0 && near(p)) {
                    Some(same) if list[same].score >= score => continue,
                    Some(same) => list[same] = place,
                    None => list[CANDIDATES - 1] = place,
                }
                let mut k = list.iter().position(|p| p.at == place.at && p.tempo == tempo).unwrap_or(0);
                while k > 0 && list[k].score > list[k - 1].score {
                    list.swap(k, k - 1);
                    k -= 1;
                }
            }
        }
        for (k, place) in list.iter().enumerate() {
            place.write(&mut mine[k * 6..]);
        }
    }
    shift
}

/// What it costs to go from a place to that of the next piece.
fn change(a: &Place, b: &Place, seconds: f32) -> f32 {
    let ratio = (b.at - a.at) / seconds.max(0.1);
    if ratio < 0.1 {
        return CUT;
    }
    let steady = (log2(ratio) - 0.5 * (log2(a.tempo) + log2(b.tempo))).abs();
    (1.5 * (steady - 0.04).max(0.0) + 0.3 * log2(ratio).abs()).min(CUT)
}

/// Leaves first in each piece the place of the most likely sequence.
fn choose_places(probes: &[Probe], places: &mut [f32]) {
    let slot = |i: usize, k: usize| (i * CANDIDATES + k) * 6;
    let n = probes.len();
    for i in 0..n {
        for k in 0..CANDIDATES {
            let mut place = Place::read(&places[slot(i, k)..]);
            let own = place.score - 0.2 * log2(place.tempo).abs();
            let mut before = 0.0f32;
            if i > 0 {
                before = f32::MIN;
                for j in 0..CANDIDATES {
                    let other = Place::read(&places[slot(i - 1, j)..]);
                    before = before.max(other.until - change(&other, &place, probes[i].time - probes[i - 1].time));
                }
            }
            place.until = own + before;
            place.write(&mut places[slot(i, k)..]);
        }
    }
    for i in (0..n).rev() {
        for k in 0..CANDIDATES {
            let mut place = Place::read(&places[slot(i, k)..]);
            let mut after = 0.0f32;
            if i + 1 < n {
                after = f32::MIN;
                for j in 0..CANDIDATES {
                    let other = Place::read(&places[slot(i + 1, j)..]);
                    let own = other.score - 0.2 * log2(other.tempo).abs();
                    after = after.max(other.since + own - change(&place, &other, probes[i + 1].time - probes[i].time));
                }
            }
            place.since = after;
            place.write(&mut places[slot(i, k)..]);
        }
        let total = |p: &Place| p.until + p.since;
        let mut best = 0;
        for k in 1..CANDIDATES {
            if total(&Place::read(&places[slot(i, k)..])) > total(&Place::read(&places[slot(i, best)..])) {
                best = k;
            }
        }
        let mut place = Place::read(&places[slot(i, best)..]);
        let mut margin = f32::MAX;
        for k in (0..CANDIDATES).filter(|k| *k != best) {
            margin = margin.min(total(&place) - total(&Place::read(&places[slot(i, k)..])));
        }
        place.margin = margin;
        for k in 0..6 {
            places.swap(slot(i, 0) + k, slot(i, best) + k);
        }
        place.write(&mut places[slot(i, 0)..]);
    }
}

/// A piece in its place.
struct Piece<'a> {
    time: f32,
    frames: usize,
    sums: &'a [f32],
    flux: &'a [f32],
    place: Place,
    shift: isize,
}

impl Piece<'_> {
    fn mean(&self, pitch: usize, from: usize, to: usize) -> f32 {
        (self.sums[to * PITCHES + pitch] - self.sums[from * PITCHES + pitch]) / (to - from) as f32
    }

    /// How much it seems that the event starts in a frame.
    fn evidence(&self, e: &Event, at: isize) -> f32 {
        if at < 12 || at as usize + 6 > self.frames {
            return 0.0;
        }
        let at = at as usize;
        let hit = self.flux[at];
        if e.midi < 0.0 {
            return hit;
        }
        let end = (at + (((e.end - e.start) / self.place.tempo * FPS) as usize).clamp(6, 50)).min(self.frames);
        let (mut on, mut before, mut count) = (0.0, 0.0, 0.0);
        for (semitones, _) in HARMONICS {
            let pitch = round(e.midi) + self.shift + semitones as isize - LOW as isize;
            if (0..PITCHES as isize).contains(&pitch) {
                on += self.mean(pitch as usize, at, end);
                before += self.mean(pitch as usize, at - 10, at);
                count += 1.0;
            }
        }
        if count == 0.0 {
            return 0.0;
        }
        let (on, before) = (on / count, before / count);
        0.5 * on + 0.5 * (on - before).clamp(-1.0, 2.0) + 0.3 * hit
    }

    /// Follows the beats inside the piece.
    fn follow(&self, events: &[Event], beats: &[f32], out: &mut [Beat], work: &mut [f32]) {
        let end = self.place.at + self.frames as f32 / FPS * self.place.tempo;
        let first = beats.partition_point(|b| *b < self.place.at);
        let last = beats.partition_point(|b| *b < end);
        let n = last - first;
        if n < 2 {
            return;
        }
        let (scores, work) = work.split_at_mut(n * OFFSETS);
        let (paths, chosen) = work.split_at_mut(n * OFFSETS);
        scores.fill(0.0);
        let frame = |t: f32| (t - self.place.at) / self.place.tempo * FPS;
        for i in 0..n {
            let row = &mut scores[i * OFFSETS..(i + 1) * OFFSETS];
            let until = beats.get(first + i + 1).copied().unwrap_or(f32::MAX);
            let from = events.partition_point(|e| e.start < beats[first + i] - 0.001);
            let mut weight = 0.0;
            for e in events[from..].iter().take_while(|e| e.start < until - 0.001) {
                weight += e.weight;
                let at = round(frame(e.start)) - REACH as isize;
                for (o, score) in row.iter_mut().enumerate() {
                    *score += e.weight * self.evidence(e, at + o as isize);
                }
            }
            // Many notes at once are not that many proofs
            let share = 1.0 / (1.0 + 0.5 * weight);
            row.iter_mut().for_each(|x| *x *= share);
        }

        let mut best = [0.0f32; OFFSETS];
        best.copy_from_slice(&scores[..OFFSETS]);
        for i in 1..n {
            let seconds = beats[first + i] - beats[first + i - 1];
            let cost = 0.012 / (1.0 + 3.0 * seconds);
            let mut next = [f32::MIN; OFFSETS];
            for (o, next) in next.iter_mut().enumerate() {
                for from in o.saturating_sub(STEP)..=(o + STEP).min(OFFSETS - 1) {
                    let step = o as f32 - from as f32;
                    let total = best[from] - cost * step * step;
                    if total > *next {
                        *next = total;
                        paths[i * OFFSETS + o] = from as f32;
                    }
                }
                *next += scores[i * OFFSETS + o];
            }
            best = next;
        }
        let mut o = (0..OFFSETS).fold(0, |most, o| if best[o] > best[most] { o } else { most });
        for i in (0..n).rev() {
            chosen[i] = o as f32;
            o = paths[i * OFFSETS + o] as usize;
        }

        let trust = (self.place.margin / 0.05).clamp(0.0, 1.0) * ((self.place.score - WRONG) / (RIGHT - WRONG)).clamp(0.0, 1.0);
        for i in 0..n {
            let at = frame(beats[first + i]) + chosen[i] - REACH as f32;
            // Nothing is known of what starts at the edges
            if at < 15.0 || at + 20.0 > self.frames as f32 {
                continue;
            }
            let (from, to) = (i.saturating_sub(AROUND), (i + AROUND + 1).min(n));
            let total = |d: isize| {
                (from..to)
                    .map(|j| {
                        let o = chosen[j] as isize + d;
                        if (0..OFFSETS as isize).contains(&o) {
                            scores[j * OFFSETS + o as usize]
                        } else {
                            0.0
                        }
                    })
                    .sum::<f32>()
            };
            let here = total(0);
            let (mut other, mut mean) = (f32::MIN, 0.0);
            for d in -80..=80 {
                let there = total(d);
                mean += there / 161.0;
                if d.abs() > 9 {
                    other = other.max(there);
                }
            }
            let clear = if here > mean { (2.0 * (here - other) / (here - mean)).clamp(0.0, 1.0) } else { 0.0 };
            let beat = Beat { time: self.time + at / FPS - LATE, confidence: clear * trust };
            // Two pieces can share a beat
            if out[first + i].time.is_nan() || beat.confidence > out[first + i].confidence {
                out[first + i] = beat;
            }
        }
    }
}
