/**
 * How each note of the score is played, for the string models of the synthesizer.
 *
 * alphaTab writes palm mutes and dead notes into the MIDI only as shorter notes,
 * and hammer-ons only as softer ones. The models can sound them as they are, so
 * the page writes down, while alphaTab makes the MIDI, the technique of each note
 * that starts, by its track, tick and key, and the worker looks it up when the
 * note arrives. It relies on internals of alphaTab 1.8.4, as `track-bus.ts`.
 */

import { clamp } from "@/shared/math.ts";
import { bentPitch, isDrawn, type Segment, shakenPitch } from "./finger-pitch.ts";

export const PALM_MUTE = 1;
export const DEAD = 2;
export const HARMONIC = 4;
/** Hammer-on, pull-off or tapped: the string sounds without being picked again */
export const LEGATO = 8;
export const GHOST = 16;
/** Slapped or popped, on a bass */
export const SLAP = 32;
/** The score asks for the string to sound on after the note */
export const LET_RING = 64;
/** The pick moves up. `strokes.ts` works it out */
export const UP = 128;
/** `HarmonicType` of alphaTab in three bits, and the semitones of the harmonic over its string in six */
export const HARMONIC_KIND = 8;
export const HARMONIC_INTERVAL = 12;
/** The finger slides along the string at the start or at the end of the note */
export const SLIDE = 2048;
/** Where that slide ends, in six bits: semitones from the note plus 32, or one of the two below */
export const SLIDE_END = 18;
/** Where it goes next, in the same way */
export const SLIDE_THEN = 24;
/** It also comes from another place */
export const SLIDE_IN = 2 ** 30;
/** It leaves the note for nowhere in particular */
export const SLIDE_DOWN = 1, SLIDE_UP = 2;

export interface ArticulationsMessage {
    cmd: "tabula.setArticulations";
    /** Track, tick, key and flags of each note with any, one after the other */
    notes: number[];
}

/** `HarmonicType.None` */
const NO_HARMONIC = 0;

// deno-lint-ignore no-explicit-any
type AlphaTab = any;

interface Note {
    string?: number;
    fret?: number;
    stringTuning?: number;
    isPalmMute: boolean;
    isDead: boolean;
    isGhost: boolean;
    isLetRing?: boolean;
    harmonicType: number;
    harmonicPitch?: number;
    slideInType?: number;
    slideOutType?: number;
    slideTarget?: Note | null;
    realValue?: number;
    hasBend?: boolean;
    bendStyle?: number;
    vibrato?: number;
    isTieDestination?: boolean;
    tieOrigin?: Note | null;
    hammerPullOrigin: unknown;
    isLeftHandTapped?: boolean;
    beat: {
        hasWhammyBar?: boolean;
        tap?: boolean;
        slap?: boolean;
        pop?: boolean;
        voice: { bar: { staff: { isPercussion: boolean; track?: { index: number }; index?: number; tuning?: number[]; capo?: number; transpositionPitch?: number } } };
    };
}

/** As alphaTab does, a bend or the whammy bar takes the place of the slide. */
function slideOf(note: Note): number {
    const out = note.slideOutType ?? 0;
    // From 5 on, it is the pick that scrapes the string
    if (note.hasBend || note.beat.hasWhammyBar || !(note.slideInType || (out && out < 5))) return 0;
    const to = (from: Note) => 32 + clamp((from.slideTarget?.realValue ?? from.realValue ?? 0) - (from.realValue ?? 0), -29, 29);
    const isJoined = (from: Note) => from.slideOutType === 1 || from.slideOutType === 2;
    const end = isJoined(note) ? to(note) : out === 3 ? SLIDE_UP : out === 4 ? SLIDE_DOWN : 0;
    // The note where a legato slide ends is not picked, so its own slide belongs to this one
    const next = out === 2 && note.slideTarget;
    const then = next && !next.hasBend && !next.beat.hasWhammyBar && isJoined(next) ? to(next) : 0;
    return SLIDE | (end << SLIDE_END) | (then << SLIDE_THEN) | (note.slideInType ? SLIDE_IN : 0);
}

export function flagsOf(note: Note): number {
    if (note.beat.voice.bar.staff.isPercussion) {
        return 0;
    }
    return (note.isPalmMute ? PALM_MUTE : 0) |
        (note.isDead ? DEAD : 0) |
        (note.harmonicType !== NO_HARMONIC ? HARMONIC : 0) |
        (note.hammerPullOrigin || note.isLeftHandTapped || note.beat.tap ? LEGATO : 0) |
        (note.isGhost ? GHOST : 0) |
        (note.beat.slap || note.beat.pop ? SLAP : 0) |
        (note.isLetRing ? LET_RING : 0) |
        slideOf(note) |
        (note.harmonicType << HARMONIC_KIND) | (Math.max(0, note.harmonicPitch ?? 0) << HARMONIC_INTERVAL);
}

/** What alphaTab is about to do with the pitch of a note, in its own units */
interface Hand {
    tempo: number;
    segments: Segment[];
    shake?: { at: number; base: number; amplitude: number };
    /** Track, tick, channel and key of each step */
    written: [number, number, number, number][];
}

const GRADUAL = 1;

/** The steps of a bend or a vibrato, as a hand does them */
function* playedPitches(note: Note, { tempo, segments, shake, written }: Hand, units: { _pitchValuePerSemitone: number; getPitchWheel(value: number): number }) {
    if (!written.length || !(note.hasBend || shake)) return;
    const center = units.getPitchWheel(0), semitone = units._pitchValuePerSemitone;
    const start = written[0][1];
    const shift = start - (segments[0]?.at ?? shake!.at);
    const ms = (ticks: number) => ticks * 60000 / (tempo * 960);
    const moves = segments.map(({ at, length, from, to }) => ({ at: ms(at), length: ms(length), from: (from - center) / semitone, to: (to - center) / semitone }));
    if (note.hasBend && (!moves.length || note.bendStyle === GRADUAL || isDrawn(moves))) return;
    const seed = start * 0.37 + written[0][3];
    const last = moves.at(-1);
    // alphaTab forgets the vibrato of a bent note
    const top = last && note.vibrato ? moves.findLast(({ from, to }) => from !== to) : undefined;
    for (const [track, tick, channel, key] of written) {
        const time = ms(tick - shift);
        const depth = note.vibrato === 2 ? 0.8 : 0.4;
        let pitch: number;
        if (note.hasBend) {
            pitch = bentPitch(moves, time);
            if (top && time > top.at + 200) pitch = shakenPitch({ base: pitch, depth, goesOn: false, seed }, time - top.at - 200);
        } else {
            pitch = shakenPitch({ base: shake!.base / 2, depth: 0.8 * shake!.amplitude, goesOn: !!note.isTieDestination, seed }, time - ms(shake!.at));
        }
        yield* [track, tick, channel, key, center + pitch * semitone];
    }
}

let latest: number[] = [];

/** Slots are physical strings, even for equal pitches on different staves. */
export interface StringScore {
    tuning: number[];
    tracks: number[];
    staves: number[];
    // track, tick, channel, MIDI key, slot, fret, technique
    events: Float64Array;
    /** Beat of the score of each event. It stays in the page */
    beats?: unknown[];
    /** Track, tick, channel, key and value of the bends and vibratos of alphaTab, as a hand plays them */
    pitches?: Float64Array;
    /** Movement of the pick that strikes each event */
    strokes?: number[];
}

let lastScore: StringScore = { tuning: [], tracks: [], staves: [], events: new Float64Array() };
export function stringScore(): StringScore {
    return lastScore;
}

/** Keeps what alphaTab generates from now on. Call it before the score is loaded. */
export function collectArticulations(alphaTab: AlphaTab): void {
    const { MidiFileGenerator, AlphaSynthMidiFileHandler } = alphaTab.midi;
    const generator = MidiFileGenerator.prototype;
    if (generator.tabulaArticulations) {
        return;
    }
    generator.tabulaArticulations = true;
    let notes: number[] | null = null;
    let current: Note | null = null;
    const slots = new Map<string, number>();
    const candidates = new Set<number>();
    let tuning: number[] = [], tracks: number[] = [], staves: number[] = [], events: number[] = [], beats: unknown[] = [], pitches: number[] = [];
    /** Of the note that alphaTab is writing */
    let hand: Hand | null = null;

    const { generate, _generateNote, _generateBendValues, _generateVibratorWithParams } = generator;
    generator.generate = function (...args: unknown[]) {
        notes = [];
        slots.clear();
        candidates.clear();
        tuning = [];
        tracks = [];
        staves = [];
        events = [];
        beats = [];
        pitches = [];
        try {
            return generate.apply(this, args);
        } finally {
            latest = notes;
            lastScore = { tuning, tracks, staves, events: new Float64Array(events), beats, pitches: new Float64Array(pitches) };
            events = [];
            pitches = [];
            notes = null;
        }
    };
    generator._generateNote = function (note: Note, start: number, duration: unknown, tempo: number, ...args: unknown[]) {
        current = note;
        hand = { tempo, segments: [], written: [] };
        try {
            return _generateNote.call(this, note, start, duration, tempo, ...args);
        } finally {
            if (notes) { for (const x of playedPitches(note, hand, MidiFileGenerator)) pitches.push(x); }
            current = null;
            hand = null;
        }
    };
    generator._generateBendValues = function (at: number, length: number, from: number, to: number, ...args: unknown[]) {
        hand?.segments.push({ at, length, from, to });
        // A hand moves faster than the steps of alphaTab
        const usual = MidiFileGenerator._millisecondsPerBreakpoint;
        if (current?.hasBend && candidates.has(current.beat.voice.bar.staff.track?.index ?? -1)) MidiFileGenerator._millisecondsPerBreakpoint = 10;
        try {
            return _generateBendValues.call(this, at, length, from, to, ...args);
        } finally {
            MidiFileGenerator._millisecondsPerBreakpoint = usual;
        }
    };
    generator._generateVibratorWithParams = function (at: number, length: number, phase: number, base: number, amplitude: number, ...args: unknown[]) {
        if (hand) hand.shake = { at, base, amplitude };
        return _generateVibratorWithParams.call(this, at, length, phase, base, amplitude, ...args);
    };
    const handler = AlphaSynthMidiFileHandler.prototype;
    const { addProgramChange } = handler;
    handler.addProgramChange = function (track: number, tick: number, channel: number, program: number) {
        if (notes && program >= 24 && program <= 37) candidates.add(track);
        return addProgramChange.call(this, track, tick, channel, program);
    };
    const { addNoteBend } = handler;
    handler.addNoteBend = function (this: { tickShift?: number }, track: number, tick: number, channel: number, key: number, value: number) {
        if (hand && candidates.has(track)) hand.written.push([track, tick + (this.tickShift ?? 0), channel, key]);
        return addNoteBend.call(this, track, tick, channel, key, value);
    };
    const { addNote } = handler;
    handler.addNote = function (this: { tickShift?: number }, track: number, start: number, length: number, key: number, velocity: number, channel: number) {
        const flags = notes && current ? flagsOf(current) : 0;
        if (notes && candidates.has(track) && current && current.string && current.string > 0 && current.fret !== undefined && current.fret >= 0 && current.fret <= 48) {
            const staff = current.beat.voice.bar.staff;
            const index = (staff.tuning?.length ?? 0) - current.string;
            if (!staff.isPercussion && staff.tuning && index >= 0 && staff.tuning.every(Number.isFinite)) {
                const id = `${track}:${staff.index ?? 0}`;
                let first = slots.get(id);
                if (first === undefined) {
                    // Even strings that are never picked can resonate. alphaTab stores the highest string first.
                    first = tuning.length;
                    slots.set(id, first);
                    for (const midi of staff.tuning) {
                        tuning.push(midi + (staff.capo ?? 0) - (staff.transpositionPitch ?? 0));
                        tracks.push(track);
                        staves.push(staff.index ?? 0);
                    }
                }
                events.push(track, start + (this.tickShift ?? 0), channel, key, first + index, current.fret, flags);
                beats.push(current.beat);
            }
        }
        if (flags) {
            notes!.push(track, start + (this.tickShift ?? 0), key, flags);
        }
        return addNote.call(this, track, start, length, key, velocity, channel);
    };
}

/** What the last MIDI generated in this page needs. */
export function articulationsMessage(): ArticulationsMessage {
    return { cmd: "tabula.setArticulations", notes: latest };
}

/** In the worker: the techniques of the notes, by where they start */
export class ArticulationTable {
    private flags = new Map<string, number>();

    set(notes: number[]): void {
        this.flags.clear();
        for (let i = 0; i + 3 < notes.length; i += 4) {
            this.flags.set(`${notes[i]}:${notes[i + 1]}:${notes[i + 2]}`, notes[i + 3]);
        }
    }

    find(track: number, tick: number, key: number): number {
        return this.flags.size ? this.flags.get(`${track}:${tick}:${key}`) ?? 0 : 0;
    }
}
