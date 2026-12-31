//! Songs made by hand, whose times are known.

use pitch_analyzer::{scratch_size, sync, Beat, Event, Probe};
use std::f32::consts::TAU;

const RATE: f32 = 22050.0;

struct Random(u32);
impl Random {
    fn next(&mut self) -> f32 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 17;
        self.0 ^= self.0 << 5;
        self.0 as f32 / u32::MAX as f32
    }
    fn below(&mut self, n: usize) -> usize {
        (self.next() * n as f32) as usize % n
    }
}

/// Guitar, bass and drums at 120, with an eighth-note guitar line that never repeats.
fn song(bars: usize, seed: u32) -> (Vec<Event>, Vec<f32>) {
    let mut random = Random(seed);
    let scale = [57.0, 60.0, 62.0, 64.0, 67.0, 69.0, 72.0, 74.0];
    let roots = [33.0, 36.0, 38.0, 40.0, 43.0];
    let mut events = vec![];
    for bar in 0..bars {
        let t = bar as f32 * 2.0;
        let root = roots[random.below(5)];
        events.push(Event { start: t, end: t + 1.9, midi: root, weight: 1.0 });
        for i in 0..8 {
            let start = t + i as f32 * 0.25;
            if random.next() < 0.75 {
                events.push(Event { start, end: start + 0.25, midi: scale[random.below(8)], weight: 1.0 });
            }
            if i % 2 == 0 {
                events.push(Event { start, end: start, midi: -1.0, weight: 0.7 });
            }
        }
    }
    events.sort_by(|a, b| a.start.total_cmp(&b.start));
    let beats = (0..bars * 4).map(|b| b as f32 * 0.5).collect();
    (events, beats)
}

/// Plays the events at the times that `clock` says.
fn play(events: &[Event], seconds: f32, cents: f32, clock: impl Fn(f32) -> f32) -> Vec<f32> {
    let mut pcm = vec![0.0f32; (seconds * RATE) as usize];
    let mut random = Random(99);
    for x in &mut pcm {
        *x = 0.004 * (random.next() - 0.5);
    }
    for e in events {
        let at = clock(e.start);
        let length = if e.midi < 0.0 { 0.08 } else { clock(e.end) - at };
        let hz = 440.0 * ((e.midi - 69.0 + cents / 100.0) / 12.0).exp2();
        for i in 0..(length * RATE) as usize {
            let k = (at * RATE).round() as isize + i as isize;
            let t = i as f32 / RATE;
            if k < 0 || k as usize >= pcm.len() {
                continue;
            }
            pcm[k as usize] += if e.midi < 0.0 {
                0.4 * (random.next() - 0.5) * (-t * 50.0).exp()
            } else {
                let wave: f32 = (1..=5).map(|h| (TAU * hz * h as f32 * t).sin() / h as f32).sum();
                0.12 * wave * (t / 0.004).min(1.0) * (-1.5 * t).exp() * ((length - t) / 0.01).min(1.0)
            };
        }
    }
    pcm
}

/// Cuts pieces out of a recording, as if only they had been captured.
fn pieces(full: &[f32], ranges: &[(f32, f32)]) -> (Vec<f32>, Vec<Probe>) {
    let mut pcm = vec![];
    let mut probes = vec![];
    for (from, seconds) in ranges {
        let (a, n) = ((from * RATE) as usize, (seconds * RATE) as usize);
        probes.push(Probe { time: *from, from: pcm.len() as f32, len: n as f32 });
        pcm.extend_from_slice(&full[a..a + n]);
    }
    (pcm, probes)
}

fn run(pcm: &[f32], probes: &[Probe], events: &[Event], beats: &[f32]) -> (f32, Vec<Beat>) {
    let mut scratch = vec![0.0; scratch_size(RATE, probes, events, beats.len())];
    let mut out = vec![Beat::NONE; beats.len()];
    let tuning = sync(pcm, RATE, probes, events, beats, &mut out, &mut scratch);
    (tuning, out)
}

/// Checks the times and returns the sure beats and their average error.
fn check(beats: &[f32], found: &[Beat], limit: f32, clock: impl Fn(f32) -> f32) -> usize {
    let sure: Vec<_> = beats.iter().zip(found).filter(|(_, f)| f.confidence > 0.5).collect();
    let errors: Vec<f32> = sure.iter().map(|(b, f)| f.time - clock(**b)).collect();
    let mean = errors.iter().sum::<f32>() / errors.len().max(1) as f32;
    let most = errors.iter().fold(0.0f32, |m, e| m.max(e.abs()));
    println!("{} sure of {} found, average {:.1} ms, worst {:.1} ms", sure.len(), found.iter().filter(|f| !f.time.is_nan()).count(), mean * 1e3, most * 1e3);
    assert!(mean.abs() < 0.01 && most < limit, "average {mean}, worst {most}");
    sure.len()
}

#[test]
fn a_steady_song_with_an_unknown_start_and_tuning() {
    let (events, beats) = song(60, 7);
    for (cents, expected) in [(0.0, 0.0), (32.0, 32.0), (-120.0, -120.0)] {
        let clock = |t: f32| 9.37 + t * 1.0;
        let full = play(&events, 135.0, cents, clock);
        let (pcm, probes) = pieces(&full, &[(0.0, 22.0), (105.0, 22.0)]);
        let (tuning, found) = run(&pcm, &probes, &events, &beats);
        assert!((tuning - expected).abs() < 6.0, "{tuning}");
        assert!(check(&beats, &found, 0.03, clock) > 50);
    }
}

#[test]
fn a_song_without_a_click_track() {
    let (events, beats) = song(60, 21);
    // From 6 % slower to 6 % faster and back
    let clock = |t: f32| 4.0 + t + 1.2 * (t / 20.0).sin();
    let full = play(&events, 130.0, 0.0, clock);
    let ranges: Vec<_> = (0..5).map(|i| (i as f32 * 25.0, 22.0)).collect();
    let (pcm, probes) = pieces(&full, &ranges);
    let (_, found) = run(&pcm, &probes, &events, &beats);
    assert!(check(&beats, &found, 0.05, clock) > 150);
}

#[test]
fn a_video_with_a_piece_cut_out() {
    let (events, beats) = song(80, 5);
    let clock = |t: f32| if t < 60.0 { 2.0 + t } else { 2.0 + t - 40.0 };
    let kept: Vec<_> = events.iter().copied().filter(|e| e.start < 60.0 || e.start >= 100.0).collect();
    let full = play(&kept, 125.0, 0.0, clock);
    let (pcm, probes) = pieces(&full, &[(5.0, 22.0), (95.0, 22.0)]);
    let (_, found) = run(&pcm, &probes, &events, &beats);
    assert!(check(&beats, &found, 0.03, clock) > 50);
}

#[test]
fn another_song_is_not_trusted() {
    let (events, beats) = song(60, 7);
    for seed in [1234, 555, 90210] {
        let (other, _) = song(60, seed);
        let full = play(&other, 125.0, 0.0, |t| t + 3.0);
        let (pcm, probes) = pieces(&full, &[(0.0, 22.0), (95.0, 22.0)]);
        let (_, found) = run(&pcm, &probes, &events, &beats);
        let sure = found.iter().filter(|f| f.confidence > 0.5).count();
        println!("{sure} sure");
        assert!(sure < 8, "{sure}");
    }
}

#[test]
fn odd_input_does_not_panic() {
    let (events, beats) = song(4, 7);
    let pcm = vec![0.0; 22050 * 10];
    let probe = |time, from, len| Probe { time, from, len };
    for probes in [vec![], vec![probe(0.0, 0.0, 0.0)], vec![probe(0.0, 0.0, 100.0)], vec![probe(0.0, 0.0, 220500.0)], vec![probe(0.0, 10.0, 220500.0)], vec![probe(f32::NAN, 0.0, 10.0)]] {
        let (_, found) = run(&pcm, &probes, &events, &beats);
        assert!(found.iter().all(|f| f.confidence < 0.5));
        run(&pcm, &probes, &[], &beats);
        run(&pcm, &probes, &events, &[]);
    }
}

/// A real song. `SYNC_SONG` is a folder with `pcm.f32` (mono, 22050 Hz) and `events.f32`, `beats.f32` and `probes.f32`.
#[test]
#[ignore]
fn real_song() {
    let Ok(folder) = std::env::var("SYNC_SONG") else { return };
    let read = |name: &str| -> Vec<f32> { std::fs::read(format!("{folder}/{name}.f32")).unwrap().chunks_exact(4).map(|b| f32::from_le_bytes(b.try_into().unwrap())).collect() };
    let events: Vec<_> = read("events").chunks_exact(4).map(|e| Event { start: e[0], end: e[1], midi: e[2], weight: e[3] }).collect();
    let ranges: Vec<_> = read("probes").chunks_exact(2).map(|p| (p[0], p[1])).collect();
    let beats = read("beats");
    let (pcm, probes) = pieces(&read("pcm"), &ranges);
    let begin = std::time::Instant::now();
    let (tuning, found) = run(&pcm, &probes, &events, &beats);
    println!("tuning {tuning:.0}, {:?}", begin.elapsed());
    for (b, f) in beats.iter().zip(&found).filter(|(_, f)| !f.time.is_nan()) {
        println!("{b:.3} {:.3} {:.2}", f.time, f.confidence);
    }
}
