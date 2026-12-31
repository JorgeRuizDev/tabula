/**
 * Writing on a Guitar Pro score (F13, F14, R26–R28). Each operation checks first and changes
 * the alphaTab model only when it can be done whole, so a failed one leaves the score as it was.
 *
 * The score is read again from its JSON after every change (see `settle`), which gives alphaTab
 * a clean model to finish and the history an exact copy of each state.
 */
import { model, type Settings } from "@coderline/alphatab";

type Score = model.Score;
type Staff = model.Staff;
type Beat = model.Beat;
type Note = model.Note;
type Voice = model.Voice;

/** Ticks of a whole note in alphaTab */
export const WHOLE = 3840;
/** From 1/1 to 1/64 (R27) */
export const DURATIONS = [1, 2, 4, 8, 16, 32, 64];
/** Last fret when the track has no note further up */
export const MAX_FRET = 24;
/** How many notes take the time of how many (R29): 3 in the time of 2… */
export const TUPLET_SPACE: Record<number, number> = { 2: 3, 3: 2, 4: 3, 5: 4, 6: 4, 7: 4, 8: 6, 9: 8 };

/** The cell of the writing cursor. `string` counts as alphaTab does: 1 is the lowest string. */
export interface Place {
    track: number;
    staff: number;
    voice: number;
    bar: number;
    beat: number;
    string: number;
}

export interface Position {
    bar: number;
    beat: number;
}

/** A note picked on its own (Ctrl+click): its beat and string */
export interface PickedNote extends Position {
    string: number;
}

/**
 * The cursor and, when beats are selected, the other end of the selection.
 * Notes picked one by one go in `picks`, in the voice of the cursor.
 */
export interface Selection {
    place: Place;
    anchor: Position | null;
    picks?: PickedNote[];
}

/** What an operation did. `error` explains why nothing changed. */
export interface Outcome {
    error?: string;
    /** Where the cursor goes */
    place?: Place;
    anchor?: Position | null;
    /** A score made again from its JSON, when the operation needed it */
    score?: Score;
    /** Bars that had to be added at the end of the score for the change to fit */
    needBars?: number;
    /** Changes the form or every track, not only the current voice */
    structural?: boolean;
}

const fail = (error: string): Outcome => ({ error });

// ---------------------------------------------------------------- Reading

export function staffOf(score: Score, place: Pick<Place, "track" | "staff">): Staff {
    return score.tracks[place.track].staves[place.staff];
}

export function voiceOf(score: Score, place: Pick<Place, "track" | "staff" | "voice" | "bar">): Voice | undefined {
    return staffOf(score, place).bars[place.bar]?.voices[place.voice];
}

export function beatOf(score: Score, place: Place): Beat | undefined {
    return voiceOf(score, place)?.beats[place.beat];
}

export function noteOf(score: Score, place: Place): Note | undefined {
    return beatOf(score, place)?.notes.find((note) => note.string === place.string);
}

export function stringCount(staff: Staff): number {
    return staff.isPercussion ? 0 : staff.tuning.length;
}

/** Open note of a string, 1 being the lowest */
export function openNote(staff: Staff, string: number): number {
    return staff.tuning[staff.tuning.length - string];
}

/** The last fret allowed in a track: 24, or more when the file already goes further */
export function maxFret(staff: Staff): number {
    let max = MAX_FRET;
    for (const bar of staff.bars) {
        for (const voice of bar.voices) {
            for (const beat of voice.beats) {
                for (const note of beat.notes) max = Math.max(max, note.fret);
            }
        }
    }
    return max;
}

/** Duration of a beat in ticks, grace notes take no time */
export function beatTicks(beat: Pick<Beat, "duration" | "dots" | "tupletNumerator" | "tupletDenominator"> & { graceType?: number }): number {
    if (beat.graceType) return 0;
    let ticks = beat.duration > 0 ? WHOLE / beat.duration : WHOLE * -beat.duration;
    ticks *= beat.dots === 1 ? 1.5 : beat.dots === 2 ? 1.75 : 1;
    if (beat.tupletNumerator > 0 && beat.tupletDenominator > 0) ticks = ticks * beat.tupletDenominator / beat.tupletNumerator;
    return ticks;
}

/** An empty voice has no music yet: Guitar Pro keeps it with "empty" beats that take no time */
export function isEmptyVoice(voice: Voice): boolean {
    return voice.beats.every((beat) => beat.isEmpty);
}

export function voiceTicks(voice: Voice): number {
    return voice.beats.reduce((total, beat) => total + (beat.isEmpty ? 0 : beatTicks(beat)), 0);
}

/** "1/4", "3/8"… of a whole note */
export function fraction(ticks: number): string {
    const value = ticks / WHOLE;
    for (let den = 1; den <= 4096; den++) {
        const num = Math.round(value * den);
        if (Math.abs(value * den - num) < 1e-6) return `${num}/${den}`;
    }
    return value.toFixed(3);
}

export function durationName(duration: number): string {
    return duration === 1 ? "1/1" : `1/${duration}`;
}

/** Every beat of a voice in the track, bar after bar */
export function positions(staff: Staff, voice: number): Position[] {
    const list: Position[] = [];
    for (const bar of staff.bars) {
        const beats = bar.voices[voice]?.beats ?? [];
        for (let beat = 0; beat < beats.length; beat++) list.push({ bar: bar.index, beat });
    }
    return list;
}

const samePosition = (a: Position, b: Position) => a.bar === b.bar && a.beat === b.beat;

export function comparePositions(a: Position, b: Position): number {
    return a.bar - b.bar || a.beat - b.beat;
}

/** The beat before or after, also in another bar */
export function step(staff: Staff, voice: number, from: Position, offset: number): Position | null {
    const list = positions(staff, voice);
    const index = list.findIndex((item) => samePosition(item, from));
    return list[index + offset] ?? null;
}

/** First and last selected positions, the cursor alone when nothing is selected */
export function selectedRange(selection: Selection): [Position, Position] {
    const { place, anchor } = selection;
    const here = { bar: place.bar, beat: place.beat };
    if (!anchor) return [here, here];
    return comparePositions(anchor, here) <= 0 ? [anchor, here] : [here, anchor];
}

/** The beats of the range, and those of the picked notes, in order */
export function selectedBeats(score: Score, selection: Selection): Beat[] {
    const { place, picks } = selection;
    const staff = staffOf(score, place);
    const [from, to] = selectedRange(selection);
    const inRange = (item: Position) => comparePositions(item, from) >= 0 && comparePositions(item, to) <= 0;
    const picked = (item: Position) => !!picks?.some((pick) => samePosition(pick, item));
    // Picks alone leave out the cursor, unless it is one of them
    const range = picks?.length && !selection.anchor ? () => false : inRange;
    return positions(staff, place.voice)
        .filter((item) => range(item) || picked(item))
        .map(({ bar, beat }) => staff.bars[bar].voices[place.voice].beats[beat]);
}

/**
 * The notes a note change acts on: each picked note, every note of the selected beats,
 * or the note of the cursor when nothing is selected.
 */
export function selectedNotes(score: Score, selection: Selection): Place[] {
    const { place, picks, anchor } = selection;
    if (!picks?.length && !anchor) return [place];
    const staff = staffOf(score, place);
    const places: Place[] = (picks ?? []).map((pick) => ({ ...place, ...pick }));
    if (anchor) {
        const [from, to] = selectedRange(selection);
        for (const item of positions(staff, place.voice)) {
            if (comparePositions(item, from) < 0 || comparePositions(item, to) > 0) continue;
            for (const note of staff.bars[item.bar].voices[place.voice].beats[item.beat].notes) {
                if (!places.some((other) => samePosition(other, item) && other.string === note.string)) places.push({ ...place, ...item, string: note.string });
            }
        }
    }
    return places.sort((a, b) => comparePositions(a, b) || b.string - a.string);
}

/** The picked notes, plus or minus one */
export function togglePick(selection: Selection, pick: PickedNote): PickedNote[] {
    const picks = selection.picks ?? [];
    const has = picks.some((item) => samePosition(item, pick) && item.string === pick.string);
    return has ? picks.filter((item) => !(samePosition(item, pick) && item.string === pick.string)) : [...picks, pick];
}

// ---------------------------------------------------------------- Duration check (R28)

export interface DurationProblem {
    track: number;
    staff: number;
    bar: number;
    voice: number;
    expected: number;
    actual: number;
}

/** Bars whose voices do not fill the meter. A pickup bar may be shorter, never longer. */
export function durationProblems(score: Score, track: number, staffIndex = 0): DurationProblem[] {
    const staff = score.tracks[track].staves[staffIndex];
    const problems: DurationProblem[] = [];
    for (const bar of staff.bars) {
        const master = score.masterBars[bar.index];
        const expected = master.calculateDuration();
        for (const voice of bar.voices) {
            if (isEmptyVoice(voice)) continue;
            const actual = voiceTicks(voice);
            if (Math.abs(actual - expected) < 0.5) continue;
            if (master.isAnacrusis && actual < expected) continue;
            problems.push({ track, staff: staffIndex, bar: bar.index, voice: voice.index, expected, actual });
        }
    }
    return problems;
}

export function describeProblem(problem: DurationProblem): string {
    const difference = fraction(Math.abs(problem.expected - problem.actual));
    return `Bar ${problem.bar + 1}, voice ${problem.voice + 1}: ${problem.actual < problem.expected ? `${difference} missing` : `${difference} too many`}`;
}

/** Plain rests, longest first, that take the given ticks. Null when they cannot be exact. */
export function restsFor(ticks: number): number[] | null {
    const rests: number[] = [];
    let left = ticks;
    for (const duration of DURATIONS) {
        while (WHOLE / duration <= left + 0.5) {
            rests.push(duration);
            left -= WHOLE / duration;
        }
    }
    return Math.abs(left) < 0.5 ? rests : null;
}

function restBeat(duration: number): Beat {
    const beat = new model.Beat();
    beat.duration = duration;
    beat.isEmpty = false;
    return beat;
}

/** Complete a short voice with what is missing, and nothing else (CA-R28) */
export function fillRests(score: Score, place: Place): Outcome {
    const voice = voiceOf(score, place);
    if (!voice) return fail("This bar has no such voice");
    const master = score.masterBars[place.bar];
    const missing = master.calculateDuration() - voiceTicks(voice);
    if (missing < 0.5) return fail(master.isAnacrusis ? "A pickup bar can be shorter. Nothing to complete" : "Nothing is missing in this voice");
    const rests = restsFor(missing);
    if (!rests) return fail(`${fraction(missing)} cannot be written with plain rests. Change the last beats`);
    // An empty voice with music starts being a voice of its own
    voice.beats = voice.beats.filter((beat) => !beat.isEmpty);
    for (const duration of rests) voice.addBeat(restBeat(duration));
    return {};
}

// ---------------------------------------------------------------- Notes (R26)

/** Write a fret on the cursor. Two notes at the same beat make a chord. */
export function setFret(score: Score, place: Place, fret: number): Outcome {
    const staff = staffOf(score, place);
    const strings = stringCount(staff);
    if (!strings) return fail("Only tracks with strings can be written as tablature");
    if (place.string < 1 || place.string > strings) return fail("This track has no such string");
    const last = maxFret(staff);
    if (!Number.isInteger(fret) || fret < 0 || fret > last) return fail(`Fret ${fret} is past the last one of this track (${last})`);
    const beat = beatOf(score, place);
    if (!beat) return fail("There is no beat here");
    let note = beat.notes.find((item) => item.string === place.string);
    if (!note) {
        note = new model.Note();
        note.string = place.string;
        beat.addNote(note);
    } else if (note.fret !== fret) {
        note.isTieDestination = false;
    }
    note.fret = fret;
    beat.isEmpty = false;
    return {};
}

/** Remove one note. The others stay, and a beat left without notes is a rest of the same length. */
export function deleteNote(score: Score, place: Place): Outcome {
    const beat = beatOf(score, place);
    const note = beat?.notes.find((item) => item.string === place.string);
    if (!beat || !note) return fail("There is no note on this string");
    untieNext(score, place);
    beat.removeNote(note);
    return {};
}

/** Notes of a beat out, its length stays (R: rest) */
export function makeRests(score: Score, selection: Selection): Outcome {
    const beats = selectedBeats(score, selection).filter((beat) => !beat.isEmpty || beat.notes.length);
    if (!beats.length || beats.every((beat) => beat.isRest && !beat.isEmpty)) return fail("These beats are already rests");
    for (const beat of beats) {
        for (const note of [...beat.notes]) beat.removeNote(note);
        beat.isEmpty = false;
    }
    return {};
}

/** The next note on the string no longer comes from this one */
function untieNext(score: Score, place: Place) {
    const next = step(staffOf(score, place), place.voice, place, 1);
    const note = next && beatOf(score, { ...place, ...next })?.notes.find((item) => item.string === place.string);
    if (note?.isTieDestination) note.isTieDestination = false;
}

export type KeepOnString = "pitch" | "fret";

/** Take the note to the string above (+1) or below (−1), keeping its pitch or its fret */
export function moveToString(score: Score, place: Place, direction: 1 | -1, keep: KeepOnString): Outcome {
    const staff = staffOf(score, place);
    const beat = beatOf(score, place);
    const note = noteOf(score, place);
    if (!beat || !note) return fail("There is no note on this string");
    const target = place.string + direction;
    if (target < 1 || target > stringCount(staff)) return fail("There is no string further that way");
    if (beat.notes.some((item) => item.string === target)) return fail("That string already has a note in this beat");
    const fret = keep === "fret" ? note.fret : note.fret + openNote(staff, place.string) - openNote(staff, target);
    const last = maxFret(staff);
    if (fret < 0 || fret > last) return fail(keep === "pitch" ? `That pitch would be fret ${fret} on the other string, out of 0–${last}` : `Fret ${fret} does not exist`);
    untieNext(score, place);
    note.string = target;
    note.fret = fret;
    note.isTieDestination = false;
    return { place: { ...place, string: target } };
}

/** One fret (±1) or one octave (±12) on the same string */
export function shiftFret(score: Score, place: Place, semitones: number): Outcome {
    const staff = staffOf(score, place);
    const note = noteOf(score, place);
    if (!note) return fail("There is no note on this string");
    const fret = note.fret + semitones;
    const last = maxFret(staff);
    if (fret < 0 || fret > last) return fail(`Fret ${fret} is out of 0–${last}. The note stays`);
    untieNext(score, place);
    note.fret = fret;
    note.isTieDestination = false;
    return {};
}

/** Take the note to the previous or next beat, on the same string */
export function moveInTime(score: Score, place: Place, direction: 1 | -1): Outcome {
    const staff = staffOf(score, place);
    const beat = beatOf(score, place);
    const note = noteOf(score, place);
    if (!beat || !note) return fail("There is no note on this string");
    const target = step(staff, place.voice, place, direction);
    if (!target) return fail(direction > 0 ? "There is no beat after this one" : "There is no beat before this one");
    const targetPlace = { ...place, ...target };
    const destination = beatOf(score, targetPlace)!;
    if (destination.notes.some((item) => item.string === place.string)) return fail("That beat already has a note on this string");
    untieNext(score, place);
    beat.removeNote(note);
    note.isTieDestination = false;
    destination.addNote(note);
    destination.isEmpty = false;
    return { place: targetPlace, anchor: null };
}

// ---------------------------------------------------------------- Beats and rhythm (R27)

/** A rest as long as the current beat, before or after it */
export function insertBeat(score: Score, place: Place, after: boolean): Outcome {
    const voice = voiceOf(score, place);
    const beat = voice?.beats[place.beat];
    if (!voice || !beat) return fail("There is no beat here");
    const added = restBeat(beat.duration);
    added.dots = beat.dots;
    if (beat.tupletNumerator > 0) {
        added.tupletNumerator = beat.tupletNumerator;
        added.tupletDenominator = beat.tupletDenominator;
    }
    added.isEmpty = beat.isEmpty;
    const index = place.beat + (after ? 1 : 0);
    voice.beats.splice(index, 0, added);
    added.voice = voice;
    return { place: { ...place, beat: index }, anchor: null };
}

/** The whole beat out, with every string (Shift+Backspace). A bar keeps one beat. */
export function deleteBeats(score: Score, selection: Selection): Outcome {
    const { place } = selection;
    const staff = staffOf(score, place);
    const [from, to] = selectedRange(selection);
    for (let bar = to.bar; bar >= from.bar; bar--) {
        const voice = staff.bars[bar].voices[place.voice];
        if (!voice) continue;
        const first = bar === from.bar ? from.beat : 0;
        const last = bar === to.bar ? to.beat : voice.beats.length - 1;
        const removed = voice.beats.splice(first, last - first + 1);
        if (!voice.beats.length) {
            // An empty bar is still a bar: one rest for the whole meter, or an empty beat for an empty voice
            const keep = removed.every((beat) => beat.isEmpty);
            for (const duration of restsFor(score.masterBars[bar].calculateDuration()) ?? [4]) {
                const beat = restBeat(duration);
                beat.isEmpty = keep;
                voice.addBeat(beat);
                if (keep) break;
            }
        }
    }
    const beats = staff.bars[from.bar].voices[place.voice].beats.length;
    return { place: { ...place, bar: from.bar, beat: Math.min(from.beat, beats - 1) }, anchor: null };
}

/** One step longer or shorter: 1/4 → 1/8… within 1/1–1/64 */
export function stepDuration(score: Score, selection: Selection, longer: boolean): Outcome {
    const beats = selectedBeats(score, selection);
    const targets = beats.map((beat) => DURATIONS[DURATIONS.indexOf(beat.duration) + (longer ? -1 : 1)]);
    if (targets.some((duration) => !duration)) return fail(longer ? "1/1 is the longest figure" : "1/64 is the shortest figure");
    beats.forEach((beat, i) => beat.duration = targets[i]);
    return {};
}

export function setDuration(score: Score, selection: Selection, duration: number): Outcome {
    if (!DURATIONS.includes(duration)) return fail("Figures go from 1/1 to 1/64");
    const beats = selectedBeats(score, selection);
    if (beats.every((beat) => beat.duration === duration)) return fail(`Already ${durationName(duration)}`);
    for (const beat of beats) beat.duration = duration;
    return {};
}

/** Dot (1) or double dot (2); the same again takes it out */
export function toggleDots(score: Score, selection: Selection, dots: 1 | 2): Outcome {
    const beats = selectedBeats(score, selection);
    const on = !beats.every((beat) => beat.dots === dots);
    for (const beat of beats) beat.dots = on ? dots : 0;
    return {};
}

/**
 * Split the beat into a group of `count` in the time it took (R27, R29): a quarter
 * becomes three triplet eighths. On a beat of a group it takes the whole group out.
 */
export function toggleTuplet(score: Score, place: Place, count: number): Outcome {
    const voice = voiceOf(score, place);
    const beat = voice?.beats[place.beat];
    if (!voice || !beat) return fail("There is no beat here");
    if (beat.tupletNumerator > 0) {
        const { tupletNumerator, tupletDenominator } = beat;
        const same = (item?: Beat) => item && item.tupletNumerator === tupletNumerator && item.tupletDenominator === tupletDenominator;
        let first = place.beat;
        while (same(voice.beats[first - 1])) first--;
        for (let i = first; same(voice.beats[i]); i++) {
            voice.beats[i].tupletNumerator = voice.beats[i].tupletDenominator = -1;
        }
        return {};
    }
    const space = TUPLET_SPACE[count];
    if (!space) return fail("Groups go from 2 to 9");
    const ticks = beatTicks(beat);
    const duration = WHOLE * space / ticks;
    if (!DURATIONS.includes(duration)) return fail(`${count} notes in the time of ${space} do not fit in a beat of ${fraction(ticks)}`);
    beat.duration = duration;
    beat.dots = 0;
    beat.tupletNumerator = count;
    beat.tupletDenominator = space;
    for (let i = 1; i < count; i++) {
        const rest = restBeat(duration);
        rest.tupletNumerator = count;
        rest.tupletDenominator = space;
        voice.beats.splice(place.beat + i, 0, rest);
        rest.voice = voice;
    }
    return {};
}

/** Tie the note to the same one on the next beat, which then sounds without a new attack (L) */
export function toggleTie(score: Score, place: Place): Outcome {
    const note = noteOf(score, place);
    if (!note) return fail("There is no note on this string to tie");
    const next = step(staffOf(score, place), place.voice, place, 1);
    if (!next) return fail("There is no beat after this one to tie to");
    const beat = beatOf(score, { ...place, ...next })!;
    const target = beat.notes.find((item) => item.string === place.string);
    if (target?.isTieDestination) {
        target.isTieDestination = false;
        return {};
    }
    if (target && target.fret !== note.fret) return fail(`The next note on this string is ${target.fret}, not ${note.fret}. Only the same pitch can be tied`);
    if (!target) {
        const tied = new model.Note();
        tied.string = note.string;
        tied.fret = note.fret;
        beat.addNote(tied);
        beat.isEmpty = false;
        tied.isTieDestination = true;
    } else {
        target.isTieDestination = true;
    }
    return {};
}

// ---------------------------------------------------------------- Techniques (R30, basic ones)

type NoteFlag = "isDead" | "isGhost" | "isPalmMute" | "isLetRing" | "isStaccato";

export function toggleNoteFlag(score: Score, place: Place, flag: NoteFlag): Outcome {
    const note = noteOf(score, place);
    if (!note) return fail("There is no note on this string");
    note[flag] = !note[flag];
    return {};
}

export function toggleAccent(score: Score, place: Place, heavy: boolean): Outcome {
    const note = noteOf(score, place);
    if (!note) return fail("There is no note on this string");
    const type = heavy ? model.AccentuationType.Heavy : model.AccentuationType.Normal;
    note.accentuated = note.accentuated === type ? model.AccentuationType.None : type;
    return {};
}

export function toggleVibrato(score: Score, place: Place, wide: boolean): Outcome {
    const note = noteOf(score, place);
    if (!note) return fail("There is no note on this string");
    const type = wide ? model.VibratoType.Wide : model.VibratoType.Slight;
    note.vibrato = note.vibrato === type ? model.VibratoType.None : type;
    return {};
}

function nextNoteOnString(score: Score, place: Place): Note | undefined {
    const next = step(staffOf(score, place), place.voice, place, 1);
    return next ? beatOf(score, { ...place, ...next })?.notes.find((item) => item.string === place.string) : undefined;
}

/** Hammer-on or pull-off, depending on where the next note on the string goes (H) */
export function toggleHammer(score: Score, place: Place): Outcome {
    const note = noteOf(score, place);
    if (!note) return fail("There is no note on this string");
    if (!note.isHammerPullOrigin && !nextNoteOnString(score, place)) return fail("A hammer-on or pull-off needs a note on the same string in the next beat");
    note.isHammerPullOrigin = !note.isHammerPullOrigin;
    return {};
}

/** Legato slide to the next note on the string (S) */
export function toggleSlide(score: Score, place: Place): Outcome {
    const note = noteOf(score, place);
    if (!note) return fail("There is no note on this string");
    const on = note.slideOutType !== model.SlideOutType.Legato;
    if (on && !nextNoteOnString(score, place)) return fail("A slide needs a note on the same string in the next beat");
    note.slideOutType = on ? model.SlideOutType.Legato : model.SlideOutType.None;
    return {};
}

/** Fermata over the beat, for every track (F) */
export function toggleFermata(score: Score, place: Place): Outcome {
    const beat = beatOf(score, place);
    if (!beat) return fail("There is no beat here");
    const master = score.masterBars[place.bar];
    const offset = beat.playbackStart;
    if (master.fermata?.has(offset)) {
        master.fermata.delete(offset);
    } else {
        const fermata = new model.Fermata();
        fermata.type = model.FermataType.Medium;
        master.addFermata(offset, fermata);
    }
    return { structural: true };
}

/** A first bar shorter than the meter on purpose (Alt+Shift+A) */
export function toggleAnacrusis(score: Score): Outcome {
    const [first] = score.masterBars;
    first.isAnacrusis = !first.isAnacrusis;
    return { structural: true };
}

// ---------------------------------------------------------------- Bars and voices

/** One more bar at the end, in every track, as the one before (→ at the end of the track) */
export function appendBar(score: Score): Outcome {
    const last = score.masterBars[score.masterBars.length - 1];
    const master = new model.MasterBar();
    master.timeSignatureNumerator = last.timeSignatureNumerator;
    master.timeSignatureDenominator = last.timeSignatureDenominator;
    master.timeSignatureCommon = last.timeSignatureCommon;
    master.tripletFeel = last.tripletFeel;
    score.addMasterBar(master);
    for (const track of score.tracks) {
        for (const staff of track.staves) {
            const previous = staff.bars[staff.bars.length - 1];
            const bar = new model.Bar();
            bar.clef = previous.clef;
            bar.clefOttava = previous.clefOttava;
            bar.keySignature = previous.keySignature;
            bar.keySignatureType = previous.keySignatureType;
            staff.addBar(bar);
            previous.voices.forEach((_, index) => {
                const voice = new model.Voice();
                bar.addVoice(voice);
                if (index === 0 && !isEmptyVoice(previous.voices[0])) {
                    for (const duration of restsFor(master.calculateDuration()) ?? [1]) voice.addBeat(restBeat(duration));
                } else {
                    const empty = restBeat(4);
                    empty.isEmpty = true;
                    voice.addBeat(empty);
                }
            });
        }
    }
    return { structural: true };
}

/** Voices 1 to 4 in every bar of the staff (R29). A new voice starts empty. */
export function ensureVoice(score: Score, place: Pick<Place, "track" | "staff">, voice: number): Outcome {
    if (voice < 0 || voice > 3) return fail("Each track has voices 1 to 4");
    const staff = staffOf(score, place);
    if (staff.bars.every((bar) => bar.voices.length > voice)) return {};
    for (const bar of staff.bars) {
        while (bar.voices.length <= voice) {
            const added = new model.Voice();
            const empty = restBeat(4);
            empty.isEmpty = true;
            added.addBeat(empty);
            bar.addVoice(added);
        }
    }
    return {};
}

// ---------------------------------------------------------------- Copy, paste and clone

type JsNode = Map<string, unknown>;

function child(node: JsNode, key: string): JsNode[] {
    return node.get(key) as JsNode[];
}

function jsVoice(js: JsNode, place: Pick<Place, "track" | "staff" | "bar" | "voice">): JsNode[] {
    const staff = child(child(js, "tracks")[place.track], "staves")[place.staff];
    return child(child(child(staff, "bars")[place.bar], "voices")[place.voice], "beats");
}

/** A copy that alphaTab takes for new beats and notes. Tempo changes stay where they were. */
function cleanCopy(beat: JsNode): JsNode {
    const copy = structuredClone(beat);
    copy.delete("id");
    copy.set("automations", []);
    for (const note of child(copy, "notes")) note.delete("id");
    return copy;
}

/** The selected beats, as alphaTab writes them, to paste them later */
export function copyBeats(score: Score, selection: Selection): JsNode[] {
    const js = model.JsonConverter.scoreToJsObject(score)!;
    const { place } = selection;
    const [from, to] = selectedRange(selection);
    return positions(staffOf(score, place), place.voice)
        .filter((item) => comparePositions(item, from) >= 0 && comparePositions(item, to) <= 0)
        .map((item) => cleanCopy(jsVoice(js, { ...place, ...item })[item.beat]));
}

/** Length of a beat as alphaTab writes it */
function jsTicks(beat: JsNode): number {
    if (beat.get("isempty")) return 0;
    return beatTicks({
        duration: beat.get("duration") as number,
        dots: (beat.get("dots") as number) ?? 0,
        tupletNumerator: (beat.get("tupletnumerator") as number) ?? -1,
        tupletDenominator: (beat.get("tupletdenominator") as number) ?? -1,
        graceType: (beat.get("gracetype") as number) ?? 0,
    });
}

/** A bar of a voice being written again: its beats, and which of them become rests */
interface NewBar {
    beats: JsNode[];
    rests: { index: number; duration: number }[];
}

/** Rests for a gap from a time of the bar, each one on a time that its length divides (4r 2r, not 2r 4r) */
export function restsAt(from: number, ticks: number): number[] {
    const rests: number[] = [];
    let at = from;
    let left = ticks;
    while (left > 0.5) {
        const duration = DURATIONS.find((d) => WHOLE / d <= left + 0.5 && Math.abs(at % (WHOLE / d)) < 0.5) ?? DURATIONS.find((d) => WHOLE / d <= left + 0.5);
        if (!duration) break;
        rests.push(duration);
        at += WHOLE / duration;
        left -= WHOLE / duration;
    }
    return rests;
}

function addRests(bar: NewBar, from: number, ticks: number, template: JsNode) {
    if (ticks < 0.5) return;
    // Any beat stands in for them until the score is made: then each is a plain rest
    for (const duration of restsAt(from, ticks)) {
        bar.rests.push({ index: bar.beats.length, duration });
        bar.beats.push(cleanCopy(template));
    }
}

/** The new bars in the JSON, then their rests as plain rests in the score */
function writeBars(js: JsNode, place: Place, bars: Map<number, NewBar>, settings: Settings): Score {
    for (const [bar, content] of bars) {
        const beats = jsVoice(js, { ...place, bar });
        beats.length = 0;
        beats.push(...content.beats);
    }
    const made = model.JsonConverter.jsObjectToScore(js, settings);
    const staff = staffOf(made, place);
    for (const [bar, content] of bars) {
        const voice = staff.bars[bar].voices[place.voice];
        for (const { index, duration } of content.rests) {
            const rest = restBeat(duration);
            rest.voice = voice;
            voice.beats[index] = rest;
        }
    }
    return made;
}

/** Where each beat goes, one after the other from a time in a bar: a beat that does not fit goes to the next bar */
function layOut(score: Score, place: Place, fromBar: number, fromTick: number, beats: JsNode[]) {
    const staff = staffOf(score, place);
    const placed: { bar: number; start: number; end: number; beat: JsNode }[] = [];
    let bar = fromBar;
    let tick = fromTick;
    let over = 0;
    for (const beat of beats) {
        const ticks = jsTicks(beat);
        if (bar < staff.bars.length && tick > 0.5 && tick + ticks > score.masterBars[bar].calculateDuration() + 0.5) {
            bar++;
            tick = 0;
        }
        if (bar >= staff.bars.length) {
            over += ticks;
            continue;
        }
        placed.push({ bar, start: tick, end: tick + ticks, beat });
        tick += ticks;
    }
    const length = score.masterBars.at(-1)!.calculateDuration();
    return { placed, needBars: over > 0.5 ? Math.ceil(over / length) + 1 : 0 };
}

/**
 * Paste from the cursor over the time the copied beats take, following into the next bars
 * (Ctrl+V). What is left of a beat they cover becomes rests, so the beats after it keep
 * their time. With `insert`, the beats from the cursor on move later to make room (Ctrl+Shift+V).
 */
export function pasteBeats(score: Score, place: Place, beats: JsNode[], settings: Settings, insert = false): Outcome {
    if (!beats.length) return fail("Nothing has been copied");
    const staff = staffOf(score, place);
    const voice = voiceOf(score, place);
    if (!voice?.beats[place.beat]) return fail("There is no beat here");
    const js = model.JsonConverter.scoreToJsObject(score)!;
    const timed = (bar: number) => {
        let tick = 0;
        return jsVoice(js, { ...place, bar }).map((beat) => {
            const start = tick;
            tick += jsTicks(beat);
            return { beat, start, end: tick, empty: !!beat.get("isempty") };
        });
    };
    const here = timed(place.bar);
    const fromTick = here[place.beat].start;
    const clip = beats.map(cleanCopy);
    // Inserting, what came from the cursor on comes after the copied beats
    let sequence = clip;
    if (insert) {
        sequence = [...clip];
        for (let bar = place.bar; bar < staff.bars.length; bar++) {
            const list = timed(bar).filter((item) => !item.empty);
            for (const item of bar === place.bar ? list.filter((item) => item.start >= fromTick - 0.5) : list) sequence.push(item.beat);
        }
        // Rests at the very end take no room
        while (sequence.length > clip.length && !child(sequence.at(-1)!, "notes").length) sequence.pop();
    }
    const { placed, needBars } = layOut(score, place, place.bar, fromTick, sequence);
    if (needBars) return { error: "The track ends before the pasted beats do", needBars };

    const template = clip[0];
    const bars = new Map<number, NewBar>();
    const touched = [...new Set(placed.map((item) => item.bar))];
    const lastBar = insert ? staff.bars.length - 1 : touched.at(-1)!;
    let first: Position | null = null;
    let last: Position = { bar: place.bar, beat: place.beat };
    for (let bar = place.bar; bar <= lastBar; bar++) {
        const content: NewBar = { beats: [], rests: [] };
        const existing = timed(bar);
        const empty = existing.every((item) => item.empty);
        const mine = placed.filter((item) => item.bar === bar);
        const length = score.masterBars[bar].calculateDuration();
        const start = bar === place.bar ? fromTick : 0;
        const end = mine.length ? mine.at(-1)!.end : start;
        if (!mine.length && empty) continue;
        // Before the pasted beats
        if (empty) addRests(content, 0, start, template);
        else for (const item of existing) if (item.end <= start + 0.5 && !item.empty) content.beats.push(item.beat);
        for (const item of mine) {
            const index = content.beats.length;
            content.beats.push(clip.includes(item.beat) ? cleanCopy(item.beat) : item.beat);
            if (clip.includes(item.beat)) {
                first ??= { bar, beat: index };
                last = { bar, beat: index };
            }
        }
        if (insert || empty) {
            // Everything from the cursor on was laid out again: the bar is completed with rests
            addRests(content, end, length - end, template);
        } else {
            const covered = existing.filter((item) => !item.empty && item.start < end - 0.5 && item.end > start + 0.5);
            const coveredEnd = Math.max(end, ...covered.map((item) => item.end));
            addRests(content, end, coveredEnd - end, template);
            for (const item of existing) if (!item.empty && item.start >= end - 0.5) content.beats.push(item.beat);
        }
        bars.set(bar, content);
    }
    const made = writeBars(js, place, bars, settings);
    return { score: made, place: { ...place, ...last }, anchor: first ?? { bar: place.bar, beat: place.beat } };
}

/** Repeat the selected beats until the bar is full, in place of what came after them (C) */
export function cloneToBarEnd(score: Score, selection: Selection, settings: Settings): Outcome {
    const { place } = selection;
    const [from, to] = selectedRange(selection);
    if (from.bar !== to.bar) return fail("Select beats of a single bar to repeat them");
    const voice = voiceOf(score, { ...place, bar: from.bar })!;
    const selected = voice.beats.slice(from.beat, to.beat + 1);
    if (selected.some((beat) => beat.isEmpty)) return fail("Write something before repeating it");
    const used = voice.beats.slice(0, to.beat + 1).reduce((total, beat) => total + beatTicks(beat), 0);
    let left = score.masterBars[from.bar].calculateDuration() - used;
    const js = model.JsonConverter.scoreToJsObject(score)!;
    const beats = jsVoice(js, { ...place, bar: from.bar });
    const copies = beats.slice(from.beat, to.beat + 1);
    beats.length = to.beat + 1;
    let added = 0;
    fill: while (left > 0.5) {
        for (let i = 0; i < selected.length; i++) {
            const ticks = beatTicks(selected[i]);
            if (ticks > left + 0.5) break fill;
            beats.push(cleanCopy(copies[i]));
            left -= ticks;
            added++;
        }
    }
    if (!added) return fail("The selected beats do not fit again in this bar");
    return { score: model.JsonConverter.jsObjectToScore(js, settings), place: { ...place, bar: from.bar, beat: to.beat + 1 }, anchor: { bar: from.bar, beat: beats.length - 1 } };
}

// ---------------------------------------------------------------- Model upkeep

/** A clean, finished copy of the score and the JSON it was made from */
export function settle(score: Score, settings: Settings): { score: Score; json: string } {
    // The colors the view puts on the notes are not part of the file
    for (const track of score.tracks) {
        for (const staff of track.staves) {
            for (const bar of staff.bars) {
                for (const voice of bar.voices) {
                    for (const beat of voice.beats) {
                        for (const note of beat.notes) note.style = undefined;
                    }
                }
            }
        }
    }
    const json = model.JsonConverter.scoreToJson(score);
    return { score: model.JsonConverter.jsonToScore(json, settings), json };
}

/** Keep the cursor on a cell that exists */
export function clampPlace(score: Score, place: Place): Place {
    const track = Math.min(Math.max(place.track, 0), score.tracks.length - 1);
    const staffIndex = Math.min(Math.max(place.staff, 0), score.tracks[track].staves.length - 1);
    const staff = score.tracks[track].staves[staffIndex];
    const bar = Math.min(Math.max(place.bar, 0), staff.bars.length - 1);
    const voice = Math.min(Math.max(place.voice, 0), staff.bars[bar].voices.length - 1);
    const beats = staff.bars[bar].voices[voice].beats.length;
    const beat = Math.min(Math.max(place.beat, 0), beats - 1);
    const strings = Math.max(stringCount(staff), 1);
    const string = Math.min(Math.max(place.string, 1), strings);
    return { track, staff: staffIndex, bar, voice, beat, string };
}
