/**
 * Beginner mode (R78): what comes along the fixed neck, in the order the song is played. Plain data: no DOM, no player.
 *
 * A bar that is strummed, with three strings or more at once or with a pattern, comes as chords with their strokes.
 * The rest comes as single notes on their strings. Each one has the key of what Listen judges (`TargetPlace.key`).
 */
import type { model } from "@coderline/alphatab";
import type { BarMap } from "../player/bar-map.ts";
import { readTargets } from "../listen/listen-targets.ts";
import { type Fingering, readAttacks, readFingering } from "../strum/strum-score.ts";
import { guideFor, patternFor, type Stroke, type StrumBook } from "../strum/strum.ts";
import type { KaraokeLine } from "./beginner-lyrics.ts";

/** Strings at once that make a chord */
const CHORD_STRINGS = 3;

export interface LaneChord {
    kind: "chord";
    /** Playback ticks */
    tick: number;
    stroke: Exclude<Stroke, "none">;
    accent: boolean;
    fingering: Fingering;
    /** The first stroke of a chord, where its name is shown */
    isNew: boolean;
    /** Of the attack that Listen judges, empty for a stroke of a pattern with no note under it */
    key: string;
}

export type Technique = "H" | "P" | "slide";

export interface LaneNote {
    kind: "note";
    tick: number;
    /** Ticks it sounds, with the notes tied to it */
    duration: number;
    /** From the highest string, 0, as the tab is drawn */
    string: number;
    fret: number;
    isDead: boolean;
    /** How it comes from the previous note of its string */
    technique: Technique | null;
    key: string;
}

export type LaneEvent = LaneChord | LaneNote;

export interface Lane {
    strings: number;
    events: LaneEvent[];
    /** Starts of the played bars, for the lines across the neck */
    bars: number[];
    /** The lyrics of the song, sung under the neck */
    lyrics?: KaraokeLine[];
}

/** A named chord is the same one while the name lasts, although each stroke takes other strings */
const sameShape = (a: Fingering, b: Fingering) => a.name || b.name ? a.name === b.name : String(a.frets) === String(b.frets);

function beatsAt(track: model.Track, bar: number, start: number): model.Beat[] {
    return track.staves.flatMap((staff) => staff.bars[bar]?.voices ?? []).flatMap((voice) => voice.beats)
        .filter((beat) => !beat.graceType && beat.playbackStart === start);
}

function techniqueOf(note: model.Note): Technique | null {
    if (note.isHammerPullDestination) {
        const origin = note.hammerPullOrigin;
        return origin && origin.fret > note.fret ? "P" : "H";
    }
    return note.slideOrigin ? "slide" : null;
}

/** Ticks of a note with the ones tied to it */
function tiedLength(note: model.Note): number {
    let ticks = note.beat.playbackDuration;
    for (let next = note.tieDestination; next; next = next.tieDestination) ticks += next.beat.playbackDuration;
    return ticks;
}

/** @returns Whether the bar is strummed, and the attacks that Listen judges with their keys */
function readBar(track: model.Track, book: StrumBook, index: number, start: number) {
    const targets = readTargets(track, index).map((target) => {
        const notes = beatsAt(track, index, target.beat).flatMap((beat) => beat.notes).filter((note) => note.isStringed);
        return { ...target, notes, key: `${start}:${target.offset}` };
    });
    const chords = targets.filter(({ notes }) => notes.filter((note) => !note.isDead && !note.isTieDestination).length >= CHORD_STRINGS);
    const isStrummed = !!patternFor(book, track.index, index) || (chords.length > 0 && chords.length * 2 >= targets.length);
    return { targets, isStrummed };
}

export function buildLane(track: model.Track, map: BarMap, book: StrumBook): Lane {
    const strings = track.staves[0]?.tuning.length ?? 0;
    const events: LaneEvent[] = [];
    if (!strings || track.staves.every((staff) => staff.isPercussion)) {
        return { strings: 0, events, bars: map.bars.map(({ start }) => start) };
    }
    let lastChord: LaneChord | undefined;
    for (const played of map.bars) {
        const { targets, isStrummed } = readBar(track, book, played.index, played.start);
        if (isStrummed) {
            const guide = guideFor(book, track.index, played.index, played, readAttacks(track, played.index));
            for (const step of guide.steps) {
                if (step.stroke === "none") continue;
                const fingering = readFingering(track, played.index, step.tick);
                const isNew = !lastChord || !sameShape(lastChord.fingering, fingering);
                const key = targets.find(({ beat }) => beat === step.tick)?.key ?? "";
                lastChord = { kind: "chord", tick: played.start + step.tick, stroke: step.stroke, accent: !!step.accent, fingering, isNew, key };
                events.push(lastChord);
            }
            continue;
        }
        for (const { offset, notes, key } of targets) {
            for (const note of notes) {
                const string = strings - note.string;
                if (string < 0 || string >= strings) continue;
                if (note.isTieDestination) continue;
                events.push({ kind: "note", tick: played.start + offset, duration: tiedLength(note), string, fret: note.fret, isDead: note.isDead, technique: techniqueOf(note), key });
            }
        }
        lastChord = undefined;
    }
    events.sort((a, b) => a.tick - b.tick);
    return { strings, events, bars: map.bars.map(({ start }) => start) };
}

/** The chord in force at a tick and the next other one, for the diagrams. */
export function chordsAround(lane: Lane, tick: number): { current: LaneChord | null; next: LaneChord | null } {
    let current: LaneChord | null = null;
    let next: LaneChord | null = null;
    for (const event of lane.events) {
        if (event.kind !== "chord") {
            // Single notes put the chord away
            if (event.tick <= tick) current = null;
            continue;
        }
        if (event.tick <= tick) {
            current = event;
        } else if (!current || !sameShape(event.fingering, current.fingering)) {
            next = event;
            break;
        }
    }
    return { current, next };
}

/** Index of the first event that ends after the tick, to draw from there. */
export function firstAfter(lane: Lane, tick: number): number {
    let low = 0;
    let high = lane.events.length;
    while (low < high) {
        const middle = (low + high) >> 1;
        if (lane.events[middle].tick < tick) low = middle + 1;
        else high = middle;
    }
    return low;
}
