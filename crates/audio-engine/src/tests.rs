use super::*;

fn level(g: &mut Guitar, ms: usize) -> f32 {
    let mut out = vec![0.0; 48 * ms];
    g.render(&mut out);
    (out.iter().map(|x| x * x).sum::<f32>() / out.len() as f32).sqrt()
}

#[test]
fn bass_attacks_harmonic_and_pickups_change_the_sound() {
    let render = |program, flags, kind, blend| {
        let mut guitar = Guitar::new(48000.0, &[82.41]);
        guitar.set_technique(0, flags);
        guitar.set_pickup(0, kind, blend);
        guitar.attack(0, 82.41, 0.0, Pick::default(), 1729, program);
        let mut out = [0.0; 2048];
        guitar.render(&mut out);
        assert!(out.iter().all(|x| x.is_finite()));
        assert!(out.iter().any(|x| x.abs() > 0.001));
        out
    };
    let mut bass = Vec::new();
    for program in 32..=37 {
        let voice = render(program, 0, 0, 0.5);
        assert!(!bass.contains(&voice));
        bass.push(voice);
    }
    assert_ne!(render(27, 0, 1, 0.0), render(27, 0, 1, 1.0));
    assert_ne!(render(27, 0, 1, 0.0), render(27, 0, 2, 0.0));
    assert_eq!(render(24, 0, 1, 0.0), render(24, 0, 2, 1.0));
}

#[test]
fn a_new_fret_starts_without_a_step_and_the_old_note_fades_under_it() {
    let mut g = Guitar::new(48000.0, &[82.40689]);
    let mut one = [0.0; 1];
    g.pluck(0, 0.0, Pick::default(), 42);
    let mut last = 0.0;
    let mut widest: f32 = 0.0;
    for i in 0..4800 {
        g.render(&mut one);
        if i > 960 {
            widest = widest.max((one[0] - last).abs());
        }
        last = one[0];
    }
    let silent = Pick {
        strength: 0.02,
        ..Pick::default()
    };
    g.pluck(0, 3.0, silent, 42);
    g.render(&mut one);
    assert!((one[0] - last).abs() <= 1.5 * widest);
    let early = level(&mut g, 5);
    assert!(early > 0.01);
    level(&mut g, 60);
    // Only the new note is left, as if nothing had sounded before
    let mut fresh = Guitar::new(48000.0, &[82.40689]);
    fresh.pluck(0, 3.0, silent, 42);
    level(&mut fresh, 65);
    let (after, alone) = (level(&mut g, 20), level(&mut fresh, 20));
    assert!(
        (after - alone).abs() < early / 50.0,
        "{after} {alone} {early}"
    );
}

#[test]
fn a_strummed_chord_keeps_sounding_until_the_pick_reaches_each_string() {
    let mut g = Guitar::new(48000.0, &[110.0, 146.8, 196.0]);
    let strum = |g: &mut Guitar| {
        for i in 0..3 {
            g.damp(i, Touch::Hand);
            g.set_wait(i, 576 + 150 * i, 96);
            g.pluck(i, 2.0, Pick::default(), 9 + i as u32);
        }
    };
    strum(&mut g);
    level(&mut g, 250);
    let sounding = level(&mut g, 50);
    strum(&mut g);
    let quietest = (0..8).map(|_| level(&mut g, 5)).fold(f32::MAX, f32::min);
    assert!(quietest > 0.5 * sounding, "{quietest} {sounding}");
}

#[test]
fn the_pick_stops_the_string_before_the_next_stroke() {
    let mut g = Guitar::new(48000.0, &[110.0]);
    g.set_wait(0, 576, 576);
    g.pluck(0, 0.0, Pick::default(), 5);
    assert_eq!(level(&mut g, 12), 0.0);
    let sounding = level(&mut g, 200);
    g.set_wait(0, 576, 576);
    g.pluck(0, 2.0, Pick::default(), 6);
    level(&mut g, 9);
    let rest = level(&mut g, 3);
    assert!(rest < 0.3 * sounding && rest > 0.0);
    assert!(level(&mut g, 100) > 0.7 * sounding);
}

#[test]
fn a_note_goes_quiet_according_to_who_touches_it() {
    let after = |touch: Option<Touch>| {
        let mut g = Guitar::new(48000.0, &[196.0]);
        g.pluck(0, 0.0, Pick::default(), 5);
        level(&mut g, 300);
        if let Some(touch) = touch {
            g.damp(0, touch);
        }
        level(&mut g, 60);
        (level(&mut g, 40), level(&mut g, 100))
    };
    let (free, ring, lift, hand) = (
        after(None),
        after(Some(Touch::Ring)),
        after(Some(Touch::Lift)),
        after(Some(Touch::Hand)),
    );
    assert!(free.0 > ring.0 && ring.0 > 2.0 * lift.0 && lift.0 > 4.0 * hand.0);
    assert!(ring.1 > 0.6 * free.1);
    // The hand does stop the string in the end
    let mut g = Guitar::new(48000.0, &[196.0]);
    g.pluck(0, 0.0, Pick::default(), 5);
    level(&mut g, 300);
    g.damp(0, Touch::Hand);
    level(&mut g, 100);
    assert!(!g.is_alive(0));
}

#[test]
fn a_note_that_ends_while_the_pick_rests_does_not_hang() {
    let mut g = Guitar::new(48000.0, &[196.0]);
    g.set_wait(0, 576, 576);
    g.pluck(0, 0.0, Pick::default(), 5);
    g.damp(0, Touch::Hand);
    assert!(g.is_alive(0));
    assert!(level(&mut g, 40) > 0.0);
    level(&mut g, 120);
    assert!(!g.is_alive(0));
}

/// Level of one partial of a string at 110 Hz, some time after the stroke
fn partial(technique: u32, n: f32) -> f32 {
    let mut g = Guitar::new(48000.0, &[110.0]);
    g.set_technique(0, technique);
    g.attack(0, 110.0, 0.0, Pick::default(), 5, 30);
    level(&mut g, 60);
    let mut out = vec![0.0; 9600];
    g.render(&mut out);
    let (mut a, mut b) = (0.0, 0.0);
    for (i, x) in out.iter().enumerate() {
        let window = 1.0 - (TAU * i as f32 / 9600.0).cos();
        let angle = TAU * 110.0 * n * i as f32 / 48000.0;
        a += x * window * angle.cos();
        b += x * window * angle.sin();
    }
    a.hypot(b) / 4800.0
}

#[test]
fn a_harmonic_keeps_just_the_partials_that_stand_still_under_the_finger() {
    for (interval, part) in [(12, 2.0), (19, 3.0), (24, 4.0), (28, 5.0)] {
        let natural = 4 | 1 << 8 | interval << 12;
        let rings = partial(natural, part);
        assert!(rings > 0.002, "{part}: {rings}");
        // The magnet adds a little of their sums and differences, no root
        assert!(partial(natural, 1.0) < 0.02 * rings);
        assert!(partial(natural, part + 1.0) < 0.05 * rings);
    }
}

#[test]
fn a_pinch_squeals_over_its_root() {
    let pinch = 4 | 3 << 8 | 24 << 12;
    let squeal = partial(pinch, 4.0);
    let root = partial(pinch, 1.0);
    assert!(
        squeal > 1.5 * root && root > 0.02 * squeal,
        "{squeal} {root}"
    );
    assert!(squeal > partial(0, 4.0));
}

#[test]
fn a_loud_amplifier_sustains_a_long_note_and_stays_bounded() {
    let after = |feedback: f32, ms: usize| {
        let mut g = Guitar::new(48000.0, &[196.0]);
        g.set_feedback(0, feedback);
        g.pluck(0, 5.0, Pick::default(), 5);
        let first = level(&mut g, 200);
        // In blocks, as in the player
        for _ in 0..ms / 4 {
            level(&mut g, 4);
        }
        level(&mut g, 200) / first
    };
    assert!(after(1.0, 4000) > 4.0 * after(0.0, 4000));
    assert!(after(1.0, 10000) < 1.0);
    // A hand still stops it
    let mut g = Guitar::new(48000.0, &[196.0]);
    g.set_feedback(0, 1.0);
    g.pluck(0, 5.0, Pick::default(), 5);
    for _ in 0..500 {
        level(&mut g, 4);
    }
    g.damp(0, Touch::Hand);
    level(&mut g, 200);
    assert!(level(&mut g, 50) < 1e-4);
}

#[test]
fn a_scrape_is_heard_and_ends() {
    let mut g = Guitar::new(48000.0, &[110.0]);
    let soft = Pick {
        strength: 0.01,
        ..Pick::default()
    };
    g.pluck(0, 0.0, soft, 5);
    level(&mut g, 50);
    let before = level(&mut g, 30);
    g.scrape(0, 1.0, 0.05, 1.0);
    level(&mut g, 10);
    let during = level(&mut g, 30);
    level(&mut g, 60);
    assert!(during > 3.0 * before, "{during} {before}");
    assert!(level(&mut g, 30) < 1.2 * before);
}

#[test]
fn all_frets_survive_extreme_parameters() {
    let mut g = Guitar::new(
        44100.0,
        &[
            329.63, 246.94, 196.0, 146.83, 110.0, 82.41, 61.74, 46.25, 34.65,
        ],
    );
    for fret in 0..=24 {
        for index in 0..g.strings.len() {
            g.pluck(
                index,
                fret as f32,
                Pick {
                    position: 0.035,
                    pickup: 0.24,
                    strength: 1.0,
                    palm: 0.0,
                },
                index as u32,
            );
            g.slide(index, (24 - fret) as f32, 739);
        }
        let mut b = [0.0; 1024];
        g.render(&mut b);
        assert!(b.iter().all(|s| s.is_finite()));
    }
}

/// Level of the note `at` seconds after the stroke, in dB.
fn level_at(program: u8, technique: u32, at: f32) -> f32 {
    let mut g = Guitar::new(48000.0, &[110.0]);
    g.set_technique(0, technique);
    g.attack(0, 110.0, 0.0, Pick::default(), 7, program);
    let mut skipped = vec![0.0; (at * 48000.0) as usize];
    g.render(&mut skipped);
    let mut out = [0.0; 4800];
    g.render(&mut out);
    10.0 * (out.iter().map(|x| x * x).sum::<f32>() / 4800.0).log10()
}

#[test]
fn acoustic_notes_fall_from_the_start_as_in_records() {
    let fall =
        |program, technique| level_at(program, technique, 0.03) - level_at(program, technique, 0.4);
    for (program, technique) in [(24, 0), (25, 0), (25, 1 << 31)] {
        let fall = fall(program, technique);
        assert!((4.0..16.0).contains(&fall), "{program}: {fall}");
    }
    assert!(fall(27, 0) < fall(25, 0));
}
