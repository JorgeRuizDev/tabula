// Level and pan of each track (R57, R58, R64), measured on the output of alphaTab's real synthesizer.
import { assert, assertAlmostEquals, assertEquals } from "jsr:@std/assert@^1.0.17";
import { type BusOptions, soften, type Synthesizer, TrackBuses } from "../../src/audio/track-bus.ts";
import { collectArticulations, HARMONIC_INTERVAL, HARMONIC_KIND, LET_RING, PALM_MUTE, SLIDE, stringScore, UP } from "../../src/audio/articulations.ts";
import { feelOf, fingerstyleTracks, neutral, presetName, readSavedTone, readTone, scoreTone, StringBank } from "../../src/audio/hybrid.ts";
import { Glue } from "../../src/audio/room.ts";
import { pickedScore } from "../../src/audio/strokes.ts";
import { profileOf } from "../../src/audio/string-model.ts";
import type { TrackMix } from "../../src/audio/mixer.ts";

// With this class alphaTab takes Deno for a browser and fails while loading.
delete (globalThis as { Window?: unknown }).Window;
const alphaTab = await import("npm:@coderline/alphatab@1.8.4");
const soundFont = await Deno.readFile(new URL("../fixtures/sonivox.sf2", import.meta.url));

const FRAMES = 64;
const RATE = 44100;
const FULL: TrackMix = { level: 1, pan: 0 };

/**
 * One long note per track. A track is the text after `\track`, with its notes.
 * The room is left out by default: its echoes reach both sides and outlast a mute, as they should,
 * and these tests measure each track alone.
 */
function open(tracks: string[], mix: TrackMix[], options: BusOptions = { room: false }, editMidi?: (midi: InstanceType<typeof alphaTab.midi.MidiFile>) => void) {
    const settings = new alphaTab.Settings();
    const score = alphaTab.importer.ScoreLoader.loadAlphaTex(`\\tempo 60\n${tracks.map((track) => `\\track ${track}`).join("\n")}`, settings);
    const midi = new alphaTab.midi.MidiFile();
    new alphaTab.midi.MidiFileGenerator(score, settings, new alphaTab.midi.AlphaSynthMidiFileHandler(midi)).generate();
    editMidi?.(midi);

    const event = { on: () => () => {} };
    const output = { sampleRate: RATE, ready: { on: (f: () => void) => f() }, sampleRequest: event, samplesPlayed: event };
    for (const name of ["open", "activate", "play", "pause", "addSamples", "resetSamples", "destroy"]) {
        Object.assign(output, { [name]: () => {} });
    }
    // deno-lint-ignore no-explicit-any
    const player: any = new alphaTab.synth.AlphaSynth(output as any, 500);
    const buses = new TrackBuses(options);
    buses.attach(player.synthesizer as Synthesizer);
    buses.setMix(mix);
    player.loadSoundFont(soundFont, false);
    player.loadMidiFile(midi);

    /** Interleaved stereo of the next seconds */
    const render = (seconds: number) => {
        const blocks = Math.round(seconds * RATE / FRAMES);
        const samples = new Float32Array(blocks * FRAMES * 2);
        for (let i = 0; i < blocks; i++) {
            player.sequencer.fillMidiEventQueue();
            player.synthesizer.synthesize(samples, i * FRAMES * 2, FRAMES);
        }
        return samples;
    };
    return { player, buses, render };
}

const rms = (samples: Float32Array, channel: 0 | 1) => {
    let sum = 0;
    for (let i = channel; i < samples.length; i += 2) {
        sum += samples[i] ** 2;
    }
    return Math.sqrt(sum / (samples.length / 2));
};
const sides = (samples: Float32Array) => [rms(samples, 0), rms(samples, 1)];
/** Largest jump between two samples of a channel: what a click is made of */
const jump = (samples: Float32Array) => {
    let most = 0;
    for (let i = 2; i < samples.length; i++) {
        most = Math.max(most, Math.abs(samples[i] - samples[i - 2]));
    }
    return most;
};

const GUITAR = '"A" { instrument 25 } \\staff{tabs} \\tuning e4 b3 g3 d3 a2 e2 5.3.1';
const BASS = '"B" { instrument 33 } \\staff{tabs} \\tuning g2 d2 a1 e1 3.3.1';
const DRUMS = (name: string, key: number) => `"${name}" { instrument percussion } \\staff{score} \\articulation (${name} ${key}) ${name}.4 ${name}.4 ${name}.4 ${name}.4`;

Deno.test("CA-R64 the ends are 1/0 and 0/1, and the center 0.707 on each side", () => {
    const measure = (mix: TrackMix) => sides(open([GUITAR], [mix]).render(1));
    const left = measure({ level: 1, pan: -1 });
    const full = left[0];
    assert(full > 0.001, "there is sound to measure");
    assertAlmostEquals(left[1] / full, 0, 0.01);
    const [l, r] = measure(FULL).map((side) => side / full);
    assertAlmostEquals(l, 0.707, 0.01);
    assertAlmostEquals(r, 0.707, 0.01);
    const right = measure({ level: 1, pan: 1 }).map((side) => side / full);
    assertAlmostEquals(right[0], 0, 0.01);
    assertAlmostEquals(right[1], 1, 0.01);
});

Deno.test("CA-R58 a track at 50 % with the master at 80 % gives 0.40", () => {
    const reference = rms(open([GUITAR], [FULL]).render(1), 0);
    const { player, render } = open([GUITAR], [{ level: 0.5, pan: 0 }]);
    player.masterVolume = 0.8;
    assertAlmostEquals(rms(render(1), 0) / reference, 0.4, 0.01);
});

Deno.test("CA-R58 a raised track is louder and never goes over the output", () => {
    const reference = rms(open([GUITAR], [FULL]).render(1), 0);
    const { player, render } = open([GUITAR], [{ level: 2, pan: 0 }]);
    assertAlmostEquals(rms(render(1), 0) / reference, 2, 0.05);
    player.masterVolume = 50;
    assert(render(1).every((sample) => Math.abs(sample) <= 1));
    assertEquals([soften(0.8), soften(-0.8)], [0.8, -0.8]);
    assert(soften(0.9) > 0.85 && soften(0.9) < 0.9);
});

Deno.test("CA-R64 moving the pan of a sounding note keeps it and the other tracks", () => {
    const still = open([GUITAR, BASS], [FULL, { level: 1, pan: 1 }]);
    const moved = open([GUITAR, BASS], [FULL, { level: 1, pan: 1 }]);
    still.render(0.5);
    moved.render(0.5);
    moved.buses.setMix([{ level: 1, pan: -1 }, { level: 1, pan: 1 }]);
    still.render(0.05);
    moved.render(0.05);
    const before = sides(still.render(0.3));
    const after = sides(moved.render(0.3));
    // The note was not cut: all its power is on the left now
    assertAlmostEquals(after[0] / before[0], Math.SQRT2, 0.02);
    // Only the bass is left on the right, as loud as if it played alone
    const alone = open([GUITAR, BASS], [{ level: 0, pan: 0 }, { level: 1, pan: 1 }]);
    alone.render(0.55);
    assertAlmostEquals(after[1] / rms(alone.render(0.3), 1), 1, 0.01);
});

Deno.test("CA-R57 muting, changing the pan and the master in a long note does not click", () => {
    const steady = open([BASS], [FULL]);
    steady.render(0.5);
    const natural = jump(steady.render(0.1));
    const changes: Record<string, (session: ReturnType<typeof open>) => void> = {
        mute: ({ buses }) => buses.setMix([{ level: 0, pan: 0 }]),
        pan: ({ buses }) => buses.setMix([{ level: 1, pan: -1 }]),
        master: ({ player }) => player.masterVolume = 0,
    };
    for (const [name, change] of Object.entries(changes)) {
        const session = open([BASS], [FULL]);
        session.render(0.5);
        const last = session.render(0.01).slice(-2);
        change(session);
        const next = session.render(0.1);
        const joined = new Float32Array([...last, ...next]);
        assert(jump(joined) < natural * 1.6, `${name}: ${jump(joined)} against ${natural}`);
    }
});

Deno.test("CA-R57 a muted note is still there when it comes back", () => {
    const steady = open([BASS], [FULL]);
    const muted = open([BASS], [FULL]);
    for (const { render } of [steady, muted]) {
        render(0.5);
    }
    muted.buses.setMix([{ level: 0, pan: 0 }]);
    muted.render(0.3);
    assertAlmostEquals(rms(muted.render(0.1), 0), 0, 1e-9);
    muted.buses.setMix([FULL]);
    muted.render(0.1);
    steady.render(0.5);
    assertAlmostEquals(rms(muted.render(0.1), 0) / rms(steady.render(0.1), 0), 1, 0.01);
});

Deno.test("R57 two drum tracks are independent, although they share a MIDI channel", () => {
    const { render } = open([DRUMS("Kick", 36), DRUMS("Snare", 38)], [{ level: 1, pan: -1 }, { level: 0, pan: 1 }]);
    const [left, right] = sides(render(1));
    assert(left > 0.001);
    assertAlmostEquals(right, 0, 1e-9);
});

Deno.test("CA-R58 the metronome stays in the center when the tracks are silent", () => {
    const { player, render } = open([GUITAR], [{ level: 0, pan: -1 }]);
    player.metronomeVolume = 1;
    const [left, right] = sides(render(1));
    assert(left > 0.0001);
    assertAlmostEquals(left / right, 1, 0.01);
});

const rust = await WebAssembly.compile(await Deno.readFile(new URL("../../src/audio/wasm/tabula_audio.wasm", import.meta.url)));
function hybrid(tracks: string[], forced: number[] = [], module: WebAssembly.Module | undefined = rust, ensemble = false) {
    collectArticulations(alphaTab);
    const routes = new Map<number, string>();
    const instance = open(tracks, tracks.map(() => FULL), { room: false, route: ({ track, route }) => routes.set(track, route) });
    const score = stringScore();
    instance.buses.setEngine({ cmd: "tabula.engine", enabled: true, forced, module, score, ensemble });
    return { ...instance, routes, score };
}

Deno.test("CA-MA02: real MIDI drives extended strings, bass, drums and piano together", () => {
    const eight = '"Eight" { instrument 27 } \\staff{tabs} \\tuning e4 b3 g3 d3 a2 e2 b1 f#1 0.8.1';
    const piano = '"Piano" { instrument 0 } \\staff{score} c4.1';
    const { routes, render, score } = hybrid([eight, BASS, DRUMS("Kick", 36), piano]);
    const samples = render(0.25);
    assert(samples.every(Number.isFinite));
    assert(rms(samples, 0) > 1e-4);
    assertEquals(score.tuning, [64, 59, 55, 50, 45, 40, 35, 30, 43, 38, 33, 28]);
    assertEquals(score.tracks, [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1]);
    assertEquals([0, 1, 2, 3].map((i) => routes.get(i)), ["Rust", "Rust", "SoundFont", "SoundFont"]);
});

Deno.test("CA-MA02: every candidate reaches Rust and per-track override plays the exact bank", () => {
    for (let program = 24; program <= 37; program++) {
        const track = GUITAR.replace("instrument 25", "instrument " + program);
        const { routes, render } = hybrid([track]);
        const di = render(0.1);
        assertEquals(routes.get(0), "Rust");
        assert(rms(di, 0) > 1e-5);
        const forced = hybrid([track], [0]);
        const sf = forced.render(0.1);
        assertEquals(forced.routes.get(0), "SoundFont");
        assertEquals(sf, open([track], [FULL], { room: false, samples: true }).render(0.1));
        assert(di.some((x, i) => x !== sf[i]));
    }
});

Deno.test("The score selects a complete, distinct board for each string program", () => {
    const programs = Array.from({ length: 14 }, (_, i) => 24 + i);
    assertEquals(new Set(programs.map(presetName)).size, 14);
    assertEquals(new Set(programs.map((program) => JSON.stringify(scoreTone(program)))).size, 14);
    assertEquals(presetName(30), "Distortion Guitar");
    const { amp, drive, pickup, blend, cabinet, pedal, gate, bass, mid, treble } = scoreTone(30);
    assertEquals({ amp, drive, pickup, blend, cabinet, pedal, gate, bass, mid, treble }, {
        amp: 4,
        drive: 60,
        pickup: 2,
        blend: 0,
        cabinet: 2,
        pedal: 24,
        gate: 10,
        bass: 54,
        mid: 41,
        treble: 60,
    });
    scoreTone(30).order.reverse();
    assertEquals(scoreTone(30).order, neutral.order);
    const legacy = { amp: 0, drive: 50, tone: 50, chorus: 0, delay: 0 };
    assertEquals(readSavedTone(legacy), undefined);
    assertEquals(readSavedTone(neutral), undefined);
    assertEquals(readSavedTone({ ...neutral, manual: true }), neutral);
    assertEquals(readSavedTone({ ...legacy, drive: 42 }), { ...neutral, drive: 42 });
});

Deno.test("Distortion Guitar uses the displayed preset from the first attack and after reset", () => {
    const track = GUITAR.replace("instrument 25", "instrument 30");
    const auto = hybrid([track]).render(0.1);
    const manual = hybrid([track]);
    manual.buses.setTone(0, scoreTone(30));
    assertEquals(manual.render(0.1), auto);
    const direct = hybrid([track]);
    direct.buses.setTone(0, { ...neutral, amp: 1 });
    assert(direct.render(0.1).some((sample, i) => sample !== auto[i]));
    direct.buses.setTone(0, undefined);
    direct.buses.silence();
    direct.player.timePosition = 0;
    assertEquals(direct.render(0.1), auto);
});

Deno.test("MIDI program changes report the current board even when the Rust route stays active", () => {
    collectArticulations(alphaTab);
    const track = GUITAR.replace("5.3.1", "5.3.4 5.3.4 5.3.4 5.3.4");
    const programs: number[] = [];
    const { buses, render } = open([track], [FULL], {
        room: false,
        route: ({ route, program }) => {
            if (route === "Rust" && program !== undefined) {
                programs.push(program);
            }
        },
    }, (midi) => {
        midi.addEvent(new alphaTab.midi.ProgramChangeEvent(0, 960, 0, 30));
    });
    buses.setEngine({ cmd: "tabula.engine", enabled: true, forced: [], module: rust, score: stringScore() });
    render(2.5);
    assertEquals(programs, [25, 30]);
});

Deno.test("Rust ensemble supports all modeled GM programs on scores with no strings", () => {
    for (let program = 0; program < 120; program++) {
        if (program >= 24 && program <= 37) {
            continue;
        }
        const track = `"Keyboard" { instrument ${program} } \\staff{score} c4.1`;
        const { routes, render, score } = hybrid([track], [], rust, true);
        assertEquals(score.tuning, []);
        const audio = render(0.1);
        assertEquals(routes.get(0), "Rust · ensemble", `G${program}`);
        assert(audio.every(Number.isFinite));
        assert(rms(audio, 0) > 1e-5, `G${program}`);
    }
});

Deno.test("All 61 percussion keys on each Sonivox kit reach the Rust ensemble through alphaTab", () => {
    for (const kit of [0, 8, 32, 40]) {
        for (let key = 27; key <= 87; key++) {
            const routes = new Map<number, string>();
            const { player, buses, render } = open([DRUMS("Hit", 36)], [FULL], { room: false, route: ({ track, route }) => routes.set(track, route) }, (midi) => {
                // Use the MIDI key directly, bypassing alphaTab's articulation remapping.
                for (const event of midi.events) {
                    if ("program" in event) {
                        event.program = kit;
                    }
                    if ("noteKey" in event) {
                        event.noteKey = key;
                    }
                }
            });
            buses.setEngine({ cmd: "tabula.engine", enabled: true, forced: [], module: rust, score: stringScore(), ensemble: true });
            const audio = render(0.06);
            const id = `K${kit} P${key}`;
            assertEquals(routes.get(0), "Rust · ensemble", id);
            const synth = player.synthesizer as Synthesizer;
            assertEquals(synth.presets?.[synth._voices[0].playingPreset]?.presetNumber, kit, id);
            assert(audio.every(Number.isFinite));
            assert(rms(audio, 0) > 1e-5, id);
        }
    }
});

Deno.test("Rust percussion plays independently on two tracks sharing channel 10", () => {
    const tracks = [DRUMS("Kick", 36), DRUMS("Snare", 38)];
    const { routes, buses, render, score } = hybrid(tracks, [], rust, true);
    assertEquals(score.tuning, []);
    buses.setMix([{ level: 1, pan: -1 }, { level: 1, pan: 1 }]);
    const [kick, snare] = sides(render(0.1));
    assertEquals([routes.get(0), routes.get(1)], ["Rust · ensemble", "Rust · ensemble"]);
    assert(kick > 1e-5 && snare > 1e-5);
    buses.silence();
    assertEquals(sides(render(0.1)), [0, 0]);
});

Deno.test("Optional ensemble leaves forced and unsupported instruments on the exact SoundFont route", () => {
    for (const [program, forced] of [[0, [0]], [123, []]] as const) {
        const track = `"Other" { instrument ${program} } \\staff{score} c4.1`;
        const { routes, render } = hybrid([track], [...forced], rust, true);
        const audio = render(0.1);
        assertEquals(routes.get(0), "SoundFont");
        assertEquals(audio, open([track], [FULL], { room: false, samples: true }).render(0.1));
    }
});

Deno.test("Rust strings, keyboard and drums can play together with no duplicate SoundFont layers", () => {
    const piano = '"Piano" { instrument 0 } \\staff{score} (c4 e4 g4).1';
    const { routes, player, render } = hybrid([GUITAR, piano, DRUMS("Kick", 36)], [], rust, true);
    const audio = render(0.1);
    assertEquals([0, 1, 2].map((id) => routes.get(id)), ["Rust", "Rust · ensemble", "Rust · ensemble"]);
    assertEquals(player.synthesizer.activeVoiceCount, 5);
    assert(rms(audio, 0) > 1e-5);
});

Deno.test("An old high-water mark in alphaTab does not force the next ensemble note onto SoundFont", () => {
    const { player, routes, render } = hybrid(['"Piano" { instrument 0 } \\staff{score} c4.1'], [], rust, true);
    const synth = player.synthesizer as Synthesizer & { channelNoteOn(channel: number, key: number, velocity: number): void };
    // Build a large pool and release the entire chord. alphaTab takes its
    // last available voice first, even though no other note is playing.
    for (let i = 0; i < 520; i++) {
        synth.channelNoteOn(0, 60, 0.8);
    }
    for (const voice of synth._voices) {
        voice.kill();
    }
    assert(synth._voices.length > 512);
    const audio = render(0.1);
    assert(synth._voices.findIndex((voice) => voice.playingPreset !== -1) >= 512);
    assertEquals(routes.get(0), "Rust · ensemble");
    assertEquals(synth.activeVoiceCount, 1);
    assert(rms(audio, 0) > 1e-5);
});

Deno.test("Transposition keeps string fingering and drum keys, but changes the pitch of keyboards", () => {
    const render = (track: string, shift: number) => {
        const { player, render, routes } = hybrid([track], [], rust, true);
        const channel = track === GUITAR || track.includes("Piano") ? 0 : 9;
        player.applyTranspositionPitches(new Map([[channel, shift]]));
        const samples = render(0.1);
        assertEquals(routes.get(0), track === GUITAR ? "Rust" : "Rust · ensemble");
        return samples;
    };
    const piano = '"Piano" { instrument 0 } \\staff{score} c4.1';
    const drums = DRUMS("Kick", 36);
    assertEquals(render(drums, 12), render(drums, 0));
    for (const track of [GUITAR, piano]) {
        const original = render(track, 0);
        assert(render(track, 12).some((sample, i) => sample !== original[i]));
    }
});

Deno.test("Rust ensemble keeps metronome clicks centered and outside the instrument bank", () => {
    const { player, buses, render, routes } = hybrid(['"Piano" { instrument 0 } \\staff{score} c4.1'], [], rust, true);
    buses.setMix([{ level: 0, pan: -1 }]);
    player.metronomeVolume = 1;
    const [left, right] = sides(render(0.5));
    assertEquals(routes.get(0), "Rust · ensemble");
    assert(left > 0.0001);
    assertAlmostEquals(left / right, 1, 0.01);
});

Deno.test("CA-MA03: same tick, channel and key keep independent slots for unisons", () => {
    const { score } = hybrid([GUITAR.replace("e4 b3 g3 d3 a2 e2 5.3.1", "(e4 b3 g3 d3 a2 e2) (0.1 5.2).1")]);
    assertEquals(score.events.length, 14);
    const bank = new StringBank(rust, score, RATE);
    const [track, tick, channel, key] = score.events;
    assertEquals([bank.find(track, tick, channel, key)?.slot, bank.find(track, tick, channel, key)?.slot], [0, 1]);
    assertEquals(bank.find(track, tick, channel, key)?.slot, 0);
    assertEquals(bank.find(track, tick, channel, 1), undefined);
});

Deno.test("A fretted A excites the unused A string, independently of other tracks and staves", () => {
    const render = (open: number, resonance = 100, track = 0, staff = 0) => {
        const score = { tuning: [40, open], tracks: [0, track], staves: [0, staff], events: new Float64Array() };
        const bank = new StringBank(rust, score, RATE);
        bank.setTone(0, { ...neutral, amp: 1, resonance });
        bank.setProgram(0, 27);
        const voice = bank.start({ slot: 0, fret: 5, flags: 0 }, 110, 0.8, 27, profileOf(27)!, 423);
        const out = new Float32Array(RATE);
        for (let i = 0; i < out.length; i += FRAMES) {
            const block = out.subarray(i, i + FRAMES);
            voice.render(block, block.length, 0.5);
            bank.process(0, block, block.length);
        }
        return out;
    };
    const dry = render(45, 0);
    const energy = (signal: Float32Array) => signal.reduce((sum, x, i) => sum + (x - dry[i]) ** 2, 0);
    const tuned = energy(render(45));
    assert(tuned > 0.001);
    assert(tuned > 4 * energy(render(46)));
    assertEquals(render(45, 100, 1), dry);
    assertEquals(render(45, 100, 0, 1), dry);
});

Deno.test("Per-track boards preserve old tone settings, bypass and load custom responses independently", () => {
    assertEquals(readTone({ amp: 3, drive: 60 }), { ...neutral, amp: 3, drive: 60 });
    assertEquals(readTone({ order: [0, 3, 1, 2, 4, 5] }).order, [6, 0, 3, 7, 1, 2, 8, 4, 5, 9]);
    assertEquals(readTone({ order: [0, 1, 2, 3, 4, 4] }), neutral);
    const { score } = hybrid([GUITAR, BASS]);
    const bank = new StringBank(rust, score, RATE);
    const tone = { ...neutral, amp: 3, cabinet: 4, bypass: 0b110111 };
    bank.setTone(0, tone, { name: "test", samples: new Float32Array([1, 0.5]), rate: RATE });
    bank.setTone(1, { ...tone, bypass: 63 });
    const render = (track: number, program: number) => {
        bank.setProgram(track, program);
        bank.clear();
        const block = new Float32Array(FRAMES);
        block[0] = 0.1;
        bank.process(track, block, FRAMES);
        return block;
    };
    const custom = render(0, 27);
    assert(custom[1] !== 0);
    assertEquals(render(0, 30), custom);
    assertEquals(render(1, 27)[1], 0);
    bank.setTone(0, undefined);
    const automatic = render(0, 30);
    assert(automatic.some((sample, i) => sample !== custom[i]));
    bank.setTone(0, scoreTone(30));
    assertEquals(render(0, 30), automatic);
    bank.setTone(0, undefined);
    assert(render(0, 27).some((sample, i) => sample !== automatic[i]));
});

Deno.test("CA-MA06: incompatible WASM degrades to real samples and original remains selectable", () => {
    const broken = new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]));
    const test = hybrid([GUITAR], [], broken);
    assertEquals(test.routes.get(-1), "SoundFont · Rust unavailable");
    assertEquals(test.render(0.2), open([GUITAR], [FULL], { room: false, samples: true }).render(0.2));
    const original = hybrid([GUITAR]);
    original.buses.setEngine({ cmd: "tabula.engine", enabled: false, forced: [] });
    assertEquals(original.render(0.2), open([GUITAR], [FULL]).render(0.2));
});

Deno.test("CA-MA06: sustained overload only, reset on recovery", () => {
    const { score } = hybrid([GUITAR]);
    const bank = new StringBank(rust, score, RATE);
    assertEquals([200, 90, 120, 110, 130].map((ms) => bank.overBudget(4410, ms)), [false, false, false, false, true]);
    bank.clear();
    assert(!bank.overBudget(4410, 180));
});

Deno.test("A string sounds on while the finger can stay, and stops on a rest, a change of position or a palm mute", () => {
    const tail = (program: number, fret: number, hz: number, next = true, flags = 0, nextFlags = 0) => {
        const score = { tuning: [55, 50], tracks: [0, 0], staves: [0, 0], events: new Float64Array() };
        const bank = new StringBank(rust, score, RATE);
        bank.setProgram(0, program);
        const profile = profileOf(program)!;
        const first = bank.start({ slot: 1, fret: 2, flags }, 164.81, 0.8, program, profile, 423);
        const other = new Float32Array(FRAMES);
        for (let i = 0; i < 100; i++) {
            first.render(other, FRAMES, 1);
        }
        first.release();
        if (next) {
            bank.start({ slot: 0, fret, flags: nextFlags }, hz, 0.8, program, profile, 424);
        }
        let sum = 0;
        for (let i = 0; i < 200; i++) {
            const block = new Float32Array(FRAMES);
            first.render(block, FRAMES, 1);
            if (i > 100) {
                sum += block.reduce((s, x) => s + x * x, 0);
            }
        }
        return sum;
    };
    const arpeggio = tail(27, 0, 196);
    assert(arpeggio > 0.01);
    // A step of a melody and a driven amplifier too
    assert(tail(27, 3, 233.08) > arpeggio / 2);
    assert(tail(30, 3, 233.08) > arpeggio / 2);
    assert(tail(27, 9, 311.13) < arpeggio / 10);
    assert(tail(27, 0, 196, true, 0, PALM_MUTE) < arpeggio / 1000);
    assert(tail(27, 0, 196, false) < arpeggio / 1000);
    // Let ring is not cut by anything but another note on the string
    assert(tail(27, 9, 311.13, true, LET_RING) > arpeggio / 2);
    assert(tail(27, 0, 196, false, LET_RING) > arpeggio / 2);
});

Deno.test("A chord is a stroke: from the lowest string going down and from the highest going up", () => {
    const { score } = hybrid([GUITAR.replace("e4 b3 g3 d3 a2 e2 5.3.1", "(e4 b3 g3 d3 a2 e2) (0.1 1.2 0.3 2.4 3.5).1")]);
    const bank = new StringBank(rust, score, RATE);
    const e = score.events;
    const chord = new Map<number, number[][]>();
    for (let i = 0; i < e.length; i += 7) {
        chord.set(e[i + 1], [...chord.get(e[i + 1]) ?? [], [...e.slice(i, i + 7)]]);
    }
    const notes = [...chord.values()].find((group) => group.length > 1);
    assert(notes?.length === 5);
    for (const isUp of [false, true]) {
        if (isUp) {
            for (let i = 6; i < e.length; i += 7) {
                e[i] |= UP;
            }
        }
        bank.setStrokes(score);
        bank.clear();
        const starts = notes.map(([track, tick, channel, key, slot]) => {
            const finger = bank.find(track, tick, channel, key)!;
            const voice = bank.start(finger, 440 * 2 ** ((key - 69) / 12), 0.8, 27, profileOf(27)!, 99);
            const out = new Float32Array(RATE / 10);
            voice.render(out, out.length, 1);
            return { slot, at: out.findIndex((x) => Math.abs(x) > 1e-4) };
        }).sort((a, b) => b.slot - a.slot);
        for (let i = 1; i < starts.length; i++) {
            assert(isUp ? starts[i].at < starts[i - 1].at : starts[i].at > starts[i - 1].at);
        }
    }
});

Deno.test("The pick goes as the strumming guide: written, by the pattern, or alternating along the bar", () => {
    const directions = (notes: string, book?: Parameters<typeof pickedScore>[0]) => {
        hybrid([`"A" { instrument 27 } \\staff{tabs} \\tuning (e4 b3 g3 d3 a2 e2) ${notes}`]);
        const { events, strokes } = pickedScore(book);
        const seen = new Map<number, string>();
        strokes!.forEach((stroke, i) => seen.set(stroke, events[i * 7 + 6] & UP ? "U" : "D"));
        return [...seen.values()].join("");
    };
    const chord = "(2.4 2.3 2.2)";
    assertEquals(directions(`${chord}.8 `.repeat(8)), "DUDUDUDU");
    assertEquals(directions(`${chord}.16 `.repeat(16)), "DU".repeat(8));
    // A quarter lasts two eighths, so the hand comes down again
    assertEquals(directions(`${chord}.4 ${chord}.8 ${chord}.8 r.8 ${chord}.8 ${chord}.4`), "DDUUD");
    assertEquals(directions(`2.4{x}.8 2.4.8 2.4.4 2.4{su}.4 2.4.4`.replace("2.4{x}", "2.4").replace("2.4{su}.4", "2.4.4{su}")), "DUDUD");
    // One movement for each note of a tremolo
    assertEquals(directions("2.4.2{tp 16} 2.4.2").slice(0, 4), "DUDU");
    const pattern = { id: "a", name: "", numerator: 4, denominator: 4, division: 4, strokes: ["up", "up", "down", "up"] as ("up" | "down")[] };
    assertEquals(directions(`${chord}.4 `.repeat(4), { patterns: [pattern], assignments: [{ track: 0, bar: 0, pattern: "a", status: "ok" }] }), "UUDU");
});

Deno.test("A slide waits, crosses the frets fast to be there in time, and then the string is free for a vibrato", () => {
    const run = (notes: string, seconds: number, path: (at: number) => number) => {
        const { score } = hybrid([GUITAR.replace("5.3.1", notes)]);
        const e = score.events;
        const bank = new StringBank(rust, score, RATE);
        const crossed: { at: number; pitch: number }[] = [];
        let at = 0, last = 0;
        const hear = (isStep: boolean) => (_: number, hz: number) => {
            last = 12 * Math.log2(hz / 440) + 69 - e[3];
            if (isStep) {
                crossed.push({ at, pitch: last });
            }
        };
        Object.assign(bank, { api: { ...bank.api, retune: hear(false), cross_fret: hear(true) } });
        const hz = (semitones: number) => 440 * 2 ** ((e[3] - 69 + semitones) / 12);
        const voice = bank.start({ slot: e[4], fret: e[5], flags: e[6] }, hz(path(0)), 0.8, 27, profileOf(27)!, 7);
        for (; at < seconds; at += FRAMES / RATE) {
            voice.tune(hz(path(at)));
            voice.render(new Float32Array(FRAMES), FRAMES, 1);
        }
        return { steps: crossed.filter((step, i) => i === 0 || Math.abs(step.pitch - crossed[i - 1].pitch) > 0.5).filter((step) => Math.abs(step.pitch) > 0.5), last };
    };
    const ramp = (from: number, to: number, at: number) => Math.min(1, Math.max(0, (at - from) / (to - from)));
    // alphaTab takes from 0.4 to 0.8 s
    const there = run("5.3{sl}.2 9.3.2", 1, (at) => 4 * ramp(0.4, 0.8, at) + (at > 0.85 ? 0.3 : 0));
    assertEquals(there.steps.map((step) => Math.round(step.pitch)), [1, 2, 3, 4]);
    assert(there.steps[0].at > 0.62 && there.steps[3].at > 0.75 && there.steps[3].at < 0.82);
    assert(Math.abs(there.last - 4.3) < 0.15);
    // There and back
    const back = run("5.3{sl}.4 9.3{sl}.4 5.3.2", 1.4, (at) => 4 * ramp(0.2, 0.4, at) - 4 * ramp(0.8, 1.2, at));
    assertEquals(back.steps.map((step) => Math.round(step.pitch)), [1, 2, 3, 4, 3, 2, 1]);
    assert(Math.abs(back.last) < 0.15);
    // Into the note from below, at once
    const into = run("5.3{sib}.1", 0.8, (at) => 3 * ramp(0, 0.3, at) - 3);
    assertEquals(into.steps.map((step) => Math.round(step.pitch)), [-3, -2, -1]);
    assert(into.steps.every((step) => step.at < 0.2) && Math.abs(into.last) < 0.15);
    // In a very short note it does not arrive late
    const short = run("5.3{sl}.16 12.3.16", 0.2, (at) => 7 * ramp(0.05, 0.1, at));
    assert(Math.abs(short.last - 7) < 0.15);
});

Deno.test("Each harmonic knows its kind and its node", () => {
    const kinds = (notes: string) => {
        const e = hybrid([GUITAR.replace("5.3.1", notes)]).score.events;
        return Array.from({ length: e.length / 7 }, (_, i) => [(e[i * 7 + 6] >> HARMONIC_KIND) & 7, (e[i * 7 + 6] >> HARMONIC_INTERVAL) & 63]);
    };
    assertEquals(kinds("12.4{nh}.4 7.4{nh}.4 5.4{nh}.4 3.4{ph 5}.4"), [[1, 12], [1, 19], [1, 24], [3, 24]]);
});

Deno.test("Players drift around the beat, always in the same way and never far from the click", () => {
    const ticks = Array.from({ length: 2000 }, (_, i) => i * 240);
    const late = ticks.map((tick) => feelOf(1, tick).late * 1000);
    assert(Math.max(...late.map(Math.abs)) < 7);
    assert(Math.abs(late.reduce((a, b) => a + b) / late.length) < 0.5);
    const spread = Math.sqrt(late.reduce((sum, x) => sum + x * x, 0) / late.length);
    assert(spread > 1 && spread < 4);
    assertEquals(feelOf(1, 960), feelOf(1, 960));
    // Two guitars with the same part do not land together
    assert(feelOf(0, 960).late !== feelOf(1, 960).late);
    assert(ticks.every((tick) => Math.abs(feelOf(2, tick).force - 1) < 0.09));
});

Deno.test("The drums wait for the pick of the strings, and a note that ends meanwhile is not lost", () => {
    const { score } = hybrid([GUITAR]);
    const bank = new StringBank(rust, score, RATE, true);
    const out = new Float32Array(RATE / 10);
    const voice = bank.startEnsemble(0, 0, 38, 0, 0.8, 7, true, 960)!;
    voice.end();
    voice.render(out, out.length, 0, 1);
    const first = out.findIndex((x) => Math.abs(x) > 1e-4) / RATE;
    assert(first > 0.006 && first < 0.02, `${first}`);
});

Deno.test("The mix breathes under a loud hit and leaves a soft passage alone", () => {
    const gainAt = (level: number) => {
        const glue = new Glue(RATE);
        let gain = 0;
        for (let block = 0; block < 400; block++) {
            const buffer = Float32Array.from({ length: 256 }, (_, i) => level * Math.sin((block * 128 + (i >> 1)) * 0.13));
            const before = rms(buffer, 0);
            glue.process(buffer, 128);
            gain = rms(buffer, 0) / before;
        }
        return 20 * Math.log10(gain);
    };
    const soft = gainAt(0.05), loud = gainAt(0.35), huge = gainAt(3);
    assert(soft > 0.8 && soft < 1.1, `${soft}`);
    assert(soft - loud > 1 && soft - loud < 4, `${loud}`);
    assert(soft - huge < 4.2, `${huge}`);
});

Deno.test("Every string program leaves the engine about as loud as the others", () => {
    const events = new Float64Array();
    const levels = [25, 27, 29, 30].map((program) => {
        const bank = new StringBank(rust, { tuning: [45], tracks: [0], staves: [0], events }, RATE);
        const profile = profileOf(program)!;
        bank.setProgram(0, program);
        const voice = bank.start({ slot: 0, fret: 2, flags: 0 }, 123.47, 0.8, program, profile, 5);
        const out = new Float32Array(RATE);
        for (let i = 0; i + 128 <= out.length; i += 128) {
            const block = new Float32Array(128);
            voice.render(block, 128, profile.gain * 0.9);
            bank.process(0, block, 128);
            out.set(block, i);
        }
        return 20 * Math.log10(rms(out, 0));
    });
    assert(Math.max(...levels) - Math.min(...levels) < 9, `${levels}`);
});

Deno.test("Two strings at once with others between them are played with the fingers", () => {
    const pinch = { track: 0, slots: [1, 4] }, note = { track: 0, slots: [3] };
    const strum = { track: 1, slots: [0, 1, 2, 3] };
    assertEquals(fingerstyleTracks([pinch, note, note, pinch, strum, strum]), [0]);
    assertEquals(fingerstyleTracks([strum, strum, { track: 1, slots: [2, 4] }, ...Array(20).fill(strum)]), []);
});

Deno.test("The strings bend as a hand does, and the MIDI keeps what alphaTab writes", () => {
    const { score } = hybrid([GUITAR.replace("5.3.1", "5.3{b (0 4)}.1")]);
    const steps = score.pitches!;
    assert(steps.length > 100);
    const semitones = (i: number) => (steps[i + 4] - 8192) / 512;
    const start = steps[1], end = steps.at(-4)!;
    assertAlmostEquals(semitones(steps.length - 5), 2, 0.01);
    // In a whole note it is up long before the middle
    for (let i = 0; i < steps.length; i += 5) {
        if (steps[i + 1] > (start + end) / 2) {
            assertAlmostEquals(semitones(i), 2, 0.01);
        }
    }
});

Deno.test("The recorded kit takes the drums it knows, on both sides, and leaves the rest to the models", () => {
    const { render, routes } = hybrid([DRUMS("Snare", 38), DRUMS("Tambourine", 54)], [], rust, true);
    const modeled = render(0.2);
    assert(rms(modeled, 0) > 1e-4);
    const other = hybrid([DRUMS("Snare", 38), DRUMS("Tambourine", 54)], [], rust, true);
    const left = new Int16Array(70 * 44100).fill(9000);
    other.buses.setRecording("drums", { left, right: new Int16Array(left.length) });
    other.buses.setMix([FULL, { level: 0, pan: 0 }]);
    const recorded = other.render(0.2);
    assert(rms(recorded, 0) > 10 * rms(recorded, 1));
    assertEquals([routes.get(0), other.routes.get(0), other.routes.get(1)], Array(3).fill("Rust · ensemble"));
});
