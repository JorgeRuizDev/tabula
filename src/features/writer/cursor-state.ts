/**
 * What the writer shows about the place of its cursor: the status line, and which buttons of
 * the writing bar are on there.
 */
import * as alphaTab from "@coderline/alphatab";
import { noteName } from "@/shared/music/pitch.ts";
import * as chords from "./chords.ts";
import * as ops from "./score-ops.ts";
import * as mk from "./score-marks.ts";
import type { Place } from "./score-ops.ts";

type Score = alphaTab.model.Score;

/** The figure of a beat as it is read: "1/8." or "1/16 (3:2)" */
function figureOf(beat: alphaTab.model.Beat): string {
    const tuplet = beat.tupletNumerator > 0 ? ` (${beat.tupletNumerator}:${beat.tupletDenominator})` : "";
    return ops.durationName(beat.duration) + ".".repeat(beat.dots) + tuplet;
}

/** What a beat holds, from the string of the cursor */
function contentOf(beat: alphaTab.model.Beat, note: alphaTab.model.Note | null | undefined): string {
    if (beat.isEmpty) return "empty";
    if (beat.isRest) return "rest";
    if (note) return `fret ${note.fret}`;
    const count = beat.notes.length;
    return count === 1 ? "1 note" : `${count} notes`;
}

/** The status line: track, bar, beat, string and what is there */
export function describePlace(score: Score, p: Place) {
    const track = score.tracks[p.track];
    const staff = track.staves[p.staff];
    const strings = ops.stringCount(staff);
    const beat = ops.beatOf(score, p);
    const note = ops.noteOf(score, p);
    const master = score.masterBars[p.bar];
    return {
        track: track.name || `Track ${p.track + 1}`,
        bar: p.bar + 1,
        bars: score.masterBars.length,
        beat: p.beat + 1,
        beats: staff.bars[p.bar].voices[p.voice]?.beats.length ?? 0,
        voice: p.voice + 1,
        strings,
        line: strings - p.string + 1,
        stringName: strings ? noteName(ops.openNote(staff, p.string)).replace(/-?\d+$/, "") : "",
        figure: beat ? figureOf(beat) : "",
        content: beat ? contentOf(beat, note) : "",
        hasNote: !!note,
        meter: `${master.timeSignatureNumerator}/${master.timeSignatureDenominator}`,
        anacrusis: score.masterBars[0].isAnacrusis,
    };
}

export type PlaceInfo = ReturnType<typeof describePlace>;

/** Every mark the beat, the note and the bar of the cursor have on */
export function marksAtCursor(score: Score | null, p: Place): Record<string, unknown> {
    if (!score) return {};
    const beat = ops.beatOf(score, p);
    const note = ops.noteOf(score, p);
    const master = score.masterBars[p.bar];
    const { model } = alphaTab;
    return {
        duration: beat?.duration,
        dot: (beat?.dots ?? 0) > 0,
        triplet: beat?.tupletNumerator === 3,
        rest: !!beat?.isRest && !beat.isEmpty,
        tremolo: !!beat?.tremoloSpeed,
        grace: !!beat && beat.graceType !== model.GraceType.None,
        pickDown: beat?.pickStroke === model.PickStroke.Down,
        pickUp: beat?.pickStroke === model.PickStroke.Up,
        chord: !!beat?.chordId,
        text: !!beat?.text,
        scale: !!chords.readScale(beat?.text),
        tie: !!note?.isTieDestination,
        dead: !!note?.isDead,
        ghost: !!note?.isGhost,
        palmMute: !!note?.isPalmMute,
        letRing: !!note?.isLetRing,
        staccato: !!note?.isStaccato,
        hammer: !!note?.isHammerPullOrigin,
        accent: note?.accentuated === model.AccentuationType.Normal,
        heavyAccent: note?.accentuated === model.AccentuationType.Heavy,
        slide: !!note && note.slideOutType !== model.SlideOutType.None,
        bend: !!note && note.bendType !== model.BendType.None,
        vibrato: !!note && note.vibrato !== model.VibratoType.None,
        harmonic: !!note && note.harmonicType !== model.HarmonicType.None,
        section: !!master?.section,
        repeatStart: !!master?.isRepeatStart,
        repeatEnd: (master?.repeatCount ?? 0) > 0,
        tempo: (master?.tempoAutomations.length ?? 0) > 0,
        ...mk.marksAt(score, p),
    };
}

/** Buttons named as the mark they show */
const SAME_NAME = [
    "dot",
    "triplet",
    "rest",
    "tie",
    "dead",
    "ghost",
    "palmMute",
    "letRing",
    "hammer",
    "slide",
    "bend",
    "vibrato",
    "accent",
    "heavyAccent",
    "staccato",
    "harmonic",
    "pickDown",
    "pickUp",
    "chord",
    "scale",
    "section",
    "repeatStart",
    "repeatEnd",
    "tempo",
    "tenuto",
    "stringNumber",
    "leftFinger",
    "rightFinger",
    "ottava8va",
    "ottava8vb",
    "stemsUp",
    "stemsDown",
    "simile",
    "simileDouble",
    "direction",
    "tripletFeel",
];

/** Which buttons of the writing bar are on, from the marks at the cursor */
export function pressedButtons(marks: Record<string, unknown>): Record<string, boolean> {
    const on: Record<string, boolean> = Object.fromEntries(SAME_NAME.map((id) => [id, !!marks[id]]));
    for (const figure of ops.DURATIONS) on[`duration${figure}`] = marks.duration === figure;
    on.tremolo16 = !!marks.tremolo;
    on.graceBefore = !!marks.grace;
    // A scale diagram is written as a text, but it is not one for the musician
    on.text = !!marks.text && !marks.scale;
    return on;
}
