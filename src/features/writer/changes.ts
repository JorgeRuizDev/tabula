/**
 * The changes of the writer that are one call each, by the id of their action, with the name
 * the history gives them. The writer looks an action up here before its own cases.
 */
import * as alphaTab from "@coderline/alphatab";
import * as ops from "./score-ops.ts";
import * as fx from "./score-effects.ts";
import * as form from "./score-form.ts";
import type { Outcome, Place, Selection } from "./score-ops.ts";

type Score = alphaTab.model.Score;
type Note = alphaTab.model.Note;
type Settings = alphaTab.Settings;

/** A change on the note or the beat of the cursor */
export type NoteChange = (s: Score, p: Place, settings: Settings) => Outcome;
/** A change on every selected beat */
export type BeatChange = (s: Score, sel: Selection, settings: Settings) => Outcome;

export const NOTE_CHANGES: Record<string, [string, NoteChange]> = {
    noteLeft: ["Note moved back", (s, p) => ops.moveInTime(s, p, -1)],
    noteRight: ["Note moved forward", (s, p) => ops.moveInTime(s, p, 1)],
    noteUpPitch: ["String above, same pitch", (s, p) => ops.moveToString(s, p, 1, "pitch")],
    noteDownPitch: ["String below, same pitch", (s, p) => ops.moveToString(s, p, -1, "pitch")],
    noteUpFret: ["String above, same fret", (s, p) => ops.moveToString(s, p, 1, "fret")],
    noteDownFret: ["String below, same fret", (s, p) => ops.moveToString(s, p, -1, "fret")],
    fretUp: ["One fret up", (s, p) => ops.shiftFret(s, p, 1)],
    fretDown: ["One fret down", (s, p) => ops.shiftFret(s, p, -1)],
    octaveUp: ["One octave up", (s, p) => ops.shiftFret(s, p, 12)],
    octaveDown: ["One octave down", (s, p) => ops.shiftFret(s, p, -12)],
    triplet: ["Triplet", (s, p) => ops.toggleTuplet(s, p, 3)],
    tie: ["Tie", (s, p) => ops.toggleTie(s, p)],
    tieBeat: ["Beat tied", (s, p) => fx.toggleTieBeat(s, p)],
    fermata: ["Fermata", (s, p) => ops.toggleFermata(s, p)],
    insertBefore: ["Beat inserted before", (s, p) => ops.insertBeat(s, p, false)],
    insertAfter: ["Beat inserted after", (s, p) => ops.insertBeat(s, p, true)],
    fillRests: ["Bar completed with rests", (s, p) => ops.fillRests(s, p)],
    fixBar: ["Bar length fixed", (s, p) => form.fixBarDuration(s, p)],
    dead: ["Dead note", (s, p) => ops.toggleNoteFlag(s, p, "isDead")],
    ghost: ["Ghost note", (s, p) => ops.toggleNoteFlag(s, p, "isGhost")],
    palmMute: ["Palm mute", (s, p) => ops.toggleNoteFlag(s, p, "isPalmMute")],
    letRing: ["Let ring", (s, p) => ops.toggleNoteFlag(s, p, "isLetRing")],
    staccato: ["Staccato", (s, p) => ops.toggleNoteFlag(s, p, "isStaccato")],
    accent: ["Accent", (s, p) => ops.toggleAccent(s, p, false)],
    heavyAccent: ["Heavy accent", (s, p) => ops.toggleAccent(s, p, true)],
    hammer: ["Hammer-on or pull-off", (s, p) => ops.toggleHammer(s, p)],
    slide: ["Slide", (s, p) => ops.toggleSlide(s, p)],
    slideShift: ["Slide with a new attack", (s, p) => fx.toggleSlideOut(s, p, "shift")],
    slideInBelow: ["Slide in from below", (s, p) => fx.toggleSlideIn(s, p, true)],
    slideInAbove: ["Slide in from above", (s, p) => fx.toggleSlideIn(s, p, false)],
    slideOutDown: ["Slide out downwards", (s, p) => fx.toggleSlideOut(s, p, "outDown")],
    slideOutUp: ["Slide out upwards", (s, p) => fx.toggleSlideOut(s, p, "outUp")],
    trill: ["Trill", (s, p) => fx.toggleTrill(s, p)],
    harmonic: ["Natural harmonic", (s, p) => fx.toggleHarmonic(s, p, "natural")],
    artificialHarmonic: ["Artificial harmonic", (s, p) => fx.toggleHarmonic(s, p, "artificial")],
    vibrato: ["Vibrato", (s, p) => ops.toggleVibrato(s, p, false)],
    wideVibrato: ["Wide vibrato", (s, p) => ops.toggleVibrato(s, p, true)],
    duplicateBar: ["Bar copied over the next one", (s, p, settings) => form.duplicateBarInTrack(s, p, settings)],
};

/** Whether a note has the technique of a change: these go on every selected note at once */
export const NOTE_MARKS: Record<string, (note: Note) => boolean> = (() => {
    const { AccentuationType, SlideOutType, SlideInType, HarmonicType, VibratoType } = alphaTab.model;
    return {
        dead: (n) => n.isDead,
        ghost: (n) => n.isGhost,
        palmMute: (n) => n.isPalmMute,
        letRing: (n) => n.isLetRing,
        staccato: (n) => n.isStaccato,
        accent: (n) => n.accentuated === AccentuationType.Normal,
        heavyAccent: (n) => n.accentuated === AccentuationType.Heavy,
        hammer: (n) => n.isHammerPullOrigin,
        slide: (n) => n.slideOutType === SlideOutType.Legato,
        slideShift: (n) => n.slideOutType === SlideOutType.Shift,
        slideOutDown: (n) => n.slideOutType === SlideOutType.OutDown,
        slideOutUp: (n) => n.slideOutType === SlideOutType.OutUp,
        slideInBelow: (n) => n.slideInType === SlideInType.IntoFromBelow,
        slideInAbove: (n) => n.slideInType === SlideInType.IntoFromAbove,
        trill: (n) => n.trillValue >= 0,
        harmonic: (n) => n.harmonicType === HarmonicType.Natural,
        artificialHarmonic: (n) => n.harmonicType === HarmonicType.Artificial,
        vibrato: (n) => n.vibrato === VibratoType.Slight,
        wideVibrato: (n) => n.vibrato === VibratoType.Wide,
    };
})();

/** Marks that score-marks puts on the selected notes by itself */
export const ON_SELECTED_NOTES = new Set(["tenuto", "stringNumber", "leftFinger", "rightFinger"]);

/** Changes that sound once done, so that the musician hears what changed */
export const HEARD = new Set(["noteUpPitch", "noteDownPitch", "noteUpFret", "noteDownFret", "fretUp", "fretDown", "octaveUp", "octaveDown", "dead", "ghost", "harmonic", "artificialHarmonic", "bend"]);

/** A change on each selected note: done when it could be done on at least one of them */
export function onEveryNote(s: Score, sel: Selection, change: (s: Score, p: Place) => Outcome, only?: (p: Place) => boolean): Outcome {
    let firstError: string | undefined;
    let done = false;
    for (const at of ops.selectedNotes(s, sel)) {
        if (!ops.noteOf(s, at) || (only && !only(at))) continue;
        const { error } = change(s, at);
        if (error) firstError ??= error;
        else done = true;
    }
    if (done) return {};
    return { error: firstError ?? "Select notes first: rests take no technique" };
}

/** A technique on every selected note, or off every one when all of them had it */
export function toggleOnNotes(s: Score, sel: Selection, has: (note: Note) => boolean, change: (s: Score, p: Place) => Outcome): Outcome {
    const withNote = ops.selectedNotes(s, sel).filter((at) => ops.noteOf(s, at));
    const everyOne = withNote.length > 0 && withNote.every((at) => has(ops.noteOf(s, at)!));
    return onEveryNote(s, sel, change, (at) => has(ops.noteOf(s, at)!) === everyOne);
}

export const BEAT_CHANGES: Record<string, [string, BeatChange]> = {
    shorter: ["Shorter figure", (s, sel) => ops.stepDuration(s, sel, false)],
    longer: ["Longer figure", (s, sel) => ops.stepDuration(s, sel, true)],
    dot: ["Dot", (s, sel) => ops.toggleDots(s, sel, 1)],
    doubleDot: ["Double dot", (s, sel) => ops.toggleDots(s, sel, 2)],
    rest: ["Rest", (s, sel) => ops.makeRests(s, sel)],
    graceBefore: ["Grace note before the beat", (s, sel) => fx.toggleGrace(s, sel, false)],
    graceOn: ["Grace note on the beat", (s, sel) => fx.toggleGrace(s, sel, true)],
    crescendo: ["Crescendo", (s, sel) => fx.toggleCrescendo(s, sel, false)],
    decrescendo: ["Diminuendo", (s, sel) => fx.toggleCrescendo(s, sel, true)],
    whammy: ["Whammy bar dive", (s, sel) => fx.toggleWhammy(s, sel)],
    barVibrato: ["Vibrato with the bar", (s, sel) => fx.toggleBeatVibrato(s, sel, false)],
    wideBarVibrato: ["Wide vibrato with the bar", (s, sel) => fx.toggleBeatVibrato(s, sel, true)],
    tremolo8: ["Tremolo picking in eighths", (s, sel) => fx.toggleTremolo(s, sel, 1)],
    tremolo16: ["Tremolo picking in sixteenths", (s, sel) => fx.toggleTremolo(s, sel, 2)],
    tremolo32: ["Tremolo picking in thirty-seconds", (s, sel) => fx.toggleTremolo(s, sel, 3)],
    wahOpen: ["Wah open", (s, sel) => fx.toggleWah(s, sel, true)],
    wahClosed: ["Wah closed", (s, sel) => fx.toggleWah(s, sel, false)],
    pickDown: ["Downstroke", (s, sel) => fx.togglePickStroke(s, sel, true)],
    pickUp: ["Upstroke", (s, sel) => fx.togglePickStroke(s, sel, false)],
    brushDown: ["Strum down", (s, sel) => fx.toggleBrush(s, sel, "brushDown")],
    brushUp: ["Strum up", (s, sel) => fx.toggleBrush(s, sel, "brushUp")],
    arpeggioDown: ["Arpeggio down", (s, sel) => fx.toggleBrush(s, sel, "arpeggioDown")],
    arpeggioUp: ["Arpeggio up", (s, sel) => fx.toggleBrush(s, sel, "arpeggioUp")],
    rasgueado: ["Rasgueado", (s, sel) => fx.toggleRasgueado(s, sel)],
    tap: ["Tapping", (s, sel) => fx.toggleBeatFlag(s, sel, "tap")],
    slap: ["Slap", (s, sel) => fx.toggleBeatFlag(s, sel, "slap")],
    pop: ["Pop", (s, sel) => fx.toggleBeatFlag(s, sel, "pop")],
    deadSlap: ["Dead slap", (s, sel) => fx.toggleBeatFlag(s, sel, "deadSlapped")],
    golpeFinger: ["Golpe with a finger", (s, sel) => fx.toggleGolpe(s, sel, false)],
    golpeThumb: ["Golpe with the thumb", (s, sel) => fx.toggleGolpe(s, sel, true)],
    clone: ["Repeated to the end of the bar", (s, sel, settings) => ops.cloneToBarEnd(s, sel, settings)],
};
