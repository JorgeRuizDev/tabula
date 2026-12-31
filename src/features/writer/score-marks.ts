/**
 * Marks of the score editor that Guitar Pro keeps but rehearsal seldom needs: tenuto, ottava,
 * fingerings, string numbers, stems, clef, key signature, triplet feel, simile bars and jumps
 * (02 bis, groups Notes, Performance, Format, Bars and Repeats).
 */
import { model } from "@coderline/alphatab";
import { beatOf, noteOf, type Outcome, type Place, selectedBeats, selectedNotes, type Selection, staffOf } from "./score-ops.ts";

type Score = model.Score;
type Note = model.Note;

const fail = (error: string): Outcome => ({ error });
// BeamDirection of alphaTab, which its model does not export
const STEM_UP = 0, STEM_DOWN = 1;

/** The same change on each selected note: on for all, or off for all when all had it */
function toggleNotes(score: Score, selection: Selection, has: (note: Note) => boolean, set: (note: Note, on: boolean) => void): Outcome {
    const notes = selectedNotes(score, selection).map((place) => noteOf(score, place)).filter((note): note is Note => !!note);
    if (!notes.length) return fail("There is no note on this string");
    const on = !notes.every(has);
    for (const note of notes) set(note, on);
    return {};
}

export function toggleTenuto(score: Score, selection: Selection): Outcome {
    const { None, Tenuto } = model.AccentuationType;
    return toggleNotes(score, selection, (note) => note.accentuated === Tenuto, (note, on) => note.accentuated = on ? Tenuto : None);
}

/** The number of the string in a circle over the note */
export function toggleStringNumber(score: Score, selection: Selection): Outcome {
    return toggleNotes(score, selection, (note) => note.showStringNumber, (note, on) => note.showStringNumber = on);
}

export const FINGERS = [
    { value: -2, label: "None" },
    { value: 0, label: "Thumb (T / p)" },
    { value: 1, label: "Index (1 / i)" },
    { value: 2, label: "Middle (2 / m)" },
    { value: 3, label: "Ring (3 / a)" },
    { value: 4, label: "Little (4 / c)" },
];

/** Which finger plays the note, of the fretting hand or of the picking hand */
export function setFinger(score: Score, selection: Selection, hand: "left" | "right", finger: number): Outcome {
    const notes = selectedNotes(score, selection).map((place) => noteOf(score, place)).filter((note): note is Note => !!note);
    if (!notes.length) return fail("There is no note on this string");
    for (const note of notes) {
        if (hand === "left") note.leftHandFinger = finger;
        else note.rightHandFinger = finger;
    }
    return {};
}

export const OTTAVAS = { "8va": 1, "15ma": 0, "8vb": 3, "15mb": 4 } as const;
export type OttavaName = keyof typeof OTTAVAS;

/** Played an octave or two higher or lower than written */
export function toggleOttava(score: Score, selection: Selection, name: OttavaName): Outcome {
    const beats = selectedBeats(score, selection);
    if (!beats.length) return fail("There is no beat here");
    const value = OTTAVAS[name] as number;
    const on = !beats.every((beat) => beat.ottava === value);
    for (const beat of beats) beat.ottava = on ? value : model.Ottavia.Regular;
    return {};
}

/** Stems and beams up or down, or as the score lays them out (null) */
export function setStems(score: Score, selection: Selection, direction: "up" | "down" | null): Outcome {
    const beats = selectedBeats(score, selection);
    if (!beats.length) return fail("There is no beat here");
    const value = direction === "up" ? STEM_UP : direction === "down" ? STEM_DOWN : null;
    for (const beat of beats) beat.preferredBeamDirection = value;
    return {};
}

/** From this bar until the next change, in every staff of the track */
export function setClef(score: Score, place: Place, clef: number): Outcome {
    const staff = staffOf(score, place);
    const old = staff.bars[place.bar].clef;
    if (old === clef) return fail("The bar already has this clef");
    for (let bar = place.bar; bar < staff.bars.length; bar++) {
        if (bar > place.bar && staff.bars[bar].clef !== old) break;
        staff.bars[bar].clef = clef;
    }
    return { structural: true };
}

export const KEYS: { value: number; major: string; minor: string }[] = [
    [-7, "Cb", "Ab"],
    [-6, "Gb", "Eb"],
    [-5, "Db", "Bb"],
    [-4, "Ab", "F"],
    [-3, "Eb", "C"],
    [-2, "Bb", "G"],
    [-1, "F", "D"],
    [0, "C", "A"],
    [1, "G", "E"],
    [2, "D", "B"],
    [3, "A", "F#"],
    [4, "E", "C#"],
    [5, "B", "G#"],
    [6, "F#", "D#"],
    [7, "C#", "A#"],
].map(([value, major, minor]) => ({ value: value as number, major: major as string, minor: minor as string }));

/** From this bar until the next change, in every track that has a key */
export function setKeySignature(score: Score, bar: number, key: number, minor: boolean): Outcome {
    const type = minor ? model.KeySignatureType.Minor : model.KeySignatureType.Major;
    let changed = false;
    for (const track of score.tracks) {
        for (const staff of track.staves) {
            if (staff.isPercussion) continue;
            const old = [staff.bars[bar].keySignature, staff.bars[bar].keySignatureType].join();
            for (let i = bar; i < staff.bars.length; i++) {
                if (i > bar && [staff.bars[i].keySignature, staff.bars[i].keySignatureType].join() !== old) break;
                changed ||= staff.bars[i].keySignature !== key || staff.bars[i].keySignatureType !== type;
                staff.bars[i].keySignature = key;
                staff.bars[i].keySignatureType = type;
            }
        }
    }
    return changed ? { structural: true } : fail("The bar already has this key");
}

export const TRIPLET_FEELS = [
    { value: 0, label: "None" },
    { value: 2, label: "Triplet eighths (swing)" },
    { value: 1, label: "Triplet sixteenths" },
    { value: 4, label: "Dotted eighths" },
    { value: 3, label: "Dotted sixteenths" },
    { value: 6, label: "Scottish eighths" },
    { value: 5, label: "Scottish sixteenths" },
];

/** Eighths or sixteenths played with a swing, from this bar until the next change */
export function setTripletFeel(score: Score, bar: number, feel: number): Outcome {
    const old = score.masterBars[bar].tripletFeel;
    if (old === feel) return fail("The bar already has this feel");
    for (let i = bar; i < score.masterBars.length; i++) {
        if (i > bar && score.masterBars[i].tripletFeel !== old) break;
        score.masterBars[i].tripletFeel = feel;
    }
    return {};
}

/** Repeat the bar before (%), or the two bars before over two bars (%%) */
export function toggleSimile(score: Score, place: Place, double: boolean): Outcome {
    const staff = staffOf(score, place);
    const bar = staff.bars[place.bar];
    const { None, Simple, FirstOfDouble, SecondOfDouble } = model.SimileMark;
    if (!double) {
        if (place.bar === 0) return fail("The first bar has no bar before to repeat");
        bar.simileMark = bar.simileMark === Simple ? None : Simple;
        return {};
    }
    if (place.bar < 2) return fail("Two bars before are needed to repeat them");
    const next = staff.bars[place.bar + 1];
    if (!next) return fail("The two bars repeated take this bar and the next one");
    const on = !(bar.simileMark === FirstOfDouble && next.simileMark === SecondOfDouble);
    bar.simileMark = on ? FirstOfDouble : None;
    next.simileMark = on ? SecondOfDouble : None;
    return {};
}

export const DIRECTIONS = [
    { value: 1, label: "Segno 𝄋 (target)" },
    { value: 3, label: "Coda 𝄌 (target)" },
    { value: 0, label: "Fine (target)" },
    { value: 17, label: "To Coda" },
    { value: 5, label: "D.C." },
    { value: 8, label: "D.C. al Fine" },
    { value: 6, label: "D.C. al Coda" },
    { value: 9, label: "D.S." },
    { value: 12, label: "D.S. al Fine" },
    { value: 10, label: "D.S. al Coda" },
];

/** Segno, coda, fine and the jumps to them, on the bar: the same again takes it out */
export function toggleDirection(score: Score, bar: number, direction: number): Outcome {
    const master = score.masterBars[bar];
    const directions = new Set(master.directions ?? []);
    if (directions.has(direction)) directions.delete(direction);
    else directions.add(direction);
    master.directions = directions.size ? directions : null;
    return { structural: true };
}

/** Whether the beat of the cursor has the mark, for the buttons */
export function marksAt(score: Score, place: Place) {
    const beat = beatOf(score, place);
    const note = noteOf(score, place);
    const staff = staffOf(score, place);
    const bar = staff.bars[place.bar];
    return {
        tenuto: note?.accentuated === model.AccentuationType.Tenuto,
        stringNumber: !!note?.showStringNumber,
        leftFinger: (note?.leftHandFinger ?? -2) >= 0,
        rightFinger: (note?.rightHandFinger ?? -2) >= 0,
        ottava8va: beat?.ottava === model.Ottavia._8va,
        ottava8vb: beat?.ottava === model.Ottavia._8vb,
        stemsUp: beat?.preferredBeamDirection === STEM_UP,
        stemsDown: beat?.preferredBeamDirection === STEM_DOWN,
        simile: bar?.simileMark === model.SimileMark.Simple,
        simileDouble: bar?.simileMark === model.SimileMark.FirstOfDouble || bar?.simileMark === model.SimileMark.SecondOfDouble,
        direction: !!score.masterBars[place.bar]?.directions?.size,
        tripletFeel: (score.masterBars[place.bar]?.tripletFeel ?? 0) !== 0,
    };
}
