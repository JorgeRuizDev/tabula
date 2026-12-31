/** What a score says that can be looked for in a recording: every note for the sync, and one track in detail for its bends. */
import type { model } from "@coderline/alphatab";
import type { Event } from "../pitch/pitch.ts";
import type { BarMap, PlayedBar } from "../player/bar-map.ts";
import { beatTicks, writtenClock } from "./media-map.ts";

type Score = Pick<model.Score, "tracks">;

function* beatsOf(track: model.Track, bar: number): Generator<model.Beat> {
    for (const staff of track.staves) {
        for (const voice of staff.bars[bar]?.voices ?? []) {
            for (const beat of voice.beats) {
                if (!beat.graceType && !beat.isRest) yield beat;
            }
        }
    }
}

/** A beat of the meter, in playback order */
export interface TabBeat {
    tick: number;
    /** Seconds at the written tempo */
    time: number;
    bar: PlayedBar;
    /** Which time that bar is played, zero-based */
    pass: number;
    isFirst: boolean;
}

export function readBeats(map: BarMap): TabBeat[] {
    const clock = writtenClock(map);
    const passes = new Map<number, number>();
    return map.bars.flatMap((bar) => {
        const pass = passes.get(bar.index) ?? 0;
        passes.set(bar.index, pass + 1);
        const beats: TabBeat[] = [];
        for (let tick = bar.start; tick < bar.end; tick += beatTicks(bar)) {
            beats.push({ tick, time: clock(tick) / 1000, bar, pass, isFirst: tick === bar.start });
        }
        return beats;
    });
}

/** Notes and hits of all the tracks, in the order they are played, in seconds at the written tempo. */
export function readEvents(score: Score, map: BarMap): Event[] {
    const clock = writtenClock(map);
    const events = new Map<string, Event>();
    for (const played of map.bars) {
        for (const track of score.tracks) {
            const isPercussion = track.staves.some((staff) => staff.isPercussion);
            for (const beat of beatsOf(track, played.index)) {
                const notes = beat.notes.filter((note) => !note.isTieDestination && (isPercussion || !note.isDead));
                const start = played.start + beat.playbackStart;
                for (const note of notes) {
                    const midi = isPercussion ? null : note.realValue;
                    const key = `${start} ${midi}`;
                    const event = { start: clock(start) / 1000, end: clock(start + beat.playbackDuration) / 1000, midi, weight: isPercussion ? 0.7 : 1 / Math.sqrt(notes.length) };
                    const same = events.get(key);
                    // Doubled notes are heard as one
                    events.set(key, same ? { ...same, end: Math.max(same.end, event.end), weight: Math.max(same.weight, event.weight) } : event);
                }
            }
        }
    }
    return [...events.values()].sort((a, b) => a.start - b.start);
}

/** Point of a written pitch line. Ticks from the start of the note, and cents over the fret. */
export type LinePoint = [tick: number, cents: number];

export interface WrittenNote {
    /** Ticks from the start of its bar */
    tick: number;
    /** Including the notes tied to it */
    ticks: number;
    string: number;
    fret: number;
    midi: number;
    /** Bend and whammy bar. Without them, flat. */
    line: LinePoint[];
    bend: boolean;
    vibrato: boolean;
    tremolo: boolean;
}

/** The points of a bend go from 0 to 60, in quarters of a tone. */
function addLine(line: LinePoint[], from: number, ticks: number, points: model.BendPoint[] | null) {
    for (const { offset, value } of points ?? []) {
        line.push([from + (offset / 60) * ticks, value * 50]);
    }
}

/** Notes that start in a bar of a track. Tied notes go on with the first one, also in the next bars. */
export function readNotes(track: model.Track, bar: number): WrittenNote[] {
    const notes: WrittenNote[] = [];
    if (track.staves.some((staff) => staff.isPercussion)) return notes;
    for (const beat of beatsOf(track, bar)) {
        for (const first of beat.notes) {
            if (first.isTieDestination || first.isDead) continue;
            const line: LinePoint[] = [];
            let ticks = 0;
            let vibrato = false;
            let tremolo = false;
            for (let note: model.Note | null = first; note; note = note.tieDestination) {
                const { playbackDuration } = note.beat;
                addLine(line, ticks, playbackDuration, note.hasBend ? note.bendPoints : note.beat.hasWhammyBar ? note.beat.whammyBarPoints : null);
                ticks += playbackDuration;
                vibrato ||= note.vibrato > 0 || note.beat.vibrato > 0;
                tremolo ||= note.beat.isTremolo;
            }
            const bend = line.some(([, cents]) => cents !== 0);
            notes.push({
                tick: beat.playbackStart,
                ticks,
                string: first.string,
                fret: first.fret,
                midi: first.realValue,
                line: bend ? line : [[0, 0]],
                bend,
                vibrato,
                tremolo,
            });
        }
    }
    return notes.sort((a, b) => a.tick - b.tick || b.midi - a.midi);
}

export function hasTechnique(note: WrittenNote): boolean {
    return note.bend || note.vibrato || note.tremolo;
}
