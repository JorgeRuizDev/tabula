// The sound of guitars and basses (R66): string models inside alphaTab's real synthesizer, their room and their limit.
import { assert, assertAlmostEquals, assertEquals } from "jsr:@std/assert@^1.0.17";
import { articulationsMessage, collectArticulations } from "../../src/audio/articulations.ts";
import { type BusOptions, type Synthesizer, TrackBuses } from "../../src/audio/track-bus.ts";
import type { TrackMix } from "../../src/audio/mixer.ts";

// With this class alphaTab takes Deno for a browser and fails while loading.
delete (globalThis as { Window?: unknown }).Window;
const alphaTab = await import("npm:@coderline/alphatab@1.8.4");
collectArticulations(alphaTab);
const soundFont = await Deno.readFile(new URL("../fixtures/sonivox.sf2", import.meta.url));

const FRAMES = 64;
const RATE = 44100;
const GUITAR = "\\staff{tabs} \\tuning (e4 b3 g3 d3 a2 e2)";
const BASS = "\\staff{tabs} \\tuning (g2 d2 a1 e1)";

/** Plays alphaTex as the worker does. Returns the interleaved stereo of the next seconds. */
function open(tex: string, options: BusOptions = { room: false }, mix?: TrackMix[]) {
    const settings = new alphaTab.Settings();
    const score = alphaTab.importer.ScoreLoader.loadAlphaTex(tex, settings);
    const midi = new alphaTab.midi.MidiFile();
    new alphaTab.midi.MidiFileGenerator(score, settings, new alphaTab.midi.AlphaSynthMidiFileHandler(midi)).generate();
    const event = { on: () => () => {} };
    const output = { sampleRate: RATE, ready: { on: (f: () => void) => f() }, sampleRequest: event, samplesPlayed: event };
    for (const name of ["open", "activate", "play", "pause", "addSamples", "resetSamples", "destroy"]) {
        Object.assign(output, { [name]: () => {} });
    }
    // deno-lint-ignore no-explicit-any
    const player: any = new alphaTab.synth.AlphaSynth(output as any, 500);
    const buses = new TrackBuses(options);
    buses.attach(player.synthesizer as Synthesizer);
    buses.articulations.set(articulationsMessage().notes);
    buses.setMix(mix ?? score.tracks.map(() => ({ level: 1, pan: 0 })));
    player.loadSoundFont(soundFont, false);
    player.loadMidiFile(midi);
    return {
        player,
        buses,
        render(seconds: number) {
            const blocks = Math.round(seconds * RATE / FRAMES);
            const samples = new Float32Array(blocks * FRAMES * 2);
            for (let i = 0; i < blocks; i++) {
                player.sequencer.fillMidiEventQueue();
                player.synthesizer.synthesize(samples, i * FRAMES * 2, FRAMES);
            }
            return samples;
        },
    };
}

const mono = (stereo: Float32Array) => Float32Array.from({ length: stereo.length / 2 }, (_, i) => (stereo[2 * i] + stereo[2 * i + 1]) / 2);
const channel = (stereo: Float32Array, side: 0 | 1) => Float32Array.from({ length: stereo.length / 2 }, (_, i) => stereo[2 * i + side]);
const rms = (samples: Float32Array) => Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);
const peak = (samples: Float32Array) => samples.reduce((most, x) => Math.max(most, Math.abs(x)), 0);
const hzOf = (key: number) => 440 * 2 ** ((key - 69) / 12);

/** Fundamental near the one expected, by autocorrelation */
function pitch(samples: Float32Array, near: number): number {
    const period = RATE / near;
    const n = samples.length - Math.ceil(period * 1.2) - 2;
    const correlate = (lag: number) => {
        let sum = 0;
        for (let i = 0; i < n; i++) {
            sum += samples[i] * samples[i + lag];
        }
        return sum;
    };
    let [best, bestLag] = [-Infinity, 0];
    for (let lag = Math.floor(period * 0.9); lag <= Math.ceil(period * 1.1); lag++) {
        const value = correlate(lag);
        if (value > best) {
            [best, bestLag] = [value, lag];
        }
    }
    const [a, b, c] = [correlate(bestLag - 1), best, correlate(bestLag + 1)];
    return RATE / (bestLag + 0.5 * (a - c) / (a - 2 * b + c));
}

/** Where the energy is, in Hz */
function centroid(samples: Float32Array): number {
    // A plain DFT on 1024 points is enough here
    const size = 1024;
    let [weighted, total] = [0, 0];
    for (let k = 1; k < size / 2; k++) {
        let [re, im] = [0, 0];
        for (let i = 0; i < size; i++) {
            const window = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / size);
            re += samples[i] * window * Math.cos(2 * Math.PI * k * i / size);
            im -= samples[i] * window * Math.sin(2 * Math.PI * k * i / size);
        }
        const power = re * re + im * im;
        weighted += power * k * RATE / size;
        total += power;
    }
    return weighted / total;
}

const cents = (hz: number, reference: number) => 1200 * Math.log2(hz / reference);

Deno.test("R66 guitars and basses play in tune, from the lowest string to high on the neck", () => {
    const cases: [program: number, staff: string, note: string, key: number][] = [
        [25, GUITAR, "0.6", 40],
        [25, GUITAR, "12.1", 76],
        [27, GUITAR, "5.4", 55],
        [30, GUITAR, "0.6", 40],
        [30, GUITAR, "7.3", 62],
        [33, BASS, "0.4", 28],
        [33, BASS, "5.1", 48],
    ];
    for (const [program, staff, note, key] of cases) {
        const samples = mono(open(`\\tempo 60\n\\track "T" { instrument ${program} } ${staff} ${note}.1`).render(1.2)).subarray(RATE * 0.3);
        const off = cents(pitch(samples, hzOf(key)), hzOf(key));
        assert(Math.abs(off) < 1.5, `program ${program}, key ${key}: ${off.toFixed(2)} cents`);
    }
});

Deno.test("R66 the string follows a bend as the samples of alphaTab do", () => {
    const tex = `\\tempo 60\n\\track "T" { instrument 27 } ${GUITAR} 7.3{b (0 4)}.1`;
    const [sampled, modeled] = [true, false].map((samples) => mono(open(tex, { room: false, samples }).render(3.8)));
    for (const seconds of [0.1, 1, 2, 3, 3.5]) {
        const at = (samples: Float32Array) => cents(pitch(samples.subarray(RATE * seconds, RATE * (seconds + 0.15)), hzOf(63)), hzOf(62));
        // The samples of the sound font are a few cents off themselves
        assertAlmostEquals(at(modeled), at(sampled), 8, `at ${seconds} s`);
    }
    assert(cents(pitch(modeled.subarray(RATE * 3.5, RATE * 3.65), hzOf(64)), hzOf(62)) > 150, "it goes up");
});

Deno.test("R66 a note stops soon after its end, and one that is held keeps ringing", () => {
    const short = mono(open(`\\tempo 60\n\\track "T" { instrument 25 } ${GUITAR} 5.3.8 r.8 r.4 r.2`).render(1.2));
    const held = mono(open(`\\tempo 60\n\\track "T" { instrument 25 } ${GUITAR} 5.3.1`).render(1.2));
    const attack = rms(held.subarray(0, RATE * 0.1));
    const [ringing, stopped] = [held, short].map((samples) => rms(samples.subarray(RATE * 0.9, RATE * 1.1)) / attack);
    assert(ringing > 0.05, `held: ${ringing}`);
    assert(stopped < 0.001, `stopped: ${stopped}`);
});

Deno.test("R66 a palm mute is duller and shorter than the open string", () => {
    const tex = (effect: string) => `\\tempo 60\n\\track "T" { instrument 30 } ${GUITAR} 0.6${effect}.4 r.4 r.2`;
    const open_ = mono(open(tex("")).render(0.4));
    const muted = mono(open(tex("{pm}")).render(0.4));
    assert(centroid(muted.subarray(RATE * 0.03)) < centroid(open_.subarray(RATE * 0.03)) * 0.8, "duller");
    const tail = (samples: Float32Array) => rms(samples.subarray(RATE * 0.25, RATE * 0.35)) / rms(samples.subarray(0, RATE * 0.05));
    assert(tail(muted) < tail(open_) * 0.5, "shorter");
});

Deno.test("R66 the same song sounds the same each time it is played", () => {
    const tex = `\\tempo 120\n\\track "T" { instrument 25 } ${GUITAR} (0.6 2.5 2.4 1.3 0.2 0.1).4 3.2.4 x.3.8 5.3{h}.8 7.3.4`;
    assertEquals(open(tex, {}).render(2), open(tex, {}).render(2));
});

Deno.test("R66 each track has a room that rings on after the note and follows its level and pan, and the metronome stays dry", () => {
    const tex = `\\tempo 120\n\\track "T" { instrument 27 } ${GUITAR} 5.3.8 r.8 r.4 r.2`;
    const dry = open(tex, { room: false }).render(1);
    const wet = open(tex, {}).render(1);
    // After the note has stopped
    assert(rms(mono(wet).subarray(RATE * 0.6, RATE * 0.9)) > 10 * rms(mono(dry).subarray(RATE * 0.6, RATE * 0.9)), "rings on");
    // Wide in the center: the sides are not the same
    const side = wet.filter((_, i) => i % 2 === 0).map((x, i) => x - wet[2 * i + 1]);
    assert(rms(side) > 0.1 * rms(mono(wet)), "wide");

    const left = open(tex, {}, [{ level: 1, pan: -1 }]).render(1);
    assertAlmostEquals(rms(channel(left, 1)), 0, 1e-9);
    const session = open(tex, {});
    session.render(0.3);
    session.render(0.02);
    assert(rms(session.render(0.02)) > 0, "sounding");
    // Muted while the room rings: silent once the ramp is over
    session.buses.setMix([{ level: 0, pan: 0 }]);
    session.render(0.02);
    assertEquals(rms(session.render(0.2)), 0);

    const clicks = open(`\\tempo 120\n\\track "T" ${GUITAR} r.1 | r.1`, {}, [{ level: 0, pan: 0 }]);
    clicks.player.metronomeVolume = 1;
    const metronome = clicks.render(2);
    assertAlmostEquals(rms(channel(metronome, 0)) / rms(channel(metronome, 1)), 1, 0.01);
    const noRoom = open(`\\tempo 120\n\\track "T" ${GUITAR} r.1 | r.1`, { room: false }, [{ level: 0, pan: 0 }]);
    noRoom.player.metronomeVolume = 1;
    assertEquals(metronome, noRoom.render(2));
});

Deno.test("R66 many loud tracks together stay under the output, with no clipping", () => {
    const chord = "(0.6 2.5 2.4 1.3 0.2 0.1).8{dy fff}";
    const track = (i: number) => `\\track "G${i}" { instrument ${[30, 25, 27, 29][i % 4]} } ${GUITAR} ${Array(8).fill(chord).join(" ")}`;
    const tex = `\\tempo 160\n${Array.from({ length: 8 }, (_, i) => track(i)).join("\n")}`;
    const samples = open(tex, {}, Array.from({ length: 8 }, () => ({ level: 2, pan: 0 }))).render(3);
    assert(peak(samples) <= 0.85, `peak ${peak(samples)}`);
    assert(rms(samples) > 0.05, "and it is loud");
});

Deno.test("R66 with `samples` the guitars sound as the sound font has them", () => {
    const tex = `\\tempo 60\n\\track "T" { instrument 25 } ${GUITAR} 5.3.1`;
    const sampled = open(tex, { room: false, samples: true }).render(0.5);
    const modeled = open(tex, { room: false }).render(0.5);
    assert(rms(sampled) > 0.001 && rms(modeled) > 0.001);
    assert(rms(sampled.map((x, i) => x - modeled[i])) > 0.001, "they differ");
});
