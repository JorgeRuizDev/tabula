//! Plucked string sounds with a known pitch curve, to know the real error of every measurement.

use pitch_analyzer::{analyze, buffer_sizes, flags::*, Note, Report, HOP_S, TREMOLO, VIBRATO};
use std::f32::consts::{PI, TAU};

const SR: f32 = 44100.0;
/// Where the note under test starts.
const AT: f32 = 0.5;

struct Sound {
    midi: f32,
    from: f32,
    to: f32,
    /// Cents and gain, given the seconds since the start of the note.
    cents: Box<dyn Fn(f32) -> f32>,
    gain: Box<dyn Fn(f32) -> f32>,
    /// 0 is clean.
    distortion: f32,
}

fn sound(midi: f32, from: f32, to: f32, cents: impl Fn(f32) -> f32 + 'static) -> Sound {
    Sound { midi, from, to, cents: Box::new(cents), gain: Box::new(|_| 1.0), distortion: 0.0 }
}

fn render(seconds: f32, sounds: &[Sound]) -> Vec<f32> {
    let mut out = vec![0.0; (seconds * SR) as usize];
    for s in sounds {
        let mut phase = 0.0f64;
        for i in (s.from * SR) as usize..((s.to * SR) as usize).min(out.len()) {
            let t = i as f32 / SR - s.from;
            let hz = 440.0 * 2f64.powf((s.midi as f64 - 69.0) / 12.0 + (s.cents)(t) as f64 / 1200.0);
            phase = (phase + hz / SR as f64) % 1.0;
            let mut v = 0.0;
            for h in 1..=12 {
                if hz as f32 * (h as f32) < SR * 0.45 {
                    // Upper harmonics fade sooner, like in a real string
                    v += (phase as f32 * TAU * h as f32 + h as f32).sin() / h as f32 * (-t * 0.4 * h as f32).exp();
                }
            }
            if s.distortion > 0.0 {
                v = (v * s.distortion).tanh();
            }
            let fade = (t / 0.003).min(1.0) * ((s.to - s.from - t) / 0.005).clamp(0.0, 1.0);
            out[i] += 0.3 * v * fade * (s.gain)(t);
        }
    }
    out
}

fn add_noise(pcm: &mut [f32], amount: f32) {
    let mut seed = 1u32;
    for v in pcm {
        seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
        *v += amount * (seed as f32 / u32::MAX as f32 * 2.0 - 1.0);
    }
}

fn run_all(pcm: &[f32], notes: &[Note], tuning: f32) -> (f32, Vec<Report>, Vec<f32>) {
    let (c, s) = buffer_sizes(notes, SR);
    let (mut curve, mut scratch) = (vec![0.0; c], vec![0.0; s]);
    let empty = analyze(&[], SR, &[], 0.0, &mut [], &mut [], &mut []);
    assert_eq!(empty, (0.0, 0));
    let mut reports = vec![unsafe { std::mem::zeroed() }; notes.len()];
    let (tuning, used) = analyze(pcm, SR, notes, tuning, &mut reports, &mut curve, &mut scratch);
    curve.truncate(used);
    (tuning, reports, curve)
}

fn run(pcm: &[f32], note: Note) -> (Report, Vec<f32>) {
    let (_, r, c) = run_all(pcm, &[note], 0.0);
    println!("{:?}", r[0]);
    (r[0], c)
}

fn note(midi: f32, seconds: f32) -> Note {
    Note { start: AT, end: AT + seconds, midi, ..Note::default() }
}

fn bend(midi: f32, seconds: f32, start: f32, peak: f32, end: f32) -> Note {
    Note { bend_start: start, bend_peak: peak, bend_end: end, ..note(midi, seconds) }
}

/// Smooth step from 0 to 1 between `a` and `b`.
fn ramp(t: f32, a: f32, b: f32) -> f32 {
    0.5 - 0.5 * (((t - a) / (b - a)).clamp(0.0, 1.0) * PI).cos()
}

#[track_caller]
fn close(what: &str, got: f32, want: f32, tolerance: f32) {
    assert!((got - want).abs() <= tolerance, "{what}: got {got}, want {want} ± {tolerance}");
}

/// Everything except the flags that only describe the attack.
fn issues(r: &Report) -> u32 {
    r.flags as u32 & !NO_ATTACK
}

#[test]
fn steady_notes_are_exact_over_the_whole_neck() {
    let mut worst = 0.0f32;
    for midi in (40..=88).step_by(3) {
        for off in [-23.0, 0.0, 17.0] {
            let pcm = render(1.5, &[sound(midi as f32, AT, 1.1, move |_| off)]);
            let (r, curve) = run(&pcm, note(midi as f32, 0.6));
            assert_eq!(r.flags, 0.0, "midi {midi}");
            for c in &curve[4..curve.len() - 4] {
                worst = worst.max((c - off).abs());
            }
        }
    }
    println!("worst error of any point: {worst} cents");
    assert!(worst < 2.0, "{worst}");
}

#[test]
fn bend_curve_follows_the_real_one() {
    for (midi, rise) in [(52.0, 0.15), (64.0, 0.08), (76.0, 0.3)] {
        let real = move |t: f32| 200.0 * ramp(t, 0.15, 0.15 + rise);
        let pcm = render(2.0, &[sound(midi, AT, 1.5, real)]);
        let (r, curve) = run(&pcm, bend(midi, 1.0, 0.0, 200.0, 200.0));
        assert_eq!(issues(&r), 0);
        close("start", r.start_cents, 0.0, 3.0);
        close("peak", r.peak_cents, 200.0, 3.0);
        close("end", r.end_cents, 200.0, 3.0);
        // A raised cosine goes from 10 % to 90 % in 59 % of its length
        close("rise", r.bend_to - r.bend_from, 0.59 * rise, 0.015);
        close("middle", (r.bend_to + r.bend_from) / 2.0 - AT, 0.15 + rise / 2.0, 0.01);
        assert!(r.release_from.is_nan());
        let errors: Vec<f32> = curve.iter().enumerate().skip(4).map(|(i, c)| (c - real(r.start + i as f32 * HOP_S - AT)).abs()).filter(|e| !e.is_nan()).collect();
        let mean = errors.iter().sum::<f32>() / errors.len() as f32;
        println!("midi {midi}: mean error {mean} cents");
        assert!(mean < 3.0, "{mean}");
    }
}

#[test]
fn bend_and_release() {
    let pcm = render(2.0, &[sound(67.0, AT, 1.7, |t| 200.0 * (ramp(t, 0.1, 0.25) - ramp(t, 0.7, 0.9)))]);
    let (r, _) = run(&pcm, bend(67.0, 1.2, 0.0, 200.0, 0.0));
    assert_eq!(issues(&r), 0);
    close("peak", r.peak_cents, 200.0, 3.0);
    close("end", r.end_cents, 0.0, 3.0);
    close("release from", r.release_from - AT, 0.74, 0.015);
    close("release to", r.release_to - AT, 0.86, 0.015);
    assert!(r.vibrato_hz.is_nan());
}

#[test]
fn prebend_and_release() {
    let pcm = render(2.0, &[sound(67.0, AT, 1.5, |t| 200.0 * (1.0 - ramp(t, 0.4, 0.6)))]);
    let (r, _) = run(&pcm, bend(67.0, 1.0, 200.0, 200.0, 0.0));
    assert_eq!(issues(&r), 0);
    close("start", r.start_cents, 200.0, 3.0);
    assert!(r.bend_from.is_nan() && r.release_from > 0.0);
}

#[test]
fn whammy_dive() {
    let pcm = render(2.0, &[sound(64.0, AT, 1.5, |t| -200.0 * ramp(t, 0.3, 0.6))]);
    let (r, _) = run(&pcm, bend(64.0, 1.0, 0.0, -200.0, -200.0));
    assert_eq!(issues(&r), 0);
    close("peak", r.peak_cents, -200.0, 3.0);
}

#[test]
fn vibrato_rate_and_depth() {
    for hz in [4.0, 5.5, 7.5] {
        for depth in [12.0, 30.0, 80.0] {
            let pcm = render(2.0, &[sound(69.0, AT, 1.6, move |t| depth * (TAU * hz * t).sin())]);
            let (r, _) = run(&pcm, Note { techniques: VIBRATO as f32, ..note(69.0, 1.1) });
            assert_eq!(issues(&r), 0, "{hz} Hz, {depth} cents");
            close("rate", r.vibrato_hz, hz, 0.03 * hz);
            close("depth", r.vibrato_cents, depth, 1.0 + 0.06 * depth);
            close("center", r.start_cents, 0.0, 5.0 + 0.1 * depth);
        }
    }
}

#[test]
fn vibrato_on_top_of_a_bend() {
    let pcm = render(2.5, &[sound(69.0, AT, 2.0, |t| 200.0 * ramp(t, 0.1, 0.25) + if t > 0.5 { 35.0 * (TAU * 5.5 * (t - 0.5)).sin() } else { 0.0 })]);
    let (r, _) = run(&pcm, Note { techniques: VIBRATO as f32, ..bend(69.0, 1.5, 0.0, 200.0, 200.0) });
    assert_eq!(issues(&r), 0);
    close("peak", r.peak_cents, 200.0, 8.0);
    close("rate", r.vibrato_hz, 5.5, 0.2);
    close("depth", r.vibrato_cents, 35.0, 3.0);
    close("vibrato start", r.vibrato_start - AT, 0.55, 0.06);
    close("rise end", r.bend_to - AT, 0.22, 0.02);
}

#[test]
fn volume_tremolo_and_tremolo_picking_differ() {
    let mut volume = sound(64.0, AT, 1.6, |_| 0.0);
    volume.gain = Box::new(|t| 1.0 + 0.5 * (TAU * 6.0 * t).sin());
    let (r, _) = run(&render(2.0, &[volume]), Note { techniques: TREMOLO as f32, ..note(64.0, 1.1) });
    assert_eq!(issues(&r), 0);
    close("rate", r.tremolo_hz, 6.0, 0.2);
    // 1.5 against 0.5 is 9.5 dB from top to bottom
    close("depth", r.tremolo_db, 4.8, 0.5);
    let volume_rise = r.tremolo_rise;

    let mut picked = sound(64.0, AT, 1.6, |_| 0.0);
    picked.gain = Box::new(|t| (-(t % 0.1) * 14.0).exp());
    let (r, _) = run(&render(2.0, &[picked]), Note { techniques: TREMOLO as f32, ..note(64.0, 1.1) });
    assert_eq!(issues(&r), 0);
    close("rate", r.tremolo_hz, 10.0, 0.3);
    assert!(volume_rise > 0.4 && r.tremolo_rise < 0.25, "{volume_rise} {}", r.tremolo_rise);
}

// ---- Tabs with mistakes ----

#[test]
fn written_bends_never_change_the_measurement() {
    let pcm = render(2.0, &[sound(67.0, AT, 1.5, |t| 100.0 * ramp(t, 0.1, 0.25))]);
    let (right, curve) = run(&pcm, bend(67.0, 1.0, 0.0, 100.0, 100.0));
    assert_eq!(issues(&right), 0);
    for (wrong, flag) in [
        (bend(67.0, 1.0, 0.0, 200.0, 200.0), BEND_HEIGHT),
        (bend(67.0, 1.0, 0.0, 400.0, 0.0), BEND_HEIGHT),
        (bend(67.0, 1.0, 0.0, 100.0, 0.0), BEND_SHAPE),
        (bend(67.0, 1.0, 100.0, 100.0, 100.0), BEND_SHAPE),
        (note(67.0, 1.0), BEND_UNWRITTEN),
    ] {
        let (r, c) = run(&pcm, wrong);
        assert!(r.has(flag), "{wrong:?}");
        assert_eq!(r.peak_cents, right.peak_cents);
        assert_eq!(format!("{c:?}"), format!("{curve:?}"));
    }
}

#[test]
fn bend_written_but_not_played() {
    let pcm = render(2.0, &[sound(67.0, AT, 1.5, |_| 0.0)]);
    let (r, _) = run(&pcm, bend(67.0, 1.0, 0.0, 200.0, 200.0));
    assert_eq!(issues(&r), BEND_MISSING);
}

#[test]
fn bend_written_as_a_fretted_note_and_the_opposite() {
    // The target is fretted, the tab says it is bent
    let pcm = render(2.0, &[sound(69.0, AT, 1.5, |_| 0.0)]);
    let (r, _) = run(&pcm, bend(67.0, 1.0, 0.0, 200.0, 200.0));
    assert_eq!(issues(&r), BEND_SHAPE);
    // Bent from the fret below the written one
    let pcm = render(2.0, &[sound(67.0, AT, 1.5, |t| 200.0 * ramp(t, 0.1, 0.25))]);
    let (r, _) = run(&pcm, note(69.0, 1.0));
    assert!(r.has(BEND_UNWRITTEN));
    close("start", r.start_cents, -200.0, 3.0);
    close("end", r.end_cents, 0.0, 3.0);
}

#[test]
fn wrong_fret() {
    let pcm = render(2.0, &[sound(69.0, AT, 1.5, |_| 0.0)]);
    let (r, _) = run(&pcm, note(67.0, 1.0));
    assert_eq!(issues(&r), OTHER_PITCH);
    close("pitch", r.start_cents, 200.0, 3.0);
}

#[test]
fn vibrato_written_but_not_played_and_the_opposite() {
    let still = render(2.0, &[sound(67.0, AT, 1.5, |_| 0.0)]);
    let (r, _) = run(&still, Note { techniques: VIBRATO as f32, ..note(67.0, 1.0) });
    assert_eq!(issues(&r), VIBRATO_MISSING);
    let moving = render(2.0, &[sound(67.0, AT, 1.5, |t| 25.0 * (TAU * 6.0 * t).sin())]);
    let (r, _) = run(&moving, note(67.0, 1.0));
    assert_eq!(issues(&r), VIBRATO_UNWRITTEN);
}

// ---- Real life ----

#[test]
fn late_and_early_notes_between_neighbours() {
    for shift in [-0.07, 0.0, 0.07] {
        let (a, b) = (AT + shift, 1.1 + shift);
        let pcm = render(2.0, &[sound(69.0, 0.1, a, |_| 0.0), sound(67.0, a, b, |t| 200.0 * ramp(t, 0.1, 0.25)), sound(71.0, b, 1.8, |_| 0.0)]);
        let (r, _) = run(&pcm, bend(67.0, 0.6, 0.0, 200.0, 200.0));
        assert_eq!(issues(&r), 0, "shift {shift}");
        close("start", r.start, a, 0.015);
        close("end", r.end, b.min(1.1), 0.015);
        close("peak", r.peak_cents, 200.0, 4.0);
    }
}

#[test]
fn distortion_noise_and_bass() {
    let mut lead = sound(67.0, AT, 1.7, |t| 200.0 * ramp(t, 0.1, 0.25) + if t > 0.5 { 30.0 * (TAU * 5.5 * (t - 0.5)).sin() } else { 0.0 });
    lead.distortion = 8.0;
    let mut bass = sound(40.0, 0.0, 2.0, |_| 0.0);
    bass.gain = Box::new(|_| 0.7);
    let mut pcm = render(2.0, &[lead, bass]);
    add_noise(&mut pcm, 0.05);
    let (r, _) = run(&pcm, Note { techniques: VIBRATO as f32, ..bend(67.0, 1.2, 0.0, 200.0, 200.0) });
    assert_eq!(issues(&r), 0);
    close("peak", r.peak_cents, 200.0, 10.0);
    close("rate", r.vibrato_hz, 5.5, 0.3);
    close("depth", r.vibrato_cents, 30.0, 5.0);
}

/// Seen in a real song: something louder takes over for a moment in the middle of a bend.
#[test]
fn short_interruptions_do_not_change_the_bend() {
    let mut lead = sound(67.0, AT, 1.7, |t| 200.0 * ramp(t, 0.1, 0.3));
    lead.gain = Box::new(|t| if (0.6..0.65).contains(&t) { 0.0 } else { 1.0 });
    let pcm = render(2.0, &[lead, sound(72.0, AT + 0.6, AT + 0.65, |_| 0.0)]);
    let (r, _) = run(&pcm, bend(67.0, 1.2, 0.0, 200.0, 200.0));
    assert_eq!(issues(&r), 0);
    close("peak", r.peak_cents, 200.0, 3.0);
}

#[test]
fn nothing_to_hear_is_not_a_measurement() {
    let mut noise = vec![0.0; (2.0 * SR) as usize];
    let written = bend(67.0, 1.0, 0.0, 200.0, 200.0);
    assert!(run(&noise, written).0.has(UNRELIABLE));
    add_noise(&mut noise, 0.3);
    assert!(run(&noise, written).0.has(UNRELIABLE));
    // Out of the audio, backwards, or garbage
    for (start, end) in [(5.0, 6.0), (1.0, 0.5), (f32::NAN, 1.0), (1.0, f32::INFINITY), (1.9, 2.0), (-3.0, -2.0)] {
        assert!(run(&noise, Note { start, end, ..written }).0.has(UNRELIABLE), "{start} {end}");
    }
}

#[test]
fn finds_the_tuning_despite_wrong_notes() {
    // Half a step down and a bit, as in many records
    let mut sounds = vec![];
    let mut notes = vec![];
    for i in 0..9 {
        let t = 0.2 + i as f32 * 0.4;
        let midi = 60.0 + (i * 5 % 12) as f32;
        let played = if i == 3 { midi + 2.0 } else { midi };
        sounds.push(sound(played, t, t + 0.35, move |t| -112.0 + if i == 8 { 200.0 * ramp(t, 0.05, 0.2) } else { 0.0 }));
        notes.push(Note { start: t, end: t + 0.35, midi, ..Note::default() });
    }
    notes[8].bend_peak = 200.0;
    notes[8].bend_end = 200.0;
    let (tuning, r, _) = run_all(&render(4.5, &sounds), &notes, f32::NAN);
    close("tuning", tuning, -112.0, 2.0);
    for (i, r) in r.iter().enumerate() {
        assert_eq!(issues(r), if i == 3 { OTHER_PITCH } else { 0 }, "note {i}: {r:?}");
    }
    close("bend", r[8].peak_cents, 200.0, 3.0);
}

/// Not a promise, only shows what a second guitar does: `cargo test two_guitars -- --ignored --nocapture`
#[test]
#[ignore]
fn two_guitars() {
    for volume in [0.1, 0.25, 0.5, 1.0] {
        for other in [60.0, 64.0, 71.0, 72.0] {
            let mut second = sound(other, 0.0, 2.0, |_| 0.0);
            second.gain = Box::new(move |_| volume);
            let pcm = render(2.0, &[sound(67.0, AT, 1.7, |t| 200.0 * ramp(t, 0.1, 0.25)), second]);
            let (_, r, _) = run_all(&pcm, &[bend(67.0, 1.2, 0.0, 200.0, 200.0)], 0.0);
            println!("volume {volume}, midi {other}: peak {:.0}, confidence {:.2}, flags {:#b}", r[0].peak_cents, r[0].confidence, r[0].flags as u32);
        }
    }
}
