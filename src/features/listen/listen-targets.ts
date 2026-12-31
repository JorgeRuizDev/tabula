/**
 * What the musician has to play, from the score (R45, R49): when each attack comes and which pitch it has.
 * Values are the ones that sound: tuning, capo and transposition of the score, and once the one of the practice.
 */
import type { model } from "@coderline/alphatab";
import type { BarMap } from "../player/bar-map.ts";
import type { Unjudged } from "./listen-match.ts";
import { type Technique, techniqueOf } from "./listen-technique.ts";
import { readNotes } from "../sync/score-notes.ts";

// Values of alphaTab, which is only loaded with the player
const LEGATO_SLIDE = 2;
/** Swing by its number in the score: length of the beats that it changes, and part of the pair that the first one takes */
const SWING: Record<number, { ticks: number; first: number }> = {
    1: { ticks: 240, first: 2 / 3 },
    2: { ticks: 480, first: 2 / 3 },
    3: { ticks: 240, first: 3 / 4 },
    4: { ticks: 480, first: 3 / 4 },
    5: { ticks: 240, first: 1 / 4 },
    6: { ticks: 480, first: 1 / 4 },
};

/** An attack of a written bar */
export interface WrittenTarget {
    /** Ticks from the start of the bar to where it sounds */
    offset: number;
    /** Where its beat is written. With swing it sounds elsewhere. */
    beat: number;
    /** Null when the pitch is not judged */
    midi: number | null;
    noPitch?: Unjudged;
    noRhythm?: Unjudged;
    /** Its technique can sound like more attacks */
    isLoose?: boolean;
    /** Its bend or vibrato, judged once it has rung */
    technique?: Technique;
}

export interface TargetPlace extends WrittenTarget {
    /** Of the played bar and the offset: a repeat gives another one */
    key: string;
    tick: number;
    /** Written bar, zero-based */
    bar: number;
    /** One-based */
    pass: number;
}

const isLegato = (note: model.Note) => note.isHammerPullDestination || note.isLeftHandTapped || (note.slideOrigin?.slideOutType as number) === LEGATO_SLIDE;
const isRinging = (beat: model.Beat, at: number) => beat.playbackStart < at && beat.playbackStart + beat.playbackDuration > at;

/** Ticks of the bar where a beat sounds. The model of the score has no swing: alphaTab adds it when it plays. */
function soundOf(beat: model.Beat): number {
    const start = Math.round(beat.playbackStart);
    const swing = SWING[beat.voice.bar.masterBar.tripletFeel];
    const { previousBeat } = beat;
    if (!swing || !previousBeat || previousBeat.voice !== beat.voice || start % (swing.ticks * 2) !== swing.ticks) {
        return start;
    }
    const isPair = beat.playbackDuration === swing.ticks && previousBeat.playbackDuration === swing.ticks && previousBeat.playbackStart === start - swing.ticks;
    return isPair ? start - swing.ticks + Math.round(2 * swing.ticks * swing.first) : start;
}

/** The attacks of a bar. Notes struck at once are one. */
export function readTargets(track: model.Track, bar: number, transpose = 0): WrittenTarget[] {
    const struck = new Map<number, { beat: model.Beat; notes: model.Note[]; hasGrace: boolean; isPercussion: boolean }>();
    const beats = track.staves.flatMap((staff) => staff.bars[bar]?.voices ?? []).flatMap((voice) => {
        let hasGrace = false;
        for (const beat of voice.beats) {
            if (beat.graceType) {
                hasGrace = true;
                continue;
            }
            const notes = beat.notes.filter((note) => !note.isTieDestination);
            if (notes.length) {
                const offset = soundOf(beat);
                const same = struck.get(offset);
                struck.set(offset, {
                    beat,
                    notes: [...same?.notes ?? [], ...notes],
                    hasGrace: hasGrace || !!same?.hasGrace,
                    isPercussion: voice.bar.staff.isPercussion,
                });
            }
            hasGrace = false;
        }
        return voice.beats;
    });
    let inBar: ReturnType<typeof readNotes> | undefined;
    const written = () => inBar ??= readNotes(track, bar);
    return [...struck].sort(([a], [b]) => a - b).map(([offset, { beat, notes, hasGrace, isPercussion }]): WrittenTarget => {
        const [note] = notes;
        const isBrushed = !!beat.brushType;
        const isRepeated = beat.isTremolo || note.isTrill;
        const slides = notes.some(({ slideInType, slideOutType }) => slideInType || slideOutType);
        const isLoose = hasGrace || isRepeated || slides || (isBrushed && notes.length > 1) || undefined;
        const without = (noPitch: Unjudged): WrittenTarget => ({ offset, beat: beat.playbackStart, midi: null, noPitch, isLoose });
        if (notes.every(isLegato)) {
            return { offset, beat: beat.playbackStart, midi: null, noPitch: "legato", noRhythm: "legato", isLoose: true };
        }
        if (isPercussion) {
            return without("percussion");
        }
        if (notes.every(({ isDead }) => isDead)) {
            return without("muted");
        }
        // Another string that is still sounding makes it one too
        const others = beats.filter((other) => isRinging(other, beat.playbackStart) || (other.playbackStart < beat.playbackStart && other.notes.some(({ isLetRing }) => isLetRing)));
        if (notes.length > 1 || others.some((other) => other.notes.some(({ string }) => !note.isStringed || string !== note.string))) {
            return without("chord");
        }
        if (note.harmonicType || slides || isRepeated || beat.hasWhammyBar) {
            return without("technique");
        }
        // A single note is listened to once it has rung: how long it lasted, and its bend and vibrato
        const found = note.isStringed ? written().find(({ tick, string }) => tick === beat.playbackStart && string === note.string) : undefined;
        if (found && !isLoose) {
            const technique = techniqueOf(found, note.realValue + transpose);
            // While it bends the pitch is another one: that of its attack is told by the analyzer too
            return technique.bend
                ? { offset, beat: beat.playbackStart, midi: null, noPitch: "technique", technique }
                : { offset, beat: beat.playbackStart, midi: note.realValue + transpose, technique };
        }
        if (note.hasBend) {
            return without("technique");
        }
        return { offset, beat: beat.playbackStart, midi: note.realValue + transpose, isLoose };
    });
}

/** The attacks of the whole song, in the order it is played. */
export function placeTargets(track: model.Track, map: BarMap, transpose = 0): TargetPlace[] {
    const written = new Map<number, WrittenTarget[]>();
    const passes = new Map<number, number>();
    return map.bars.flatMap(({ index, start }) => {
        const pass = (passes.get(index) ?? 0) + 1;
        passes.set(index, pass);
        if (!written.has(index)) {
            written.set(index, readTargets(track, index, transpose));
        }
        return written.get(index)!.map((target) => ({ ...target, key: `${start}:${target.offset}`, tick: start + target.offset, bar: index, pass }));
    });
}

export interface SoundingNote {
    /** Ticks */
    from: number;
    to: number;
    midi: number;
}

/** Every note with a pitch that the synthesizer plays. */
export function readSounds(tracks: model.Track[], map: BarMap, transpose = 0): SoundingNote[] {
    const staves = tracks.flatMap((track) => track.staves).filter((staff) => !staff.isPercussion);
    return map.bars.flatMap(({ index, start }) =>
        staves.flatMap((staff) => staff.bars[index]?.voices ?? []).flatMap((voice) => voice.beats).flatMap((beat) =>
            beat.notes.map((note) => ({ from: start + beat.playbackStart, to: start + beat.playbackStart + beat.playbackDuration, midi: note.realValue + transpose }))
        )
    );
}
