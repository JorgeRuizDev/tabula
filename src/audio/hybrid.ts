import { hzOf, midiOf } from "@/shared/music/pitch.ts";
import { clamp } from "@/shared/math.ts";
import {
    DEAD,
    GHOST,
    HARMONIC,
    HARMONIC_INTERVAL,
    HARMONIC_KIND,
    LEGATO,
    LET_RING,
    PALM_MUTE,
    SLAP,
    SLIDE,
    SLIDE_DOWN,
    SLIDE_END,
    SLIDE_IN,
    SLIDE_THEN,
    SLIDE_UP,
    type StringScore,
    UP,
} from "./articulations.ts";
import type { StringProfile } from "./string-model.ts";
import { loadImpulse, packOrder } from "./ir.js";

export interface Tone {
    amp: number;
    drive: number;
    tone: number;
    chorus: number;
    delay: number;
    order: number[];
    bypass: number;
    cabinet: number;
    resonance: number;
    gate: number;
    pedal: number;
    bass: number;
    mid: number;
    treble: number;
    flanger: number;
    reverb: number;
    pickup: number;
    blend: number;
}
export const neutral: Tone = {
    amp: 0,
    drive: 50,
    tone: 50,
    chorus: 0,
    delay: 0,
    order: [6, 0, 7, 1, 2, 3, 8, 4, 5, 9],
    bypass: 0,
    cabinet: 0,
    resonance: 30,
    gate: 0,
    pedal: 0,
    bass: 50,
    mid: 50,
    treble: 50,
    flanger: 0,
    reverb: 0,
    pickup: 0,
    blend: 50,
};

// Zero-based General MIDI programs. The same chain is shown by the mixer
// and applied by the worker, including the pickup before the first attack.
const presets: Record<number, { name: string; tone: Partial<Tone> }> = {
    24: { name: "Acoustic Guitar (nylon)", tone: { amp: 6, cabinet: 1, tone: 47, bass: 55, mid: 54, treble: 48, resonance: 38, reverb: 12 } },
    25: { name: "Acoustic Guitar (steel)", tone: { amp: 6, cabinet: 1, tone: 56, bass: 48, mid: 51, treble: 56, resonance: 45, reverb: 10 } },
    26: { name: "Electric Guitar (jazz)", tone: { amp: 2, cabinet: 3, pickup: 2, blend: 12, drive: 58, tone: 52, bass: 45, mid: 88, treble: 58, reverb: 10 } },
    27: { name: "Electric Guitar (clean)", tone: { amp: 2, cabinet: 3, pickup: 1, blend: 57, drive: 43, tone: 55, bass: 47, mid: 51, treble: 58, chorus: 12, reverb: 10 } },
    28: { name: "Electric Guitar (muted)", tone: { amp: 2, cabinet: 3, pickup: 1, blend: 12, drive: 50, tone: 59, bass: 45, mid: 56, treble: 60, resonance: 8, reverb: 3 } },
    29: { name: "Overdriven Guitar", tone: { amp: 3, cabinet: 3, pickup: 2, blend: 24, drive: 53, tone: 52, pedal: 14, gate: 5, bass: 48, mid: 58, treble: 54, resonance: 20, reverb: 8 } },
    30: { name: "Distortion Guitar", tone: { amp: 4, cabinet: 2, pickup: 2, blend: 0, drive: 60, tone: 48, pedal: 24, gate: 10, bass: 54, mid: 41, treble: 60, resonance: 12, reverb: 5 } },
    31: { name: "Guitar Harmonics", tone: { amp: 2, cabinet: 3, pickup: 1, blend: 34, drive: 47, tone: 58, bass: 45, mid: 53, treble: 61, resonance: 41, delay: 12, reverb: 15 } },
    32: { name: "Acoustic Bass", tone: { amp: 6, cabinet: 1, tone: 44, bass: 57, mid: 56, treble: 43, resonance: 34, reverb: 5 } },
    33: { name: "Electric Bass (finger)", tone: { amp: 5, pickup: 0, blend: 50, drive: 46, tone: 47, bass: 58, mid: 54, treble: 46, resonance: 15 } },
    34: { name: "Electric Bass (pick)", tone: { amp: 5, pickup: 0, blend: 50, drive: 50, tone: 57, bass: 54, mid: 58, treble: 56, resonance: 12 } },
    35: { name: "Fretless Bass", tone: { amp: 5, pickup: 1, blend: 40, drive: 41, tone: 45, bass: 53, mid: 62, treble: 46, resonance: 21, chorus: 8, reverb: 4 } },
    36: { name: "Slap Bass 1", tone: { amp: 5, pickup: 1, blend: 52, drive: 43, tone: 58, bass: 60, mid: 43, treble: 63, resonance: 8 } },
    37: { name: "Slap Bass 2", tone: { amp: 5, pickup: 2, blend: 19, drive: 44, tone: 60, bass: 55, mid: 49, treble: 65, resonance: 8 } },
};

/**
 * Decibels after the chain, so that every program sounds about as loud as in a record,
 * where guitars and bass go side by side. Measured in LUFS with the same riff for all.
 */
const TRIMS: Record<number, number> = {
    24: -4,
    25: -2.5,
    26: 5,
    27: 9.5,
    28: 13,
    29: -3,
    30: 7.5,
    31: 7,
    32: -1,
    33: 3,
    34: 3,
    35: 6,
    36: 7,
    37: 7,
};
/** For an amplifier that the program does not have: the trim of the one that does */
const AMP_PROGRAM: Record<number, number> = { 2: 27, 3: 29, 4: 30, 5: 33, 6: 25 };

export function trimOf(program: number, amp = 0): number {
    const like = !amp || presets[program]?.tone.amp === amp ? program : AMP_PROGRAM[amp];
    return 10 ** ((TRIMS[like] ?? 0) / 20);
}

export function scoreTone(program: number): Tone {
    return { ...neutral, ...presets[program]?.tone, order: [...neutral.order] };
}

export function presetName(program: number): string {
    return presets[program]?.name ?? "From score";
}

/**
 * A second take for one side: a slowly wandering delay of 11 to 17 ms with a
 * slightly darker tone, so the two sides never line up as one copy would.
 */
export class Doubler {
    private line: Float32Array;
    private head = 0;
    private phase = 0;
    private drift = 0;
    private aim = 0;
    private seed = 0x2545f491;
    private dark = 0;
    private readonly darkness: number;

    constructor(private readonly rate: number) {
        this.line = new Float32Array(Math.ceil(rate * 0.025));
        this.darkness = 1 - Math.exp(-2 * Math.PI * 6500 / rate);
    }

    /** Writes the original into the left half and the second take into the right of an interleaved buffer. */
    process(mono: Float32Array, out: Float32Array, frames: number) {
        const { line, rate } = this;
        const length = line.length;
        for (let i = 0; i < frames; i++) {
            if (i % 64 === 0) {
                // A new random target every so often, reached smoothly
                if ((this.phase += 64 / rate) > 0.37) {
                    this.phase = 0;
                    this.seed ^= this.seed << 13;
                    this.seed ^= this.seed >>> 17;
                    this.seed ^= this.seed << 5;
                    this.aim = ((this.seed >>> 0) / 4294967296) * 2 - 1;
                }
            }
            this.drift += (this.aim - this.drift) * (3 / rate);
            line[this.head] = mono[i];
            const delay = rate * (0.014 + 0.003 * this.drift);
            const read = this.head - delay + length;
            const j = Math.floor(read) % length;
            const k = (j + 1) % length;
            const tap = line[j] + (read - Math.floor(read)) * (line[k] - line[j]);
            this.dark += (tap - this.dark) * this.darkness;
            out[2 * i] = mono[i];
            out[2 * i + 1] = this.dark;
            this.head = (this.head + 1) % length;
        }
    }
}

export interface Impulse {
    name: string;
    samples: Float32Array;
    rate: number;
}

/** Normalize manual preferences, including six-pedal orders from older versions. */
export function readTone(saved?: Partial<Tone>): Tone {
    const tone = { ...neutral, ...saved };
    if (Array.isArray(tone.order) && tone.order.length === 6 && [0, 1, 2, 3, 4, 5].every((id) => tone.order.includes(id))) {
        const before: Record<number, number> = { 0: 6, 1: 7, 4: 8 };
        tone.order = [...tone.order.flatMap((id) => id in before ? [before[id], id] : [id]), 9];
    }
    const { order } = tone;
    if (!Array.isArray(order) || order.length !== neutral.order.length || !neutral.order.every((id) => order.includes(id))) {
        tone.order = neutral.order;
    }
    if (!Number.isInteger(tone.bypass) || tone.bypass < 0 || tone.bypass > 1023) tone.bypass = 0;
    if (!Number.isInteger(tone.cabinet) || tone.cabinet < 0 || tone.cabinet > 4) tone.cabinet = 0;
    if (!Number.isInteger(tone.pickup) || tone.pickup < 0 || tone.pickup > 2) tone.pickup = 0;
    for (const knob of ["resonance", "drive", "tone", "chorus", "delay", "gate", "pedal", "bass", "mid", "treble", "flanger", "reverb", "blend"] as const) {
        if (!Number.isFinite(tone[knob]) || tone[knob] < 0 || tone[knob] > 100) tone[knob] = neutral[knob];
    }
    return tone;
}

/** The old Reset tone button saved a neutral board. A saved manual board always wins. */
export function readSavedTone(saved?: Partial<Tone> & { manual?: boolean }): Tone | undefined {
    if (!saved) return;
    const { manual, ...settings } = saved;
    const legacy = { amp: 0, drive: 50, tone: 50, chorus: 0, delay: 0 };
    const six = { ...legacy, order: [0, 1, 2, 3, 4, 5], bypass: 0, cabinet: 0, resonance: 30 };
    if (
        !manual && [legacy, six, neutral].some((defaults) => {
            const entries = Object.entries(defaults);
            return entries.length === Object.keys(settings).length && entries.every(([key, value]) => JSON.stringify(settings[key as keyof Tone]) === JSON.stringify(value));
        })
    ) return;
    return readTone(settings);
}

export interface ToneMessage {
    cmd: "tabula.tone";
    track: number;
    tone?: Tone;
    impulse?: Impulse;
}

/** The direction of the strokes, without starting the engine again */
export interface StrokesMessage {
    cmd: "tabula.strokes";
    events: Float64Array;
    strokes?: number[];
}

export interface EngineMessage {
    tones?: Record<number, Tone | undefined>;
    impulses?: Record<number, Impulse>;
    cmd: "tabula.engine";
    enabled: boolean;
    ensemble?: boolean;
    forced: number[];
    score?: StringScore;
    module?: WebAssembly.Module;
    error?: string;
}

export interface EngineStatus {
    cmd: "tabula.route";
    track: number;
    route: string;
    program?: number;
}

interface Api {
    memory: WebAssembly.Memory;
    init(rate: number, count: number): number;
    set_open(index: number, hz: number): void;
    attack(index: number, hz: number, fret: number, pos: number, pickup: number, strength: number, palm: number, seed: number, program: number): void;
    connect(index: number, hz: number): number;
    retune(index: number, hz: number, frames: number): void;
    damp(index: number, touch: number): void;
    set_feedback(index: number, amount: number): void;
    cross_fret(index: number, hz: number, force: number): void;
    scrape(index: number, speed: number, seconds: number, level: number): void;
    set_wait(index: number, frames: number, rest: number): void;
    render_one(index: number, frames: number, gain: number): number;
    reset(): void;
    prepare_racks(count: number): number;
    set_string_rack(slot: number, rack: number, staff: number): void;
    set_board(id: number, order: number, bypass: number, cabinet: number, resonance: number): void;
    set_order(id: number, low: number, high: number): void;
    set_fx(id: number, gate: number, pedal: number, bass: number, mid: number, treble: number, flanger: number, reverb: number, pickup: number, blend: number): void;
    set_technique(slot: number, flags: number): void;
    ensemble_init(rate: number, count: number): number;
    ensemble_supports(program: number, key: number, drum: number): number;
    ensemble_start(slot: number, program: number, key: number, hz: number, velocity: number, seed: number, drum: number, track: number): number;
    ensemble_render(slot: number, frames: number, hz: number, release: number): number;
    ir_buffer(): number;
    load_ir(id: number, length: number, rate: number): number;
    set_rack(id: number, amp: number, drive: number, tone: number, chorus: number, delay: number): void;
    process_rack(id: number, frames: number): void;
}

interface Finger {
    slot: number;
    fret: number;
    flags: number;
    /** How the player places this stroke */
    feel?: Feel;
    /** Place in the stroke across the strings, from the first one the pick reaches */
    order?: number;
    /** Strings of the stroke */
    size?: number;
    isSpread?: boolean;
}

/** What stops a string, as the Rust model numbers it. */
const HAND = 0, LIFT = 1, RING = 2;

/** From the event to the stroke. The strings sound on until the pick lands on them. */
const REACH = 0.012;
/** The pick stops a string this long: hardly in a strum, more in a line of single notes. */
const STRUM_REST = 0.002, REPEAT_REST = 0.003, LINE_REST = 0.007;
/** A note that ends and another that starts within this time belong to one gesture. */
const GESTURE = 0.02;

/** A fixed number in -1..1 for each pair, so a song sounds the same each time. */
function quirk(a: number, b: number): number {
    let h = Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 1, 0x85ebca77);
    h = Math.imul(h ^ (h >>> 15), 0xc2b2ae3d);
    h = Math.imul(h ^ (h >>> 13), 0x27d4eb2f);
    return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1;
}

/** Meters from the bridge to a fret, on a scale of 648 mm */
const placeOf = (fret: number) => 0.648 * 2 ** (-fret / 12);
const NATURAL = 1, PINCH = 3;
/** Seconds from a fret to the next one in a slide of four, measured on real takes */
const FRET_TIME = 0.034;
/** Where alphaTab starts a slide into a note */
const SLIDE_IN_FRETS = 3;

/** Seconds after its place that a stroke lands, and its force next to the written one */
interface Feel {
    late: number;
    force: number;
}

/**
 * Nobody plays on the grid: each player drifts slowly around the beat and misses
 * it a little in each stroke. The same place of the score is always the same,
 * also lap after lap of a loop, and never far enough to fall behind the click.
 */
export function feelOf(track: number, tick: number, share = 1): Feel {
    const beats = tick / 960;
    const drift = Math.sin(beats * 0.83 + 2.1 * track) + Math.sin(beats * 0.31 + 4.7 * track);
    const late = share * (0.0018 * drift + 0.0025 * quirk(tick | 0, 211 + track));
    // Beats weigh more than what falls between them
    const accent = tick % 960 === 0 ? 1.03 : tick % 480 === 0 ? 0.98 : 0.95;
    return { late, force: accent * (1 + 0.03 * quirk(tick | 0, 307 + track)) };
}

/** The split pickup of a Precision, as a part of the string from the bridge */
const BASS_PICKUP = 0.18;

/** For the engine: a fingertip plucks the string */
const FLESH = 2 ** 31;

/**
 * A pick cannot sound two strings at once and skip the ones between them.
 * The tracks that keep asking for it are played with the fingers.
 */
export function fingerstyleTracks(strokes: { track: number; slots: number[] }[]): number[] {
    const counts = new Map<number, [apart: number, all: number]>();
    for (const { track, slots } of strokes) {
        const count = counts.get(track) ?? [0, 0];
        const isApart = slots.length > 1 && Math.max(...slots) - Math.min(...slots) >= slots.length;
        counts.set(track, [count[0] + Number(isApart), count[1] + 1]);
    }
    return [...counts].filter(([, [apart, all]]) => apart > 0.12 * all).map(([track]) => track);
}

const MAX_VOICES = 512;

/** Independent of MIDI channel reuse. Unisons consume their slots in generation order. */
export class StringBank {
    readonly api: Api;
    readonly buffer: Float32Array;
    readonly ensembleBuffer?: Float32Array;
    // alphaTab retains its high-water mark and may reuse any idle voice. Its
    // array index does not measure the number of simultaneous Rust notes.
    private readonly freeSlots: number[] = [];
    private readonly fingers = new Map<string, Finger[]>();
    private readonly owners: (RustVoice | undefined)[];
    private readonly cursors = new Map<string, number>();
    private fingerstyle = new Set<number>();
    private readonly pitches = new Map<string, number>();
    private tick = -1;
    private elapsed = 0;
    private samples = 0;
    private overruns = 0;
    invalid = false;
    private racks = new Map<number, { id: number; program: number; trim: number; tone?: Tone }>();

    constructor(module: WebAssembly.Module, private readonly score: StringScore, readonly rate: number, ensemble = false) {
        this.api = new WebAssembly.Instance(module).exports as unknown as Api;
        const ptr = score.tuning.length ? this.api.init(rate, score.tuning.length) : 0;
        if (score.tuning.length && !ptr) throw Error("Unsupported string count or sample rate");
        for (const track of score.tracks) {
            if (!this.racks.has(track)) this.racks.set(track, { id: this.racks.size, program: -1, trim: 1 });
        }
        score.tuning.forEach((midi, i) => this.api.set_open(i, hzOf(midi)));
        if (this.racks.size && !this.api.prepare_racks(this.racks.size)) throw Error("Too many tracks");
        const ensemblePtr = ensemble ? this.api.ensemble_init(rate, MAX_VOICES) : 0;
        if (ensemble && !ensemblePtr) throw Error("Unsupported ensemble");
        if (ensemblePtr) {
            this.ensembleBuffer = new Float32Array(this.api.memory.buffer, ensemblePtr, 128);
            for (let slot = MAX_VOICES - 1; slot >= 0; slot--) this.freeSlots.push(slot);
        }
        this.buffer = new Float32Array(this.api.memory.buffer, ptr, ptr ? 128 : 0);
        this.owners = new Array(score.tuning.length);
        score.tuning.forEach((_, i) => {
            this.api.set_string_rack(i, this.racks.get(score.tracks[i])!.id, score.staves[i]);
        });
        this.setStrokes(score);
        const { pitches: p = [] } = score;
        for (let i = 0; i + 4 < p.length; i += 5) this.pitches.set(this.key(p[i], p[i + 1], p[i + 2], p[i + 3]), p[i + 4] / 2 ** 14);
    }

    /** Also while it plays, when a strumming pattern changes. */
    setStrokes({ events: e, strokes }: Pick<StringScore, "events" | "strokes">) {
        this.fingers.clear();
        this.cursors.clear();
        const movements = new Map<string | number, { finger: Finger; tick: number }[]>();
        for (let i = 0; i + 6 < e.length; i += 7) {
            const id = this.key(e[i], e[i + 1], e[i + 2], e[i + 3]);
            const group = this.fingers.get(id) ?? [];
            const finger = { slot: e[i + 4], fret: e[i + 5], flags: e[i + 6], feel: feelOf(e[i], e[i + 1]) };
            group.push(finger);
            this.fingers.set(id, group);
            const movement = strokes?.[i / 7] ?? `${e[i]}:${e[i + 1]}`;
            movements.set(movement, [...movements.get(movement) ?? [], { finger, tick: e[i + 1] }]);
        }
        this.fingerstyle = new Set(fingerstyleTracks([...movements.values()].map((notes) => ({
            track: this.score.tracks[notes[0].finger.slot],
            slots: notes.filter(({ tick }) => tick === notes[0].tick).map(({ finger }) => finger.slot),
        }))));
        for (const notes of movements.values()) this.orderStroke(notes);
    }

    /** The pick crosses the strings one after another: down from the lowest, up from the highest. */
    private orderStroke(notes: { finger: Finger; tick: number }[]) {
        const isUp = notes.some(({ finger }) => finger.flags & UP);
        // alphaTab already spreads the notes of a written brush
        const isSpread = notes.some(({ tick }) => tick !== notes[0].tick);
        notes.sort((a, b) => isUp ? a.finger.slot - b.finger.slot : b.finger.slot - a.finger.slot);
        notes.forEach(({ finger }, i) => {
            finger.order = i;
            finger.size = notes.length;
            finger.isSpread = isSpread;
        });
    }

    private key(track: number, tick: number, channel: number, key: number) {
        return `${track}:${tick}:${channel}:${key}`;
    }

    /** The pitch wheel that a hand would give to this step of a bend or a vibrato, from 0 to 1 */
    pitch(track: number, tick: number, channel: number, key: number): number | undefined {
        return this.pitches.get(this.key(track, tick, channel, key));
    }

    find(track: number, tick: number, channel: number, key: number) {
        if (this.tick !== tick) {
            this.cursors.clear();
            this.tick = tick;
        }
        const id = this.key(track, tick, channel, key);
        const group = this.fingers.get(id);
        if (!group) return;
        if (group.length === 1) return group[0];
        const at = this.cursors.get(id) ?? 0;
        this.cursors.set(id, (at + 1) % group.length);
        return group[at];
    }

    start(finger: Finger, hz: number, velocity: number, program: number, profile: StringProfile, seed: number) {
        const { slot, order = 0, size = 1, isSpread, feel = { late: 0, force: 1 } } = finger;
        let { fret, flags } = finger;
        const previous = this.owners[slot];
        // The program of harmonics writes them where they sound
        if (program === 31 && !(flags & HARMONIC)) flags |= HARMONIC | NATURAL << HARMONIC_KIND | 12 << HARMONIC_INTERVAL;
        const kind = (flags >> HARMONIC_KIND) & 7;
        const interval = (flags >> HARMONIC_INTERVAL) & 63;
        // A pinch without a place still squeals, over the note itself
        if (kind === PINCH && !interval) flags |= 24 << HARMONIC_INTERVAL;
        // The finger only touches the string of a natural harmonic: all of it vibrates
        if (kind === NATURAL && interval) fret = 0;
        // Frets, fingers and old strings are never exactly in tune: a few cents,
        // always the same at each place of the neck, and a little from the hand.
        const cents = fret > 0 ? quirk(slot, 7) + 1.2 * quirk(slot * 64 + fret, 11) + 0.5 * quirk(seed, slot) : quirk(slot, 7);
        // The model has the pitch of the whole string, and its harmonics are where physics puts them
        const tuning = 2 ** (cents / 1200 - interval / 12);
        hz *= tuning;
        const legato = !!(flags & LEGATO) && !!previous && !previous.isDone && this.api.connect(slot, hz);
        // An old note-off must never damp the next note of the same string.
        if (previous) previous.isDone = true;
        if (!legato) {
            const mute = (flags & DEAD) ? 1 : profile.muted || (flags & PALM_MUTE) ? 0.79 : 0;
            // Up, the hand is lighter and hardly reaches the low strings. Down, it loses a little on the way
            const isBass = program === 33 || program === 34;
            const hasFlesh = program === 25 && this.fingerstyle.has(this.score.tracks[slot]);
            const force = hasFlesh ? 1 : (flags & UP) ? 0.92 * (1 - 0.13 * Math.max(0, order - 2)) : 1 - 0.03 * order;
            const strength = velocity * force * feel.force * ((flags & GHOST) ? 0.55 : (flags & LEGATO) ? 0.72 : 1);
            const pos = (flags & SLAP) ? 0.055 : hasFlesh ? 0.21 : profile.pluck * ((flags & UP) ? 0.88 : 1);
            this.api.set_technique(slot, hasFlesh ? (flags | FLESH) >>> 0 : flags);
            // Several strings at once shake the amplifier without any of them taking over
            this.api.set_feedback(slot, this.loudness(this.score.tracks[slot]) * (size > 1 ? 0.35 : 1));
            const rest = size > 1 ? STRUM_REST : previous?.fret === fret ? REPEAT_REST : LINE_REST;
            const across = isSpread || hasFlesh ? 0 : order * profile.strum * (1 + 0.3 * quirk(seed, 23 + order));
            this.api.set_wait(slot, Math.round(this.rate * (REACH + feel.late + across + 0.0012 * (1 + quirk(seed, 41)))), Math.round(this.rate * rest));
            this.api.attack(slot, hz, fret, isBass && !(flags & SLAP) ? Math.max(pos, 0.2) : pos, isBass ? BASS_PICKUP : profile.pickup, strength, mute, seed + slot * 503, program);
        }
        const voice = new RustVoice(
            this,
            slot,
            hz,
            !!(flags & DEAD),
            fret,
            tuning,
            !!(flags & (DEAD | PALM_MUTE)) || !!profile.muted,
            !!(flags & LET_RING) && !(flags & (DEAD | PALM_MUTE)),
            program === 35 ? 0 : flags,
        );
        this.shift(voice, previous, program, seed);
        this.owners[slot] = voice;
        for (const other of this.owners) if (other && other !== voice && this.sameHand(other, voice)) other.follow(voice);
        return voice;
    }

    /** The hand moves along the neck, and at times a finger squeaks on a wound string that it still touches. */
    private shift(to: RustVoice, previous: RustVoice | undefined, program: number, seed: number) {
        if (!to.fret || to.muted) return;
        const isAcoustic = program === 24 || program === 25 || program === 32;
        const from = [previous, ...this.owners].find((other) =>
            other && other !== to && other.fret && !other.muted && other.isTouched && this.score.tuning[other.slot] < 53 && this.sameHand(other, to) &&
            Math.abs(other.place - to.fret) > 1
        );
        if (!from || quirk(seed, 61) > (isAcoustic ? 0.5 : -0.1)) return;
        const distance = Math.abs(placeOf(from.place) - placeOf(to.fret));
        const seconds = 0.05 + 0.03 * (1 + quirk(seed, 67));
        this.api.scrape(from.slot, distance / seconds, seconds, isAcoustic ? 0.9 : 0.55);
    }

    private sameHand(a: RustVoice, b: RustVoice) {
        const { tracks, staves } = this.score;
        return tracks[a.slot] === tracks[b.slot] && staves[a.slot] === staves[b.slot];
    }

    /** The note that this hand has just started on another string, if any. */
    latest(voice: RustVoice) {
        return this.owners.find((other) => other && other !== voice && !other.isReleased && other.age <= GESTURE * this.rate && this.sameHand(other, voice));
    }

    /** The hand stops playing: it also quiets the strings that it had left ringing. */
    rest(voice: RustVoice) {
        const hand = this.owners.filter((other): other is RustVoice => !!other && !other.isDone && this.sameHand(other, voice));
        // Another voice of the same hand still holds a note
        if (hand.some((other) => !other.isReleased)) return;
        for (const other of hand) if (!other.letRing) other.touch(HAND);
    }

    /**
     * What becomes of a string whose note has ended when the hand plays another one.
     * The finger stays where it is while the hand does not have to move, so the
     * string sounds until it is picked again, whatever the amplifier.
     */
    passing(from: RustVoice, to: RustVoice): number {
        if (from.muted || to.muted) return HAND;
        return !from.fret || !to.fret || Math.abs(from.place - to.fret) <= 3 ? RING : LIFT;
    }

    setTone(track: number, tone?: Tone, impulse?: Impulse) {
        const rack = this.racks.get(track);
        if (!rack) return;
        if (tone && impulse && !loadImpulse(this.api, rack.id, impulse)) {
            tone = { ...tone, cabinet: 0 };
        }
        rack.tone = tone ? readTone(tone) : undefined;
        if (rack.program >= 0) this.setProgram(track, rack.program, true);
    }

    startEnsemble(track: number, program: number, key: number, hz: number, velocity: number, seed: number, drum: boolean, tick = -1) {
        if (!this.freeSlots.length || !this.api.ensemble_supports(program, key, Number(drum))) return;
        const slot = this.freeSlots[this.freeSlots.length - 1];
        const pitch = drum ? hzOf(key) : hz;
        const { late, force } = tick < 0 ? { late: 0, force: 1 } : feelOf(track, tick, drum ? 0.6 : 1);
        // Two limbs, or two fingers, never land together
        const apart = tick < 0 ? 0 : 0.0015 * quirk(seed, 47);
        // Two blows on the same drum are never as strong
        const strength = tick < 0 ? velocity : Math.min(1, velocity * force * (1 + (drum ? 0.06 : 0.03) * quirk(seed, 53)));
        if (this.api.ensemble_start(slot, program, key, pitch, strength, seed, Number(drum), track)) {
            this.freeSlots.pop();
            return new EnsembleVoice(this, slot, pitch, drum, velocity, this.freeSlots, tick < 0 ? 0 : Math.round(this.rate * Math.max(0, REACH + late + apart)));
        }
    }

    /** Seconds that a drummer is late for this blow, and how strong it is. Everything sounds as late as the strings. */
    blow(track: number, tick: number, velocity: number, seed: number): { wait: number; velocity: number } {
        if (tick < 0) return { wait: 0, velocity };
        const { late, force } = feelOf(track, tick, 0.6);
        return { wait: REACH + late + 0.0015 * quirk(seed, 47), velocity: velocity * force * (1 + 0.06 * quirk(seed, 53)) };
    }

    setProgram(track: number, program: number, changed = false) {
        const rack = this.racks.get(track);
        if (!rack || (!changed && rack.program === program)) return;
        rack.program = program;
        const { amp, drive, tone, chorus, delay, order, bypass, cabinet, resonance, gate, pedal, bass, mid, treble, flanger, reverb, pickup, blend } = rack.tone ?? scoreTone(program);
        // Fingertips give less than a pick, and a record makes up for it
        rack.trim = trimOf(program, amp) * (program === 25 && this.fingerstyle.has(track) ? 1.7 : 1);
        // A legacy manual board can still request the amplifier from the score.
        this.api.set_rack(rack.id, amp || presets[program]?.tone.amp || 1, drive / 100, tone / 100, chorus / 100, delay / 100);
        this.api.set_board(rack.id, packOrder(order.filter((id) => id < 6)), bypass, cabinet, resonance / 100);
        this.api.set_order(rack.id, packOrder(order.slice(0, 8)), packOrder(order.slice(8)));
        this.api.set_fx(rack.id, gate / 100, pedal / 100, bass / 100, mid / 100, treble / 100, flanger / 100, reverb / 100, pickup, blend / 100);
    }

    /** Driven rhythm guitars are recorded twice and spread wide. The Rust path imitates that take. */
    doubled(track: number): boolean {
        const rack = this.racks.get(track);
        if (!rack || rack.program < 0) return false;
        const amp = (rack.tone ?? scoreTone(rack.program)).amp || presets[rack.program]?.tone.amp || 1;
        return amp === 3 || amp === 4;
    }

    /** What the amplifier of a track gives back to its strings, from 0 to 1 */
    private loudness(track: number): number {
        const rack = this.racks.get(track);
        if (!rack || !this.doubled(track)) return 0;
        const { amp, drive } = rack.tone ?? scoreTone(rack.program);
        return (amp === 3 ? 0.55 : 1) * Math.min(1, drive / 60);
    }

    process(track: number, mono: Float32Array, frames: number) {
        const rack = this.racks.get(track);
        if (!rack || rack.program < 0) return;
        for (let i = 0; i < frames; i += 128) {
            const n = Math.min(frames - i, 128);
            for (let j = 0; j < n; j++) this.buffer[j] = mono[i + j];
            this.api.process_rack(rack.id, n);
            for (let j = 0; j < n; j++) {
                if (!Number.isFinite(this.buffer[j])) throw Error("Non-finite insert output");
                mono[i + j] = this.buffer[j] * rack.trim;
            }
        }
    }

    clear() {
        this.api.reset();
        for (const owner of this.owners) if (owner) owner.isDone = true;
        this.owners.fill(undefined);
        this.cursors.clear();
        this.elapsed = this.samples = this.overruns = 0;
    }

    /** Three successive 100 ms windows that cannot keep up. Never count wall time between callbacks. */
    overBudget(frames: number, ms: number) {
        this.samples += frames;
        this.elapsed += ms;
        if (this.samples < this.rate / 10) return false;
        this.overruns = this.elapsed * this.rate > 1000 * this.samples ? this.overruns + 1 : 0;
        this.samples = this.elapsed = 0;
        return this.overruns >= 3;
    }
}

/** A slot belongs to one note, including its release, until the voice is recycled. */
export class EnsembleVoice {
    private release = 0;
    constructor(readonly bank: StringBank, private slot: number, private pitch: number, private drum: boolean, readonly velocity: number, private freeSlots: number[], private wait = 0) {}

    dispose() {
        if (this.slot >= 0) this.freeSlots.push(this.slot);
        this.slot = -1;
    }

    end(quick = false) {
        this.release = quick ? 2 : Math.max(1, this.release);
    }

    render(out: Float32Array, frames: number, hz: number, gain: number) {
        const { api, ensembleBuffer: buffer } = this.bank;
        if (!buffer?.length) throw Error("Detached ensemble buffer");
        if (!this.drum) this.pitch = hz;
        // Everything sounds as late as the strings, which need that time for the pick
        const start = Math.min(this.wait, frames);
        this.wait -= start;
        out.fill(0, 0, start);
        for (let i = start; i < frames; i += buffer.length) {
            const n = Math.min(frames - i, buffer.length);
            const alive = api.ensemble_render(this.slot, n, this.pitch, this.release);
            for (let j = 0; j < n; j++) {
                if (!Number.isFinite(buffer[j])) throw Error("Non-finite ensemble sample");
                out[i + j] = gain * buffer[j];
            }
            if (!alive) return false;
        }
        return true;
    }
}

export class RustVoice {
    isDone = false;
    isReleased = false;
    age = 0;
    private since = 0;
    private isResting = false;
    private hold = HAND;
    private slides = false;
    private comesIn = false;
    /** Slides of the score that are still to come, as `SLIDE_END` writes them */
    private moves: number[] = [];
    private steps: { at: number; pitch: number; force: number }[] = [];
    /** MIDI pitch where the finger is, since when, and when it gets there */
    private base = NaN;
    private moved = 0;
    private travel = 0;
    private busy = 0;
    /** Noise of the finger along the string, once it moves */
    private rub?: { speed: number; seconds: number };
    /** The finger is already there, and alphaTab is not */
    private waits = false;
    private leaves = false;

    constructor(
        readonly bank: StringBank,
        readonly slot: number,
        private hz: number,
        private dead: boolean,
        readonly fret: number,
        private tuning: number,
        readonly muted: boolean,
        readonly letRing: boolean,
        flags = 0,
    ) {
        this.slides = !!(flags & SLIDE);
        this.comesIn = !!(flags & SLIDE_IN);
        this.moves = [(flags >> SLIDE_END) & 63, (flags >> SLIDE_THEN) & 63].filter((move) => move && move !== 32);
    }

    /** The fret where the finger is by now: a slide may have taken it away */
    get place() {
        return this.fret + this.travel;
    }

    /** The finger has just left it, or is still there */
    get isTouched() {
        return !this.isReleased || this.since <= GESTURE * this.bank.rate;
    }

    /** The score ends the note. How it goes quiet depends on where the music goes next. */
    release() {
        if (this.isDone || this.isReleased || this.bank.invalid) return;
        this.isReleased = true;
        if (this.letRing) return this.touch(RING);
        const next = this.bank.latest(this);
        this.touch(next ? this.bank.passing(this, next) : HAND);
        this.isResting = !next;
    }

    /** Another note of the same hand starts. */
    follow(next: RustVoice) {
        if (!this.isReleased || this.isDone || this.letRing) return;
        const isGesture = this.since <= GESTURE * this.bank.rate;
        if (isGesture || this.hold === RING) this.touch(this.bank.passing(this, next));
        if (isGesture) this.isResting = false;
    }

    touch(hold: number) {
        if (this.isDone || this.bank.invalid) return;
        this.hold = hold;
        this.bank.api.damp(this.slot, hold);
    }

    /**
     * alphaTab moves the pitch evenly during half of the note. A hand waits and
     * then goes fast, so the pitch only tells when and where the slide ends.
     */
    private slide(pitch: number): boolean {
        const { rate } = this.bank;
        if (this.steps.length || this.age < this.busy) return true;
        this.base = Number.isNaN(this.base) ? pitch : this.base;
        const offset = pitch - this.base;
        if (this.comesIn) {
            if (Math.abs(offset) < 0.005) return this.age < this.moved + 0.03 * rate;
            // It starts some frets away and moves at once, or has just been taken there
            const isAway = Math.abs(offset) < 2;
            const from = isAway ? this.base : pitch;
            const to = isAway ? this.base + Math.sign(offset) * SLIDE_IN_FRETS : this.base;
            this.comesIn = false;
            this.bank.api.retune(this.slot, hzOf(from) * this.tuning, 1);
            this.go(from, to, this.age + rate * (REACH + 0.03 + FRET_TIME * SLIDE_IN_FRETS));
            // alphaTab is still on its way
            this.waits = true;
            return true;
        }
        if (this.waits) {
            if (Math.abs(offset) > 0.05) return true;
            this.waits = false;
        }
        const [move] = this.moves;
        if (!move) return false;
        if (Math.abs(offset) < 0.01) {
            this.moved = this.age;
            return false;
        }
        if (move === SLIDE_DOWN || move === SLIDE_UP) {
            const frets = move === SLIDE_UP ? 4 : -clamp(this.fret - 1, 1, 4);
            this.moves = [];
            this.travel += frets;
            this.go(this.base, this.base + frets, this.age + rate * FRET_TIME * Math.abs(frets));
            this.leaves = true;
            return true;
        }
        const part = offset / (move - 32);
        if (part < 0) {
            this.moves = [];
            return false;
        }
        // Enough of the way to know how long all of it takes
        if (part < 0.12) return true;
        this.moves.shift();
        this.travel += move - 32;
        this.go(this.base, this.base + move - 32, this.moved + (this.age - this.moved) / part);
        this.waits = true;
        return true;
    }

    /** Plans the frets that the finger crosses to be there in time. */
    private go(from: number, to: number, end: number) {
        const { rate } = this.bank;
        const frets = Math.max(1, Math.round(Math.abs(to - from)));
        // Over a long way the finger flies over the frets, and hardly presses the string
        const light = Math.min(1, 4 / frets);
        const pace = FRET_TIME * Math.sqrt(4 / Math.max(4, frets)) * rate;
        end = Math.max(this.age, end - 0.006 * rate);
        const start = Math.max(this.age, end - pace * (frets - 1));
        // The finger starts to move before it gets to the first fret
        if (start - 0.04 * rate > this.age) this.steps.push({ at: start - 0.04 * rate, pitch: from, force: 0.3 });
        for (let i = 1; i <= frets; i++) {
            const uneven = i > 1 && i < frets ? 0.22 * quirk(this.slot * 64 + this.fret, 71 + i) : 0;
            this.steps.push({ at: start + (end - start) * (i - 1 + uneven) / Math.max(1, frets - 1), pitch: from + (to - from) * i / frets, force: light * (to > from ? 1 : 0.6) });
        }
        this.base = to;
        this.busy = end;
        const seconds = Math.max(0.03, (end - this.steps[0].at) / rate);
        this.rub = { speed: placeOf(this.fret) * Math.abs(1 - 2 ** ((from - to) / 12)) / seconds, seconds };
    }

    private step() {
        while (this.steps.length && this.steps[0].at <= this.age) {
            const { pitch, force } = this.steps.shift()!;
            if (this.rub) this.bank.api.scrape(this.slot, this.rub.speed, this.rub.seconds, 0.35);
            this.rub = undefined;
            this.hz = hzOf(pitch) * this.tuning;
            this.bank.api.cross_fret(this.slot, this.hz, force);
            // The finger lets the string go before it stops
            if (this.leaves && this.steps.length === 1) this.touch(LIFT);
        }
    }

    tune(hz: number) {
        if (this.slides) {
            if (this.isDone || this.isReleased || this.leaves || this.slide(midiOf(hz))) return;
            if (!this.moves.length && !this.comesIn) this.slides = false;
        }
        hz *= this.tuning;
        // A bend that comes later on the same channel is not for a string left ringing
        if (!this.isDone && this.hz !== hz && (!this.isReleased || this.hold === HAND)) {
            this.hz = hz;
            this.bank.api.retune(this.slot, hz, 128);
        }
    }

    render(out: Float32Array, frames: number, gain: number) {
        if (this.isDone) return;
        if (this.dead && this.age >= this.bank.rate * (0.022 + REACH)) this.release();
        if (this.steps.length) this.step();
        this.age += frames;
        if (this.isReleased && (this.since += frames) > GESTURE * this.bank.rate && this.isResting) {
            this.isResting = false;
            this.bank.rest(this);
        }
        const { buffer, api } = this.bank;
        if (!buffer.length) throw Error("Detached audio buffer");
        for (let i = 0; i < frames; i += buffer.length) {
            const n = Math.min(frames - i, buffer.length);
            this.isDone = !api.render_one(this.slot, n, gain);
            for (let j = 0; j < n; j++) {
                if (!Number.isFinite(buffer[j])) throw Error("Non-finite guitar sample");
            }
            for (let j = 0; j < n; j++) out[i + j] += gain * buffer[j];
            if (this.isDone) break;
        }
    }
}
