/**
 * Form of the score and its tracks (F12, F16, R24, R32): bars of every track at once, meter,
 * tempo, sections, repeats and endings, and adding, changing or removing tracks.
 */
import { model, type Settings } from "@coderline/alphatab";
import {
    beatTicks,
    fillRests,
    fraction,
    isEmptyVoice,
    maxFret,
    openNote,
    type Outcome,
    type Place,
    restsFor,
    selectedBeats,
    selectedRange,
    type Selection,
    staffOf,
    voiceOf,
    voiceTicks,
} from "./score-ops.ts";

type Score = model.Score;
type JsNode = Map<string, unknown>;

const fail = (error: string): Outcome => ({ error });
const nodes = (node: JsNode, key: string) => node.get(key) as JsNode[];

/** First and last selected bars, the cursor bar alone without a selection */
export function selectedBars(selection: Selection): [number, number] {
    const [from, to] = selectedRange(selection);
    return [from.bar, to.bar];
}

// ---------------------------------------------------------------- Bars of every track (R32)

function emptyBar(like: model.Bar, master: model.MasterBar, fill = false): model.Bar {
    const bar = new model.Bar();
    bar.clef = like.clef;
    bar.clefOttava = like.clefOttava;
    bar.keySignature = like.keySignature;
    bar.keySignatureType = like.keySignatureType;
    like.voices.forEach((voice, index) => {
        const added = new model.Voice();
        bar.addVoice(added);
        const full = index === 0 && (!isEmptyVoice(voice) || fill);
        for (const duration of full ? restsFor(master.calculateDuration()) ?? [1] : [4]) {
            const beat = new model.Beat();
            beat.duration = duration;
            beat.isEmpty = !full;
            added.addBeat(beat);
        }
    });
    if (!bar.voices.length) {
        const voice = new model.Voice();
        const beat = new model.Beat();
        beat.duration = 1;
        voice.addBeat(beat);
        bar.addVoice(voice);
    }
    return bar;
}

/** Empty bars before or after one, with its meter, in every track */
export function insertBars(score: Score, at: number, count = 1): Outcome {
    const like = score.masterBars[Math.min(Math.max(at - 1, 0), score.masterBars.length - 1)];
    for (let i = 0; i < count; i++) {
        const master = new model.MasterBar();
        master.timeSignatureNumerator = like.timeSignatureNumerator;
        master.timeSignatureDenominator = like.timeSignatureDenominator;
        master.timeSignatureCommon = like.timeSignatureCommon;
        master.tripletFeel = like.tripletFeel;
        master.score = score;
        score.masterBars.splice(at, 0, master);
        for (const track of score.tracks) {
            for (const staff of track.staves) {
                const bar = emptyBar(staff.bars[like.index] ?? staff.bars[0], master);
                bar.staff = staff;
                staff.bars.splice(at, 0, bar);
            }
        }
    }
    // A pickup is only the first bar
    if (at === 0) score.masterBars.forEach((bar, i) => bar.isAnacrusis = i === 0 ? false : bar.isAnacrusis);
    return { structural: true };
}

/** Remove bars from every track. The score keeps one. */
export function deleteBars(score: Score, from: number, to: number): Outcome {
    const count = to - from + 1;
    if (count >= score.masterBars.length) return fail("A score keeps at least one bar");
    score.masterBars.splice(from, count);
    for (const track of score.tracks) {
        for (const staff of track.staves) staff.bars.splice(from, count);
    }
    return { structural: true };
}

function barNodes(js: JsNode, index: number) {
    return {
        master: nodes(js, "masterbars")[index],
        bars: nodes(js, "tracks").map((track) => nodes(track, "staves").map((staff) => nodes(staff, "bars")[index])),
    };
}

/** A copy of bars of every track, as alphaTab writes them */
export interface BarClip {
    tracks: number;
    bars: { master: JsNode; bars: JsNode[][] }[];
}

function cleanBar(node: JsNode, keepForm: boolean): JsNode {
    const copy = structuredClone(node);
    copy.delete("id");
    if (!keepForm) {
        copy.delete("section");
        copy.delete("fermata");
    }
    for (const voice of nodes(copy, "voices") ?? []) {
        voice.delete("id");
        for (const beat of nodes(voice, "beats")) {
            beat.delete("id");
            beat.set("automations", []);
            for (const note of nodes(beat, "notes")) note.delete("id");
        }
    }
    return copy;
}

export function copyBars(score: Score, from: number, to: number): BarClip {
    const js = model.JsonConverter.scoreToJsObject(score)!;
    const bars = [];
    for (let i = from; i <= to; i++) bars.push(structuredClone(barNodes(js, i)));
    return { tracks: score.tracks.length, bars };
}

/** Write copied bars from a bar on, over the ones there, adding bars at the end if needed */
export function pasteBars(score: Score, at: number, clip: BarClip, settings: Settings, insert = false): Outcome {
    if (clip.tracks !== score.tracks.length) return fail("The copied bars come from a score with other tracks");
    const js = model.JsonConverter.scoreToJsObject(score)!;
    const masters = nodes(js, "masterbars");
    const staves = nodes(js, "tracks").map((track) => nodes(track, "staves"));
    clip.bars.forEach((copied, i) => {
        const index = at + i;
        const master = cleanBar(copied.master, false);
        master.set("tempoautomations", []);
        const replace = !insert && index < masters.length ? 1 : 0;
        masters.splice(index, replace, master);
        staves.forEach((list, track) =>
            list.forEach((staff, s) => {
                const bars = nodes(staff, "bars");
                bars.splice(index, replace, cleanBar(copied.bars[track][s], true));
            })
        );
    });
    return { score: model.JsonConverter.jsObjectToScore(js, settings), structural: true };
}

/** The selected bars again after them, in every track (Alt+Shift+C) */
export function duplicateBars(score: Score, from: number, to: number, settings: Settings): Outcome {
    return pasteBars(score, to + 1, copyBars(score, from, to), settings, true);
}

/** The bar of the current track copied over the next one (Alt+C) */
export function duplicateBarInTrack(score: Score, place: Place, settings: Settings): Outcome {
    if (place.bar + 1 >= score.masterBars.length) return fail("There is no next bar. Add one first");
    const js = model.JsonConverter.scoreToJsObject(score)!;
    const bars = nodes(nodes(nodes(js, "tracks")[place.track], "staves")[place.staff], "bars");
    const copy = cleanBar(bars[place.bar], true);
    // The meter and the form belong to the bar of all tracks
    bars[place.bar + 1].set("voices", copy.get("voices"));
    return { score: model.JsonConverter.jsObjectToScore(js, settings) };
}

// ---------------------------------------------------------------- Meter, tempo and form

/** A new meter from this bar on, until the next change (Shift+T) */
export function setTimeSignature(score: Score, bar: number, numerator: number, denominator: number): Outcome {
    if (!Number.isInteger(numerator) || numerator < 1 || numerator > 32) return fail("The beats per bar go from 1 to 32");
    if (![1, 2, 4, 8, 16, 32].includes(denominator)) return fail("The beat value is 1, 2, 4, 8, 16 or 32");
    const start = score.masterBars[bar];
    const old = [start.timeSignatureNumerator, start.timeSignatureDenominator].join("/");
    for (let i = bar; i < score.masterBars.length; i++) {
        const master = score.masterBars[i];
        if (i > bar && [master.timeSignatureNumerator, master.timeSignatureDenominator].join("/") !== old) break;
        master.timeSignatureNumerator = numerator;
        master.timeSignatureDenominator = denominator;
        master.timeSignatureCommon = false;
    }
    return { structural: true };
}

/** Written tempo from the start of the bar (Shift+M). Null takes the change out. */
export function setTempo(score: Score, bar: number, bpm: number | null): Outcome {
    const master = score.masterBars[bar];
    if (bpm === null) {
        if (bar === 0) return fail("The first bar always has a tempo");
        if (!master.tempoAutomations.length) return fail("This bar has no tempo change");
        master.tempoAutomations = [];
        return { structural: true };
    }
    if (!Number.isFinite(bpm) || bpm < 10 || bpm > 400) return fail("The tempo goes from 10 to 400 BPM");
    master.tempoAutomations = [model.Automation.buildTempoAutomation(false, 0, Math.round(bpm), 2, true)];
    return { structural: true };
}

/** A section such as "Verse" starting at the bar (Shift+Ins). Empty takes it out. */
export function setSection(score: Score, bar: number, text: string): Outcome {
    const master = score.masterBars[bar];
    const clean = text.trim();
    if (!clean) {
        if (!master.section) return fail("This bar starts no section");
        master.section = null;
        return { structural: true };
    }
    const section = new model.Section();
    section.text = clean;
    section.marker = "";
    master.section = section;
    return { structural: true };
}

export function toggleDoubleBar(score: Score, bar: number): Outcome {
    score.masterBars[bar].isDoubleBar = !score.masterBars[bar].isDoubleBar;
    return { structural: true };
}

export function toggleRepeatStart(score: Score, bar: number): Outcome {
    score.masterBars[bar].isRepeatStart = !score.masterBars[bar].isRepeatStart;
    return { structural: true };
}

/** End of a repeat, played `times` in all (2 by default). 0 takes it out. */
export function setRepeatEnd(score: Score, bar: number, times?: number): Outcome {
    const master = score.masterBars[bar];
    const value = times ?? (master.repeatCount > 0 ? 0 : 2);
    if (!Number.isInteger(value) || value < 0 || value > 32) return fail("A repeat is played from 2 to 32 times");
    if (value === 1) return fail("A repeat plays at least twice");
    master.repeatCount = value;
    return { structural: true };
}

/** Which passes play this bar as an alternate ending, 1 to 8 */
export function setAlternateEndings(score: Score, bar: number, passes: number[]): Outcome {
    if (passes.some((pass) => !Number.isInteger(pass) || pass < 1 || pass > 8)) return fail("Endings go from 1 to 8");
    score.masterBars[bar].alternateEndings = passes.reduce((mask, pass) => mask | (1 << (pass - 1)), 0);
    return { structural: true };
}

export function toggleAlternateEnding(score: Score, bar: number, pass: number): Outcome {
    const master = score.masterBars[bar];
    const passes = [1, 2, 3, 4, 5, 6, 7, 8].filter((item) => master.alternateEndings & (1 << (item - 1)));
    return setAlternateEndings(score, bar, passes.includes(pass) ? passes.filter((item) => item !== pass) : [...passes, pass]);
}

/** Make the voice fill the meter: rests for what is missing, or the rests that are too many out (Shift+B) */
export function fixBarDuration(score: Score, place: Place): Outcome {
    const voice = voiceOf(score, place);
    if (!voice) return fail("This bar has no such voice");
    const expected = score.masterBars[place.bar].calculateDuration();
    const actual = voiceTicks(voice);
    if (actual < expected - 0.5) return fillRests(score, place);
    if (actual <= expected + 0.5) return fail("This bar already fills the meter");
    let over = actual - expected;
    const beats = [...voice.beats];
    while (over > 0.5 && beats.length > 1) {
        const last = beats[beats.length - 1];
        if (!last.isRest) break;
        const ticks = beatTicks(last);
        if (ticks > over + 0.5) break;
        beats.pop();
        over -= ticks;
    }
    if (over > 0.5) return fail(`The last notes go ${fraction(over)} past the bar. Shorten or delete some of them`);
    voice.beats = beats;
    return {};
}

// ---------------------------------------------------------------- Pitch of a selection

/** Every note of the selection up or down, on its string (Shift+K) */
export function transpose(score: Score, selection: Selection, semitones: number): Outcome {
    if (!Number.isInteger(semitones) || !semitones) return fail("Choose how many semitones");
    const staff = staffOf(score, selection.place);
    const last = maxFret(staff);
    const notes = selectedBeats(score, selection).flatMap((beat) => beat.notes);
    if (!notes.length) return fail("There are no notes in the selection");
    const out = notes.find((note) => note.fret + semitones < 0 || note.fret + semitones > last);
    if (out) return fail(`Fret ${out.fret + semitones} on string ${staff.tuning.length - out.string + 1} would be out of 0–${last}. Nothing changed`);
    for (const note of notes) note.fret += semitones;
    return {};
}

// ---------------------------------------------------------------- Tracks (R24)

export interface TrackSetup {
    name: string;
    /** MIDI program, 0–127 */
    program: number;
    /** Open notes, highest string first. Empty for drums. */
    tuning: number[];
    capo: number;
}

export const TRACK_PRESETS: Record<string, TrackSetup> = {
    guitar: { name: "Guitar", program: 25, tuning: [64, 59, 55, 50, 45, 40], capo: 0 },
    electric: { name: "Electric guitar", program: 29, tuning: [64, 59, 55, 50, 45, 40], capo: 0 },
    dropD: { name: "Guitar (drop D)", program: 25, tuning: [64, 59, 55, 50, 45, 38], capo: 0 },
    seven: { name: "7-string guitar", program: 29, tuning: [64, 59, 55, 50, 45, 40, 35], capo: 0 },
    bass: { name: "Bass", program: 33, tuning: [43, 38, 33, 28], capo: 0 },
    bass5: { name: "Bass (5 strings)", program: 33, tuning: [43, 38, 33, 28, 23], capo: 0 },
    ukulele: { name: "Ukulele", program: 24, tuning: [69, 64, 60, 67], capo: 0 },
};

function freeChannels(js: JsNode): [number, number] {
    const used = new Set<number>();
    for (const track of nodes(js, "tracks")) {
        const info = track.get("playbackinfo") as JsNode;
        used.add(info.get("primarychannel") as number);
        used.add(info.get("secondarychannel") as number);
    }
    const free = Array.from({ length: 16 }, (_, i) => i).filter((channel) => channel !== 9 && !used.has(channel));
    return [free[0] ?? 0, free[1] ?? free[0] ?? 0];
}

/** A copy of a track. With `empty` it keeps only the bars, with rests (to add a track like it). */
function trackCopy(js: JsNode, index: number, empty: boolean): JsNode {
    const copy = structuredClone(nodes(js, "tracks")[index]);
    const info = copy.get("playbackinfo") as JsNode;
    const [primary, secondary] = freeChannels(js);
    if (info.get("primarychannel") !== 9) {
        info.set("primarychannel", primary);
        info.set("secondarychannel", secondary);
    }
    info.set("ismute", false);
    info.set("issolo", false);
    for (const staff of nodes(copy, "staves")) {
        staff.delete("chords");
        for (const bar of nodes(staff, "bars")) {
            bar.delete("id");
            for (const voice of nodes(bar, "voices")) {
                voice.delete("id");
                for (const beat of nodes(voice, "beats")) {
                    beat.delete("id");
                    if (empty) {
                        beat.set("notes", []);
                        beat.set("chordid", null);
                        beat.set("text", null);
                        beat.set("lyrics", null);
                    }
                    beat.set("automations", []);
                    for (const note of nodes(beat, "notes")) note.delete("id");
                }
            }
        }
    }
    return copy;
}

function applySetup(track: JsNode, setup: TrackSetup) {
    track.set("name", setup.name);
    track.set("shortname", setup.name.slice(0, 10));
    (track.get("playbackinfo") as JsNode).set("program", setup.program);
    const [staff] = nodes(track, "staves");
    staff.set("stringtuning", new Map<string, unknown>([["isstandard", false], ["name", ""], ["tunings", [...setup.tuning]]]));
    staff.set("capo", setup.capo);
    staff.set("ispercussion", false);
    staff.set("showtablature", setup.tuning.length > 0);
}

/** A new string track with the bars of the score, empty */
export function addTrack(score: Score, setup: TrackSetup, settings: Settings): Outcome {
    if (score.tracks.length >= 64) return fail("A score has at most 64 tracks");
    const error = checkSetup(setup);
    if (error) return fail(error);
    const js = model.JsonConverter.scoreToJsObject(score)!;
    // Like the first track with strings, so its staff has the same shape
    const like = Math.max(score.tracks.findIndex((track) => track.staves[0].tuning.length > 0 && !track.staves[0].isPercussion), 0);
    const track = trackCopy(js, like, true);
    nodes(track, "staves").splice(1);
    applySetup(track, setup);
    nodes(js, "tracks").push(track);
    const result = model.JsonConverter.jsObjectToScore(js, settings);
    // Only rests that fill each bar, with nothing of the track it was made like
    const [staff] = result.tracks[result.tracks.length - 1].staves;
    for (const bar of staff.bars) {
        const fresh = emptyBar(bar, result.masterBars[bar.index], true);
        bar.voices = [];
        for (const voice of fresh.voices) bar.addVoice(voice);
    }
    return { score: result, place: { track: result.tracks.length - 1, staff: 0, voice: 0, bar: 0, beat: 0, string: 1 }, anchor: null, structural: true };
}

export function duplicateTrack(score: Score, index: number, settings: Settings): Outcome {
    if (score.tracks.length >= 64) return fail("A score has at most 64 tracks");
    const js = model.JsonConverter.scoreToJsObject(score)!;
    const track = trackCopy(js, index, false);
    track.set("name", `${score.tracks[index].name || `Track ${index + 1}`} (copy)`);
    nodes(js, "tracks").splice(index + 1, 0, track);
    const result = model.JsonConverter.jsObjectToScore(js, settings);
    return { score: result, place: { track: index + 1, staff: 0, voice: 0, bar: 0, beat: 0, string: 1 }, anchor: null, structural: true };
}

export function deleteTrack(score: Score, index: number): Outcome {
    if (score.tracks.length <= 1) return fail("A score keeps at least one track");
    score.tracks.splice(index, 1);
    return { place: { track: Math.max(0, index - 1), staff: 0, voice: 0, bar: 0, beat: 0, string: 1 }, anchor: null, structural: true };
}

function checkSetup(setup: TrackSetup): string | null {
    if (!setup.name.trim()) return "Give the track a name";
    if (!Number.isInteger(setup.program) || setup.program < 0 || setup.program > 127) return "The instrument is a MIDI program from 0 to 127";
    if (setup.tuning.length < 1 || setup.tuning.length > 10) return "A track has 1 to 10 strings";
    if (setup.tuning.some((note) => !Number.isInteger(note) || note < 0 || note > 127)) return "Each string is a MIDI note from 0 to 127";
    if (!Number.isInteger(setup.capo) || setup.capo < 0 || setup.capo > 24) return "The capo goes from fret 0 to 24";
    return null;
}

/** Name, sound, strings and capo of a track. Notes on strings that would go are checked first. */
export function setupTrack(score: Score, index: number, setup: TrackSetup): Outcome {
    const error = checkSetup(setup);
    if (error) return fail(error);
    const track = score.tracks[index];
    const [staff] = track.staves;
    if (staff.isPercussion) return fail("Drum tracks keep their kit");
    const strings = setup.tuning.length;
    for (const bar of staff.bars) {
        for (const voice of bar.voices) {
            for (const beat of voice.beats) {
                const note = beat.notes.find((item) => item.string > strings);
                if (note) return fail(`Bar ${bar.index + 1} has a note on string ${staff.tuning.length - note.string + 1}, which would go. Move it first`);
            }
        }
    }
    // Notes keep their place counted from the lowest string, so a seventh string is added below
    track.name = setup.name.trim();
    track.shortName = track.name.slice(0, 10);
    track.playbackInfo.program = setup.program;
    staff.stringTuning = new model.Tuning("", [...setup.tuning], false);
    staff.capo = setup.capo;
    return { structural: true };
}

export function describeTuning(staff: model.Staff): number[] {
    return Array.from({ length: staff.tuning.length }, (_, i) => openNote(staff, staff.tuning.length - i));
}
