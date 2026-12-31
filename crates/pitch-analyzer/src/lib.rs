//! Measures how notes that are already known from a tab were really played: bends, vibrato, tremolo.
//!
//! The tab only says where to look. Everything is measured without trusting its bends, and the
//! differences are reported in [`Report::flags`].

#![cfg_attr(target_arch = "wasm32", no_std)]
// Most loops walk several curves at once.
#![allow(clippy::needless_range_loop)]

mod math;
mod sync;
mod track;
#[cfg(target_arch = "wasm32")]
mod wasm;
mod wobble;

use math::log2;
pub use sync::{scratch_size, sync, Beat, Event, Probe};
use wobble::{Limits, Wobble};

/// Seconds between two points of a curve.
pub const HOP_S: f32 = 0.005;

/// How far from its written position a note is looked for, in seconds.
const TIMING: f32 = 0.12;
/// Longer notes are rejected, so a broken one cannot ask for endless memory. In seconds.
const LONGEST: f32 = 30.0;
/// Audio needed around the first and last frame, in seconds. Fits two and a half periods of a low B.
const MARGIN: f32 = 0.1;
/// Smallest pitch movement that counts as a bend, in cents.
const MIN_BEND: f32 = 40.0;
/// Largest difference with the tab that is still the same bend. Half a semitone is 50.
const TOLERANCE: f32 = 60.0;
/// A change this big between two frames is another note, not a bend.
const JUMP: f32 = 70.0;
/// Fastest change of a continuous pitch, in cents per frame. A whole tone in 50 ms peaks at 31.
const MAX_STEP: f32 = 35.0;
const MIN_CONFIDENCE: f32 = 0.7;

/// Bits of [`Note::techniques`].
pub const VIBRATO: u32 = 1;
pub const TREMOLO: u32 = 2;

/// Bits of [`Report::flags`].
pub mod flags {
    /// Too noisy, too short or not found. The measurements should not be used.
    pub const UNRELIABLE: u32 = 1;
    /// No attack found near the written start (legato), so the written time is used.
    pub const NO_ATTACK: u32 = 1 << 1;
    /// The pitch jumps in the middle: a hammer-on, a fretted slide or another instrument.
    pub const JUMPS: u32 = 1 << 2;
    /// Steady, but at another pitch than the written one.
    pub const OTHER_PITCH: u32 = 1 << 3;
    /// Written bend, but the pitch does not move.
    pub const BEND_MISSING: u32 = 1 << 4;
    /// The pitch bends, but nothing is written.
    pub const BEND_UNWRITTEN: u32 = 1 << 5;
    /// Bends to another height than the written one.
    pub const BEND_HEIGHT: u32 = 1 << 6;
    /// Starts or ends at another height than the written one, e.g. an unwritten release.
    pub const BEND_SHAPE: u32 = 1 << 7;
    pub const VIBRATO_MISSING: u32 = 1 << 8;
    pub const VIBRATO_UNWRITTEN: u32 = 1 << 9;
    pub const TREMOLO_MISSING: u32 = 1 << 10;
}

/// A note as written in the tab. Only `f32`s, so JavaScript can fill it with a `Float32Array`.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default)]
pub struct Note {
    /// Seconds in the audio.
    pub start: f32,
    pub end: f32,
    /// The fretted note, before any bend.
    pub midi: f32,
    /// Written bend in cents over `midi`: first, farthest and last point. All zero without a bend.
    pub bend_start: f32,
    pub bend_peak: f32,
    pub bend_end: f32,
    /// [`VIBRATO`] | [`TREMOLO`]
    pub techniques: f32,
}

/// A note as played. Times are seconds in the audio, pitches are cents over the written note once the
/// tuning of the recording is discounted. What was not found is NaN.
#[repr(C)]
#[derive(Clone, Copy, Debug)]
pub struct Report {
    /// See [`flags`].
    pub flags: f32,
    /// 0 to 1: how much of the note is one continuous line.
    pub confidence: f32,
    pub start: f32,
    pub end: f32,
    /// Pitch at the start, farthest from the written note, and at the end, all without the vibrato.
    pub start_cents: f32,
    pub peak_cents: f32,
    pub end_cents: f32,
    /// From 10 % to 90 % of the way to the peak, and back.
    pub bend_from: f32,
    pub bend_to: f32,
    pub release_from: f32,
    pub release_to: f32,
    pub vibrato_start: f32,
    pub vibrato_hz: f32,
    /// To each side of the center.
    pub vibrato_cents: f32,
    pub tremolo_hz: f32,
    /// To each side of the center.
    pub tremolo_db: f32,
    /// Share of each cycle in which the level rises: near 0.5 for a volume tremolo, much less when the
    /// note is picked again every time.
    pub tremolo_rise: f32,
    /// Points of this note in the curve. The first one is at `start`, then one every [`HOP_S`].
    pub curve_from: f32,
    pub curve_len: f32,
}

impl Report {
    const EMPTY: Report = Report {
        flags: flags::UNRELIABLE as f32,
        confidence: 0.0,
        start: f32::NAN,
        end: f32::NAN,
        start_cents: f32::NAN,
        peak_cents: f32::NAN,
        end_cents: f32::NAN,
        bend_from: f32::NAN,
        bend_to: f32::NAN,
        release_from: f32::NAN,
        release_to: f32::NAN,
        vibrato_start: f32::NAN,
        vibrato_hz: f32::NAN,
        vibrato_cents: f32::NAN,
        tremolo_hz: f32::NAN,
        tremolo_db: f32::NAN,
        tremolo_rise: f32::NAN,
        curve_from: 0.0,
        curve_len: 0.0,
    };

    pub fn has(&self, flag: u32) -> bool {
        self.flags as u32 & flag != 0
    }
}

fn frames(note: &Note) -> usize {
    ((note.end - note.start).clamp(0.0, LONGEST) / HOP_S + TIMING / HOP_S) as usize + 1
}

/// Sizes that [`analyze`] needs for its `curve` and `scratch`.
pub fn buffer_sizes(notes: &[Note], sr: f32) -> (usize, usize) {
    let mut curve = 0;
    let mut longest = 0;
    for note in notes {
        curve += frames(note);
        longest = longest.max(frames(note));
    }
    let samples = ((longest as f32 * HOP_S + 2.0 * MARGIN) * sr) as usize + 2;
    (curve, samples + longest * (3 + track::SCRATCH_PER_FRAME))
}

/// Measures every note. `reports` needs one element per note; see [`buffer_sizes`] for the others.
///
/// `tuning` is how many cents the recording is above A = 440 Hz, or NaN to find out from the notes
/// without techniques. Returns the tuning used and the points written to `curve`.
pub fn analyze(pcm: &[f32], sr: f32, notes: &[Note], tuning: f32, reports: &mut [Report], curve: &mut [f32], scratch: &mut [f32]) -> (f32, usize) {
    let tuning = if tuning.is_nan() { find_tuning(pcm, sr, notes, curve, scratch) } else { tuning };
    let mut used = 0;
    for (note, report) in notes.iter().zip(reports) {
        *report = measure(pcm, sr, note, tuning, &mut curve[used..], scratch);
        report.curve_from = used as f32;
        used += report.curve_len as usize;
    }
    (tuning, used)
}

/// Median pitch of the plain notes. The median ignores the few that are written wrong.
fn find_tuning(pcm: &[f32], sr: f32, notes: &[Note], curve: &mut [f32], scratch: &mut [f32]) -> f32 {
    let mut found = [0.0f32; 48];
    let mut n = 0;
    for note in notes {
        if n == found.len() {
            break;
        }
        if note.techniques != 0.0 || note.bend_peak != 0.0 || note.end - note.start < 0.15 {
            continue;
        }
        let r = measure(pcm, sr, note, 0.0, curve, scratch);
        if !r.has(flags::UNRELIABLE | flags::JUMPS | flags::BEND_UNWRITTEN) {
            found[n] = r.start_cents;
            n += 1;
        }
    }
    // With fewer notes a single wrong one could move everything.
    if n < 5 {
        0.0
    } else {
        median(&mut found[..n])
    }
}

fn median(v: &mut [f32]) -> f32 {
    for i in 1..v.len() {
        let mut j = i;
        while j > 0 && v[j - 1] > v[j] {
            v.swap(j - 1, j);
            j -= 1;
        }
    }
    v[v.len() / 2]
}

/// Median of the first voiced points.
fn settle<'a>(values: impl Iterator<Item = &'a f32>) -> f32 {
    let mut buf = [0.0f32; 8];
    let mut n = 0;
    for v in values.filter(|v| !v.is_nan()).take(buf.len()) {
        buf[n] = *v;
        n += 1;
    }
    if n == 0 {
        f32::NAN
    } else {
        median(&mut buf[..n])
    }
}

/// Whether the pitch changes at once and stays there. A few misread points do not count.
fn is_jump(cents: &[f32], i: usize) -> bool {
    let before = settle(cents[i.saturating_sub(4)..i].iter());
    let after = settle(cents[i..(i + 4).min(cents.len())].iter());
    (cents[i] - cents[i - 1]).abs() > JUMP && (after - before).abs() > JUMP
}

/// Erases the short pieces that are not connected to the rest: an echo or another instrument that was
/// louder for a moment.
fn drop_strays(curve: &mut [f32]) {
    let shortest = (curve.len() / 8).clamp(6, 20);
    let (mut from, mut points, mut last) = (0, 0, f32::NAN);
    for i in 0..=curve.len() {
        let v = if i < curve.len() { curve[i] } else { f32::INFINITY };
        if v.is_nan() {
            continue;
        }
        if (v - last).abs() > JUMP {
            if points < shortest {
                curve[from..i].fill(f32::NAN);
            }
            (from, points) = (i, 0);
        }
        points += 1;
        last = v;
    }
}

fn measure(pcm: &[f32], sr: f32, note: &Note, tuning: f32, curve: &mut [f32], scratch: &mut [f32]) -> Report {
    let mut out = Report::EMPTY;
    let duration = note.end - note.start;
    let t0 = (note.start - TIMING).max(0.0);
    let audio_end = pcm.len() as f32 / sr;
    // Also false for NaN
    if !(duration > 0.0 && duration <= LONGEST && note.end <= audio_end + TIMING && t0 < audio_end) {
        return out;
    }
    let n = (((note.end.min(audio_end) - t0) / HOP_S) as usize).min(frames(note));
    let index = |t: f32| (((t - t0) / HOP_S + 0.5) as usize).min(n);

    // --- Pitch and level of the whole search area ---
    let first = ((t0 - MARGIN).max(0.0) * sr) as usize;
    let last = (((note.end + MARGIN) * sr) as usize).min(pcm.len());
    let (audio, rest) = scratch.split_at_mut(last - first);
    audio.copy_from_slice(&pcm[first..last]);
    let (cents, rest) = rest.split_at_mut(n);
    let (level, rest) = rest.split_at_mut(n);
    let (trend, rest) = rest.split_at_mut(n);
    track::track(audio, sr, t0 * sr - first as f32, note.midi + tuning / 100.0, cents, level, rest);

    // --- Where the note really starts and ends ---
    let slack = TIMING.min(duration / 3.0);
    let (a, b) = (index(note.start - slack), index(note.start + slack));
    let loudest = level.iter().fold(1e-9f32, |m, v| m.max(*v));
    let (mut from, mut rise) = (index(note.start), 0.25 * loudest);
    let mut attack = false;
    for i in a..b {
        let r = level[(i + 2).min(n - 1)] - level[i.saturating_sub(2)];
        if r > rise {
            (from, rise, attack) = (i, r, true);
        }
    }
    for i in from.max(a).max(1)..b {
        if is_jump(cents, i) {
            from = i;
            attack = true;
        }
    }
    let mut to = n;
    for i in index(note.end - slack).max(from + 1)..n {
        // The next note came early
        if is_jump(cents, i) {
            to = i;
            break;
        }
    }
    // The curve only starts and ends where there is a pitch.
    while from < to && cents[from].is_nan() {
        from += 1;
    }
    while from < to && cents[to - 1].is_nan() {
        to -= 1;
    }
    let len = to - from;
    out.start = t0 + from as f32 * HOP_S;
    out.end = t0 + to as f32 * HOP_S;
    out.curve_len = len as f32;
    curve[..len].copy_from_slice(&cents[from..to]);
    if len < 12 {
        return out;
    }
    let (level, trend) = (&mut level[from..to], &mut trend[..len]);
    let curve = &mut curve[..len];
    drop_strays(curve);
    let time = |i: usize| out.start + i as f32 * HOP_S;

    let mut found = 0;
    if !attack {
        found |= flags::NO_ATTACK;
    }
    if (1..len).any(|i| is_jump(curve, i)) {
        found |= flags::JUMPS;
    }
    // Median of three drops isolated misreadings
    for i in 0..len {
        let (l, r) = (curve[i.saturating_sub(1)], curve[(i + 1).min(len - 1)]);
        let v = curve[i];
        trend[i] = if v.is_nan() || l.is_nan() || r.is_nan() { v } else { v.max(l.min(r)).min(l.max(r)) };
    }
    // Other instruments make every reading less clear, but only a real note draws a continuous line.
    let smooth = (1..len).filter(|&i| (trend[i] - trend[i - 1]).abs() < MAX_STEP).count();
    out.confidence = smooth as f32 / (len - 1) as f32;
    if out.confidence < MIN_CONFIDENCE {
        out.flags = (found | flags::UNRELIABLE) as f32;
        return out;
    }

    // --- Vibrato ---
    let vibrato = Wobble::find(trend, &Limits { min_swing: 8.0, max_swing: 250.0, min_half: 7, max_half: 34, min_cycle: 18 });
    if let Some(w) = &vibrato {
        w.remove_from(trend);
        out.vibrato_start = time(w.first());
        out.vibrato_hz = 1.0 / (w.cycle() * HOP_S);
        out.vibrato_cents = w.amplitude();
    }

    // --- Bend ---
    let trend = &*trend;
    // The attack itself is out of tune, so skip two frames
    let start = settle(trend[2..].iter());
    let end = settle(trend.iter().rev());
    let mut peak = 0;
    for i in 1..len {
        if trend[peak].is_nan() || trend[i].abs() > trend[peak].abs() {
            peak = i;
        }
    }
    let top = settle(trend[peak.saturating_sub(4).min(len - 9)..].iter().take(9));
    let bends = (top - start).abs() >= MIN_BEND;
    let releases = (top - end).abs() >= MIN_BEND;
    (out.start_cents, out.peak_cents, out.end_cents) = (start, top, end);
    // How far along the way from `base` to the peak
    let progress = |i: usize, base: f32| (trend[i] - base) / (top - base);
    if bends {
        let hi = (0..len).find(|&i| progress(i, start) >= 0.9).unwrap_or(peak);
        let lo = (0..hi).rev().find(|&i| progress(i, start) <= 0.1).unwrap_or(0);
        (out.bend_from, out.bend_to) = (time(lo), time(hi));
    }
    if releases {
        let hi = (0..len).rev().find(|&i| progress(i, end) >= 0.9).unwrap_or(peak);
        let lo = (hi..len).find(|&i| progress(i, end) <= 0.1).unwrap_or(len - 1);
        (out.release_from, out.release_to) = (time(hi), time(lo));
    }

    // --- Tremolo ---
    for v in level.iter_mut() {
        *v = 6.0206 * log2(v.max(1e-9));
    }
    if let Some(w) = Wobble::find(level, &Limits { min_swing: 2.0, max_swing: 40.0, min_half: 2, max_half: 40, min_cycle: 9 }) {
        out.tremolo_hz = 1.0 / (w.cycle() * HOP_S);
        out.tremolo_db = w.amplitude();
        out.tremolo_rise = w.rising();
    }

    // --- What differs from the tab ---
    let written = note.bend_start != 0.0 || note.bend_peak != 0.0 || note.bend_end != 0.0;
    let differs = |a: f32, b: f32| (a - b).abs() > TOLERANCE;
    if bends || releases {
        if !written {
            found |= flags::BEND_UNWRITTEN;
        } else {
            if differs(top, note.bend_peak) {
                found |= flags::BEND_HEIGHT;
            }
            if differs(start, note.bend_start) || differs(end, note.bend_end) {
                found |= flags::BEND_SHAPE;
            }
        }
    } else if written && !differs(top, note.bend_peak) {
        // Held at the written height all along. Right for a held bend, not for one that has to move.
        if differs(start, note.bend_start) || differs(end, note.bend_end) {
            found |= flags::BEND_SHAPE;
        }
    } else {
        if written {
            found |= flags::BEND_MISSING;
        }
        if top.abs() > TOLERANCE {
            found |= flags::OTHER_PITCH;
        }
    }
    let techniques = note.techniques as u32;
    match (techniques & VIBRATO != 0, vibrato.is_some()) {
        (true, false) => found |= flags::VIBRATO_MISSING,
        (false, true) => found |= flags::VIBRATO_UNWRITTEN,
        _ => {}
    }
    if techniques & TREMOLO != 0 && out.tremolo_hz.is_nan() {
        found |= flags::TREMOLO_MISSING;
    }
    out.flags = found as f32;
    out
}
