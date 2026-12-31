/**
 * Techniques, articulations, dynamics, chords and texts of the score editor (F15, R30, R31).
 * Each one goes on and off with the same action, as in the catalog of 02 bis.
 */
import { model } from "@coderline/alphatab";
import { beatOf, maxFret, noteOf, openNote, type Outcome, type Place, selectedBeats, type Selection, staffOf, step } from "./score-ops.ts";
import { detectChord, fingerings, readScale, type ScaleMark, scaleText } from "./chords.ts";

/** Chords that the editor adds have ids with this, so it only removes its own. Scores saved before Tabula have the other one. */
const CHORD_PREFIX = "tabula-";
const CHORD_PREFIXES = [CHORD_PREFIX, "mytabs-"];

type Score = model.Score;
type Beat = model.Beat;
type Note = model.Note;

const fail = (error: string): Outcome => ({ error });
const NO_NOTE = "There is no note on this string";

function withNote(score: Score, place: Place, change: (note: Note, beat: Beat) => string | void): Outcome {
    const beat = beatOf(score, place);
    const note = noteOf(score, place);
    if (!beat || !note) return fail(NO_NOTE);
    const error = change(note, beat);
    return error ? fail(error) : {};
}

/** Beats of the selection that sound: rests and empty beats take no technique */
function playedBeats(score: Score, selection: Selection): Beat[] {
    return selectedBeats(score, selection).filter((beat) => beat.notes.length > 0);
}

function withBeats(score: Score, selection: Selection, change: (beats: Beat[]) => void): Outcome {
    const beats = playedBeats(score, selection);
    if (!beats.length) return fail("Write a note first: rests take no technique");
    change(beats);
    return {};
}

/** Same value on all of them, or none when all had it already */
function toggleAll<T>(beats: Beat[], read: (beat: Beat) => T, write: (beat: Beat, value: T) => void, on: T, off: T) {
    const value = beats.every((beat) => read(beat) === on) ? off : on;
    for (const beat of beats) write(beat, value);
}

// ---------------------------------------------------------------- On a note

export type SlideOut = "legato" | "shift" | "outDown" | "outUp";
const SLIDE_OUT: Record<SlideOut, model.SlideOutType> = {
    legato: model.SlideOutType.Legato,
    shift: model.SlideOutType.Shift,
    outDown: model.SlideOutType.OutDown,
    outUp: model.SlideOutType.OutUp,
};

function nextOnString(score: Score, place: Place): Note | undefined {
    const next = step(staffOf(score, place), place.voice, place, 1);
    return next ? beatOf(score, { ...place, ...next })?.notes.find((note) => note.string === place.string) : undefined;
}

/** Slide to the next note (legato or with a new attack), or out of the note downwards or upwards */
export function toggleSlideOut(score: Score, place: Place, kind: SlideOut): Outcome {
    return withNote(score, place, (note) => {
        const type = SLIDE_OUT[kind];
        if (note.slideOutType === type) {
            note.slideOutType = model.SlideOutType.None;
            return;
        }
        if ((kind === "legato" || kind === "shift") && !nextOnString(score, place)) return "A slide needs a note on the same string in the next beat";
        note.slideOutType = type;
    });
}

/** Slide into the note from below or from above */
export function toggleSlideIn(score: Score, place: Place, fromBelow: boolean): Outcome {
    return withNote(score, place, (note) => {
        const type = fromBelow ? model.SlideInType.IntoFromBelow : model.SlideInType.IntoFromAbove;
        note.slideInType = note.slideInType === type ? model.SlideInType.None : type;
    });
}

export type BendKind = "bend" | "release" | "bendRelease" | "prebend";
/** Points of each bend, in quarter tones over the 60 steps of the note */
const BENDS: Record<BendKind, [model.BendType, (q: number) => [number, number][]]> = {
    bend: [model.BendType.Bend, (q) => [[0, 0], [15, q], [60, q]]],
    release: [model.BendType.Release, (q) => [[0, q], [30, q], [60, 0]]],
    // A Guitar Pro file keeps at most 4 points of a bend
    bendRelease: [model.BendType.BendRelease, (q) => [[0, 0], [20, q], [40, q], [60, 0]]],
    prebend: [model.BendType.Prebend, (q) => [[0, q], [60, q]]],
};

/** Bend of a quarter (1), half (2) or whole tone (4), and back (B) */
export function setBend(score: Score, place: Place, kind: BendKind | null, quarters = 4): Outcome {
    return withNote(score, place, (note) => {
        note.bendPoints = [];
        note.bendType = model.BendType.None;
        if (!kind) return;
        const [type, points] = BENDS[kind];
        note.bendType = type;
        for (const [offset, value] of points(quarters)) note.addBendPoint(new model.BendPoint(offset, value));
    });
}

export function toggleBend(score: Score, place: Place): Outcome {
    const note = noteOf(score, place);
    if (!note) return fail(NO_NOTE);
    return setBend(score, place, note.bendType === model.BendType.None ? "bend" : null);
}

/** Trill with the note two frets above, in sixteenths */
export function toggleTrill(score: Score, place: Place): Outcome {
    return withNote(score, place, (note) => {
        if (note.trillValue >= 0) {
            note.trillValue = -1;
            return;
        }
        note.trillValue = note.fret + 2;
        note.trillSpeed = model.Duration.Sixteenth;
    });
}

export function toggleHarmonic(score: Score, place: Place, type: "natural" | "artificial" | "pinch" | "tap"): Outcome {
    const types = { natural: model.HarmonicType.Natural, artificial: model.HarmonicType.Artificial, pinch: model.HarmonicType.Pinch, tap: model.HarmonicType.Tap };
    return withNote(score, place, (note) => {
        const value = types[type];
        if (note.harmonicType === value) {
            note.harmonicType = model.HarmonicType.None;
            return;
        }
        note.harmonicType = value;
        note.harmonicValue = type === "natural" ? note.fret : 12;
    });
}

// ---------------------------------------------------------------- On the beat

/** A grace note before the beat or on it (G, Ctrl+Alt+G) */
export function toggleGrace(score: Score, selection: Selection, onBeat: boolean): Outcome {
    const type = onBeat ? model.GraceType.OnBeat : model.GraceType.BeforeBeat;
    return withBeats(score, selection, (beats) => {
        // The figure stays as it is, so taking it away gives back the same beat
        toggleAll(beats, (beat) => beat.graceType, (beat, value) => beat.graceType = value, type, model.GraceType.None);
    });
}

export const DYNAMICS = ["ppp", "pp", "p", "mp", "mf", "f", "ff", "fff"] as const;
export type Dynamic = typeof DYNAMICS[number];

export function setDynamics(score: Score, selection: Selection, dynamic: Dynamic): Outcome {
    const D = model.DynamicValue;
    const value = { ppp: D.PPP, pp: D.PP, p: D.P, mp: D.MP, mf: D.MF, f: D.F, ff: D.FF, fff: D.FFF }[dynamic];
    return withBeats(score, selection, (beats) => {
        for (const beat of beats) {
            beat.dynamics = value;
            for (const note of beat.notes) note.dynamics = value;
        }
    });
}

export function toggleCrescendo(score: Score, selection: Selection, decrescendo: boolean): Outcome {
    const type = decrescendo ? model.CrescendoType.Decrescendo : model.CrescendoType.Crescendo;
    return withBeats(score, selection, (beats) => toggleAll(beats, (beat) => beat.crescendo, (beat, value) => beat.crescendo = value, type, model.CrescendoType.None));
}

export function togglePickStroke(score: Score, selection: Selection, down: boolean): Outcome {
    const type = down ? model.PickStroke.Down : model.PickStroke.Up;
    return withBeats(score, selection, (beats) => toggleAll(beats, (beat) => beat.pickStroke, (beat, value) => beat.pickStroke = value, type, model.PickStroke.None));
}

/** Soft strum (brush) or arpeggio, downwards or upwards */
export function toggleBrush(score: Score, selection: Selection, kind: "brushDown" | "brushUp" | "arpeggioDown" | "arpeggioUp"): Outcome {
    const types = { brushDown: model.BrushType.BrushDown, brushUp: model.BrushType.BrushUp, arpeggioDown: model.BrushType.ArpeggioDown, arpeggioUp: model.BrushType.ArpeggioUp };
    return withBeats(score, selection, (beats) => toggleAll(beats, (beat) => beat.brushType, (beat, value) => beat.brushType = value, types[kind], model.BrushType.None));
}

export type BeatFlag = "tap" | "slap" | "pop" | "deadSlapped";

export function toggleBeatFlag(score: Score, selection: Selection, flag: BeatFlag): Outcome {
    return withBeats(score, selection, (beats) => toggleAll(beats, (beat) => beat[flag], (beat, value) => beat[flag] = value, true, false));
}

export function toggleRasgueado(score: Score, selection: Selection): Outcome {
    return withBeats(score, selection, (beats) => toggleAll(beats, (beat) => beat.rasgueado, (beat, value) => beat.rasgueado = value, model.Rasgueado.Ii, model.Rasgueado.None));
}

export function toggleGolpe(score: Score, selection: Selection, thumb: boolean): Outcome {
    const type = thumb ? model.GolpeType.Thumb : model.GolpeType.Finger;
    return withBeats(score, selection, (beats) => toggleAll(beats, (beat) => beat.golpe, (beat, value) => beat.golpe = value, type, model.GolpeType.None));
}

export function toggleWah(score: Score, selection: Selection, open: boolean): Outcome {
    const type = open ? model.WahPedal.Open : model.WahPedal.Closed;
    return withBeats(score, selection, (beats) => toggleAll(beats, (beat) => beat.wahPedal, (beat, value) => beat.wahPedal = value, type, model.WahPedal.None));
}

/** Tremolo picking in eighths (1), sixteenths (2) or thirty-seconds (3) */
export function toggleTremolo(score: Score, selection: Selection, marks: 1 | 2 | 3): Outcome {
    const speed = [model.Duration.Eighth, model.Duration.Sixteenth, model.Duration.ThirtySecond][marks - 1];
    // Counted in marks on the stem: the speed alphaTab gives back depends on the figure
    return withBeats(score, selection, (beats) => toggleAll(beats, (beat) => beat.tremoloPicking?.marks ?? 0, (beat, value) => beat.tremoloSpeed = value ? speed : null, marks, 0));
}

/** Whammy bar: a dive of a whole tone and back (Shift+W) */
export function toggleWhammy(score: Score, selection: Selection): Outcome {
    return withBeats(score, selection, (beats) => {
        const on = !beats.every((beat) => beat.whammyBarType === model.WhammyType.Dive);
        for (const beat of beats) {
            beat.whammyBarPoints = [];
            beat.whammyBarType = model.WhammyType.None;
            if (!on) continue;
            beat.whammyBarType = model.WhammyType.Dive;
            for (const [offset, value] of [[0, 0], [30, -4], [60, 0]]) beat.addWhammyBarPoint(new model.BendPoint(offset, value));
        }
    });
}

/** Vibrato with the bar, slight or wide (W, Alt+W) */
export function toggleBeatVibrato(score: Score, selection: Selection, wide: boolean): Outcome {
    const type = wide ? model.VibratoType.Wide : model.VibratoType.Slight;
    return withBeats(score, selection, (beats) => toggleAll(beats, (beat) => beat.vibrato, (beat, value) => beat.vibrato = value, type, model.VibratoType.None));
}

/** Every note of the beat tied to the next one (Shift+L) */
export function toggleTieBeat(score: Score, place: Place): Outcome {
    const beat = beatOf(score, place);
    if (!beat?.notes.length) return fail("There are no notes in this beat to tie");
    const next = step(staffOf(score, place), place.voice, place, 1);
    if (!next) return fail("There is no beat after this one to tie to");
    const target = beatOf(score, { ...place, ...next })!;
    const tied = beat.notes.map((note) => target.notes.find((item) => item.string === note.string));
    if (tied.every((note) => note?.isTieDestination)) {
        for (const note of tied) note!.isTieDestination = false;
        return {};
    }
    const clash = beat.notes.find((note, i) => tied[i] && tied[i]!.fret !== note.fret);
    if (clash) return fail(`String ${clash.string} goes to another fret in the next beat. Only the same pitch can be tied`);
    beat.notes.forEach((note, i) => {
        let destination = tied[i];
        if (!destination) {
            destination = new model.Note();
            destination.string = note.string;
            destination.fret = note.fret;
            target.addNote(destination);
        }
        destination.isTieDestination = true;
    });
    target.isEmpty = false;
    return {};
}

// ---------------------------------------------------------------- Chords, texts and lyrics

/** A chord name over the beat (A). An empty name takes it out. */
export function setChord(score: Score, place: Place, name: string): Outcome {
    const beat = beatOf(score, place);
    if (!beat) return fail("There is no beat here");
    const clean = name.trim();
    if (!clean) {
        if (!beat.chordId) return fail("This beat has no chord");
        beat.chordId = null;
        pruneChords(staffOf(score, place));
        return {};
    }
    const staff = staffOf(score, place);
    const id = `${CHORD_PREFIX}${clean}`;
    if (!staff.chords?.has(id)) {
        const chord = new model.Chord();
        chord.name = clean;
        chord.showDiagram = false;
        chord.showFingering = false;
        // Frets of the beat, highest string first, as a diagram can use them later
        const strings = staff.tuning.length;
        chord.strings = Array.from({ length: strings }, (_, i) => beat.notes.find((note) => note.string === strings - i)?.fret ?? -1);
        staff.addChord(id, chord);
    }
    beat.chordId = id;
    return {};
}

/** Free text over the beat (T). Empty takes it out. */
export function setText(score: Score, place: Place, text: string): Outcome {
    const beat = beatOf(score, place);
    if (!beat) return fail("There is no beat here");
    beat.text = text.trim() || null;
    return {};
}

/** The syllable sung on this beat */
export function setLyric(score: Score, place: Place, text: string): Outcome {
    const beat = beatOf(score, place);
    if (!beat) return fail("There is no beat here");
    const clean = text.trim();
    beat.lyrics = clean ? [clean] : null;
    return {};
}

// ---------------------------------------------------------------- Chords with their notes

/** Open notes of the staff from the lowest string, as the chord functions count them */
function tuningFromLowest(staff: model.Staff): number[] {
    return [...staff.tuning].reverse();
}

/** The frets of the beat from the lowest string; -1 where there is no note */
export function beatFrets(score: Score, place: Place): number[] {
    const staff = staffOf(score, place);
    const beat = beatOf(score, place);
    return tuningFromLowest(staff).map((_, i) => beat?.notes.find((note) => note.string === i + 1 && !note.isTieDestination)?.fret ?? -1);
}

/** Write a chord name with its diagram over the beat */
function nameChord(score: Score, place: Place, name: string, frets: number[] | null, diagram: boolean) {
    const staff = staffOf(score, place);
    const beat = beatOf(score, place)!;
    const id = `${CHORD_PREFIX}${name}${frets ? `-${frets.join(".")}` : ""}${diagram ? "-d" : ""}`;
    if (!staff.chords?.has(id)) {
        const chord = new model.Chord();
        chord.name = name;
        chord.showDiagram = diagram && !!frets;
        chord.showFingering = false;
        chord.showName = true;
        // alphaTab lists them from the highest string
        const strings = frets ?? beatFrets(score, place);
        chord.strings = [...strings].reverse();
        const fretted = strings.filter((fret) => fret > 0);
        chord.firstFret = fretted.length ? Math.min(...fretted) : 1;
        staff.addChord(id, chord);
    }
    beat.chordId = id;
    pruneChords(staff);
}

/** Chords the editor made that no beat uses any more go, so their diagrams do not stay */
function pruneChords(staff: model.Staff) {
    if (!staff.chords) return;
    const used = new Set<string>();
    for (const bar of staff.bars) {
        for (const voice of bar.voices) {
            for (const beat of voice.beats) if (beat.chordId) used.add(beat.chordId);
        }
    }
    for (const id of [...staff.chords.keys()]) {
        if (CHORD_PREFIXES.some((prefix) => id.startsWith(prefix)) && !used.has(id)) staff.chords.delete(id);
    }
}

/** A chord name over the beat, with or without its diagram (A). An empty name takes it out. */
export function editChord(score: Score, place: Place, name: string, diagram: boolean): Outcome {
    const beat = beatOf(score, place);
    if (!beat) return fail("There is no beat here");
    const clean = name.trim();
    if (!clean) return setChord(score, place, "");
    const frets = beatFrets(score, place);
    nameChord(score, place, clean, frets.some((fret) => fret >= 0) ? frets : null, diagram);
    return {};
}

/** The name of the chord the selected notes make, over the first beat (Shift+A) */
export function detectChordAt(score: Score, selection: Selection): Outcome {
    const staff = staffOf(score, selection.place);
    const beats = selection.anchor ? selectedBeats(score, selection) : [beatOf(score, selection.place)!];
    const notes = beats.flatMap((beat) => beat.notes.filter((note) => !note.isDead).map((note) => openNote(staff, note.string) + note.fret));
    if (!notes.length) return fail("Select notes first: the chord is named from them");
    const name = detectChord(notes);
    if (!name) return fail("These notes do not make a chord that can be named");
    const first = beats[0];
    const place = { ...selection.place, bar: first.voice.bar.index, beat: first.index };
    nameChord(score, place, name, first.notes.length ? beatFrets(score, place) : null, false);
    return { place };
}

/** The chord name of the beat, or the one its notes make */
export function chordNameAt(score: Score, place: Place): string | null {
    const staff = staffOf(score, place);
    const beat = beatOf(score, place);
    if (!beat) return null;
    const written = beat.chordId ? staff.chords?.get(beat.chordId)?.name : null;
    if (written) return written;
    return detectChord(beat.notes.map((note) => openNote(staff, note.string) + note.fret));
}

/** The notes of the beat become this fingering, with its diagram */
export function applyFingering(score: Score, place: Place, name: string, frets: number[]): Outcome {
    const beat = beatOf(score, place);
    if (!beat) return fail("There is no beat here");
    const staff = staffOf(score, place);
    if (frets.length !== staff.tuning.length) return fail("This fingering is for another number of strings");
    for (const note of [...beat.notes]) beat.removeNote(note);
    frets.forEach((fret, i) => {
        if (fret < 0) return;
        const note = new model.Note();
        note.string = i + 1;
        note.fret = fret;
        beat.addNote(note);
    });
    beat.isEmpty = false;
    nameChord(score, place, name, frets, true);
    return {};
}

/** The next way of playing the chord of the beat (Alt+F) */
export function nextFingering(score: Score, place: Place, step = 1): Outcome & { label?: string } {
    const name = chordNameAt(score, place);
    if (!name) return fail("Write a chord or some notes first: Alt+F goes through the ways of playing it");
    const staff = staffOf(score, place);
    const list = fingerings(name, tuningFromLowest(staff), Math.min(maxFret(staff), 17));
    if (!list.length) return fail(`${name} has no fingering on these strings`);
    const current = beatFrets(score, place).join(",");
    const index = list.findIndex((frets) => frets.join(",") === current);
    const next = list[(index + step + list.length) % list.length];
    const outcome = applyFingering(score, place, name, next);
    return { ...outcome, label: `${name}: fingering ${list.indexOf(next) + 1} of ${list.length}` };
}

// ---------------------------------------------------------------- Scales, lyrics

/** A scale diagram over the beat (Shift+S), kept as its text. Null takes it out. */
export function setScale(score: Score, place: Place, mark: ScaleMark | null): Outcome {
    const beat = beatOf(score, place);
    if (!beat) return fail("There is no beat here");
    if (!mark) {
        if (!readScale(beat.text)) return fail("This beat has no scale diagram");
        beat.text = null;
        return {};
    }
    if (!Number.isInteger(mark.position) || mark.position < 0 || mark.position > 20) return fail("The diagram starts at a fret from 0 to 20");
    beat.text = scaleText(mark);
    return {};
}

/** The lyrics of the track as one text, from the first bar that has them */
export function readLyrics(score: Score, track: number): { text: string; startBar: number } {
    const [staff] = score.tracks[track].staves;
    const words: string[] = [];
    let startBar = -1;
    for (const bar of staff.bars) {
        for (const beat of bar.voices[0]?.beats ?? []) {
            const word = beat.lyrics?.[0];
            if (!word) continue;
            if (startBar < 0) startBar = bar.index;
            words.push(word);
        }
    }
    // A syllable ends with its hyphen: the next one follows it without a space
    const text = words.reduce((all, word) => all + (all && !all.endsWith("-") ? " " : "") + word, "");
    return { text, startBar: Math.max(startBar, 0) };
}

/**
 * The lyrics of the track: each word or syllable goes on the next beat with notes from the
 * start bar. A hyphen splits a word in syllables (to-ge-ther), "_" leaves a beat out.
 */
export function setLyrics(score: Score, track: number, text: string, startBar: number): Outcome {
    const [staff] = score.tracks[track].staves;
    if (!Number.isInteger(startBar) || startBar < 0 || startBar >= staff.bars.length) return fail(`The lyrics start at a bar from 1 to ${staff.bars.length}`);
    for (const bar of staff.bars) {
        for (const voice of bar.voices) {
            for (const beat of voice.beats) beat.lyrics = null;
        }
    }
    if (!text.trim()) return {};
    const lyrics = new model.Lyrics();
    lyrics.text = text.trim();
    lyrics.startBar = startBar;
    score.tracks[track].applyLyrics([lyrics]);
    return {};
}
