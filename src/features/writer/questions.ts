/**
 * The actions of the writer that ask something first: a time signature, a tempo, a bend…
 * Each question says what it asks and what its answer does, and the writer shows it in a dialog.
 */
import * as alphaTab from "@coderline/alphatab";
import { noteName } from "@/shared/music/pitch.ts";
import * as ops from "./score-ops.ts";
import * as fx from "./score-effects.ts";
import * as form from "./score-form.ts";
import * as mk from "./score-marks.ts";
import type { Outcome, Place, Selection } from "./score-ops.ts";

type Score = alphaTab.model.Score;

export interface Field {
    key: string;
    label: string;
    type: "text" | "number" | "select" | "textarea";
    value: string;
    options?: { value: string; label: string }[];
    hint?: string;
}

/** What an answer does: a change of the score, a complaint about the values, or another action */
export type Answer = { label: string; change: (s: Score) => Outcome; listen?: boolean } | { error: string } | { run: string };

export interface Question {
    title: string;
    text?: string;
    fields: Field[];
    answer: (values: Record<string, string>) => Answer;
    /** The settings of a track, which also lead to adding, duplicating or deleting one */
    trackActions?: boolean;
}

/** A whole number as it was typed, NaN for anything else */
export const integer = (value: string) => /^-?\d+$/.test(value) ? Number(value) : NaN;

const NOTE_STEPS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** A note written as E2, F#3 or Bb1, or as its MIDI number */
export function parseNote(text: string): number {
    if (/^\d+$/.test(text)) return Number(text);
    const match = /^([A-Ga-g])([#b]?)(-?\d)$/.exec(text);
    if (!match) return NaN;
    const [, letter, accidental, octave] = match;
    const shift = accidental === "#" ? 1 : accidental === "b" ? -1 : 0;
    return (Number(octave) + 1) * 12 + NOTE_STEPS[letter.toUpperCase()] + shift;
}

const options = (values: (string | number)[], label = (value: string) => value) => values.map(String).map((value) => ({ value, label: label(value) }));
const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

const BEND_KINDS = [
    { value: "bend", label: "Bend" },
    { value: "bendRelease", label: "Bend and release" },
    { value: "release", label: "Release" },
    { value: "prebend", label: "Pre-bend" },
    { value: "", label: "No bend" },
];
const BEND_AMOUNTS = [
    { value: "1", label: "¼ tone" },
    { value: "2", label: "½ tone" },
    { value: "4", label: "Full tone" },
    { value: "6", label: "1½ tones" },
    { value: "8", label: "2 tones" },
];

function clefs() {
    const { Clef } = alphaTab.model;
    return [
        { value: String(Clef.G2), label: "Treble (G)" },
        { value: String(Clef.F4), label: "Bass (F)" },
        { value: String(Clef.C3), label: "Alto (C3)" },
        { value: String(Clef.C4), label: "Tenor (C4)" },
        { value: String(Clef.Neutral), label: "Neutral" },
    ];
}

function keyLabel(key: (typeof mk.KEYS)[number]): string {
    const count = key.value === 0 ? "no" : Math.abs(key.value);
    const sign = key.value < 0 ? "♭" : key.value > 0 ? "♯" : "";
    return `${key.major} major / ${key.minor} minor (${count}${sign})`;
}

/** Adding a track, or the settings of one */
function trackQuestion(score: Score, index: number | null, settings: alphaTab.Settings): Question {
    if (index === null) {
        const presets = Object.entries(form.TRACK_PRESETS).map(([value, preset]) => ({ value, label: preset.name }));
        return {
            title: "Add a track",
            fields: [
                { key: "preset", label: "Instrument", type: "select", value: "guitar", options: presets },
                { key: "name", label: "Name (empty: the instrument)", type: "text", value: "" },
            ],
            answer: ({ preset, name }) => {
                const setup = { ...form.TRACK_PRESETS[preset], ...(name ? { name } : {}) };
                return { label: `Track ${setup.name} added`, change: (s) => form.addTrack(s, setup, settings) };
            },
        };
    }
    const track = score.tracks[index];
    const staff = track.staves[0];
    return {
        title: `Track ${track.name || index + 1}`,
        trackActions: true,
        fields: [
            { key: "name", label: "Name", type: "text", value: track.name },
            { key: "program", label: "Sound (MIDI program 0–127)", type: "number", value: String(track.playbackInfo.program) },
            {
                key: "tuning",
                label: "Strings, highest first",
                type: "text",
                value: staff.tuning.map((note) => noteName(note)).join(" "),
                hint: "Notes such as E4 B3 G3 D3 A2 E2. Strings added go below.",
            },
            { key: "capo", label: "Capo fret", type: "number", value: String(staff.capo) },
        ],
        answer: ({ name, program, tuning, capo }) => {
            const notes = tuning.split(/[\s,]+/).filter(Boolean).map(parseNote);
            if (notes.some(Number.isNaN)) return { error: "Write each string as a note such as E2 or F#3" };
            return { label: `Track ${name} changed`, change: (s) => form.setupTrack(s, index, { name, program: integer(program), tuning: notes, capo: integer(capo) }) };
        },
    };
}

/** The question an action asks, or null when it asks nothing */
export function questionFor(id: string, score: Score, p: Place, sel: Selection, settings: alphaTab.Settings): Question | null {
    const master = score.masterBars[p.bar];
    const atBar = `bar ${p.bar + 1}`;
    switch (id) {
        case "addTrack":
            return trackQuestion(score, null, settings);
        case "trackSettings":
            return trackQuestion(score, p.track, settings);
        case "transpose":
            return {
                title: "Transpose the selection",
                fields: [{ key: "semitones", label: "Semitones (negative goes down)", type: "number", value: "2" }],
                answer: ({ semitones }) => {
                    const steps = integer(semitones);
                    const range = sel.anchor ? sel : { place: p, anchor: { bar: p.bar, beat: p.beat } };
                    return { label: `Transposed ${steps > 0 ? "+" : ""}${steps}`, change: (s) => form.transpose(s, range, steps) };
                },
            };
        case "timeSignature":
            return {
                title: `Time signature from ${atBar}`,
                text: "It lasts until the next change. Bars that no longer fit are shown so that you complete them.",
                fields: [
                    { key: "numerator", label: "Beats per bar", type: "number", value: String(master.timeSignatureNumerator) },
                    { key: "denominator", label: "Beat value", type: "select", value: String(master.timeSignatureDenominator), options: options([1, 2, 4, 8, 16, 32], (v) => `1/${v}`) },
                ],
                answer: ({ numerator, denominator }) => ({
                    label: `Time signature ${numerator}/${denominator}`,
                    change: (s) => form.setTimeSignature(s, p.bar, integer(numerator), integer(denominator)),
                }),
            };
        case "tempo": {
            const now = master.tempoAutomations[0]?.value ?? (p.bar === 0 ? score.tempo : "");
            return {
                title: `Tempo from ${atBar}`,
                fields: [{ key: "bpm", label: "Quarter notes per minute (empty takes it out)", type: "number", value: String(now) }],
                answer: ({ bpm }) => ({ label: bpm ? `Tempo ${bpm}` : "Tempo change taken out", change: (s) => form.setTempo(s, p.bar, bpm ? Number(bpm) : null) }),
            };
        }
        case "section":
            return {
                title: `Section at ${atBar}`,
                fields: [{ key: "text", label: "Name, such as Verse or Chorus (empty takes it out)", type: "text", value: master.section?.text ?? "" }],
                answer: ({ text }) => ({ label: text ? `Section ${text}` : "Section taken out", change: (s) => form.setSection(s, p.bar, text) }),
            };
        case "repeatEnd":
            return {
                title: `End of repeat at ${atBar}`,
                fields: [{ key: "times", label: "Times it is played in all (0 takes it out)", type: "number", value: String(master.repeatCount || 2) }],
                answer: ({ times }) => ({ label: integer(times) ? `Played ${times} times` : "End of repeat taken out", change: (s) => form.setRepeatEnd(s, p.bar, integer(times)) }),
            };
        case "endings": {
            const passes = [1, 2, 3, 4, 5, 6, 7, 8].filter((pass) => master.alternateEndings & (1 << (pass - 1)));
            return {
                title: `Alternate endings at ${atBar}`,
                fields: [{ key: "passes", label: "Passes that play this bar, such as 1 or 1,2 (empty takes them out)", type: "text", value: passes.join(",") }],
                answer: ({ passes }) => {
                    const list = passes.split(/[\s,]+/).filter(Boolean).map(integer);
                    return { label: list.length ? `Ending ${list.join(", ")}` : "Endings taken out", change: (s) => form.setAlternateEndings(s, p.bar, list) };
                },
            };
        }
        case "bend": {
            const note = ops.noteOf(score, p);
            const bent = !!note && note.bendType !== alphaTab.model.BendType.None;
            return {
                title: "Bend",
                fields: [
                    { key: "kind", label: "Kind", type: "select", value: bent ? "" : "bend", options: BEND_KINDS },
                    { key: "amount", label: "Amount", type: "select", value: "4", options: BEND_AMOUNTS },
                ],
                answer: ({ kind, amount }) => ({
                    label: kind ? "Bend" : "Bend taken out",
                    change: (s) => fx.setBend(s, p, (kind || null) as fx.BendKind | null, integer(amount)),
                    listen: true,
                }),
            };
        }
        case "dynamics":
            return {
                title: "Dynamics",
                fields: [{ key: "value", label: "From soft to loud", type: "select", value: "mf", options: options([...fx.DYNAMICS]) }],
                answer: ({ value }) => ({ label: `Dynamics ${value}`, change: (s) => fx.setDynamics(s, sel, value as fx.Dynamic) }),
            };
        case "lyrics": {
            const now = fx.readLyrics(score, p.track);
            return {
                title: "Lyrics of the track",
                fields: [
                    {
                        key: "text",
                        label: "Words, one for each beat with notes",
                        type: "textarea",
                        value: now.text,
                        hint: "A hyphen splits a word in syllables (to-ge-ther). Empty takes the lyrics out.",
                    },
                    { key: "start", label: "From bar", type: "number", value: String(now.text ? now.startBar + 1 : p.bar + 1) },
                ],
                answer: ({ text, start }) => ({ label: text ? "Lyrics written" : "Lyrics taken out", change: (s) => fx.setLyrics(s, p.track, text, integer(start) - 1) }),
            };
        }
        case "lyric":
            return {
                title: "Lyrics of the beat",
                fields: [{ key: "text", label: "Syllable or word sung here (empty takes it out)", type: "text", value: ops.beatOf(score, p)?.lyrics?.[0] ?? "" }],
                answer: ({ text }) => ({ label: text ? "Lyrics written" : "Lyrics taken out", change: (s) => fx.setLyric(s, p, text) }),
            };
        case "text":
            return {
                title: "Annotation over the beat",
                fields: [{ key: "text", label: "Text (empty takes it out)", type: "text", value: ops.beatOf(score, p)?.text ?? "" }],
                answer: ({ text }) => ({ label: text ? "Annotation written" : "Annotation taken out", change: (s) => fx.setText(s, p, text) }),
            };
        case "leftFinger":
        case "rightFinger": {
            const hand = id === "leftFinger" ? "left" : "right";
            const note = ops.noteOf(score, p);
            const finger = !note ? -2 : hand === "left" ? note.leftHandFinger : note.rightHandFinger;
            return {
                title: hand === "left" ? "Finger of the fretting hand" : "Finger of the picking hand",
                fields: [{ key: "finger", label: "Finger", type: "select", value: String(finger < 0 ? 1 : finger), options: mk.FINGERS.map((f) => ({ value: String(f.value), label: f.label })) }],
                answer: ({ finger }) => ({ label: Number(finger) < 0 ? "Fingering taken out" : "Fingering", change: (s) => mk.setFinger(s, sel, hand, Number(finger)) }),
            };
        }
        case "clef":
            return {
                title: `Clef from ${atBar}`,
                text: "It lasts until the next change, in this track. The tablature does not change.",
                fields: [{ key: "clef", label: "Clef", type: "select", value: String(ops.staffOf(score, p).bars[p.bar].clef), options: clefs() }],
                answer: ({ clef }) => ({ label: "Clef", change: (s) => mk.setClef(s, p, Number(clef)) }),
            };
        case "keySignature": {
            const bar = ops.staffOf(score, p).bars[p.bar];
            const minor = bar.keySignatureType === alphaTab.model.KeySignatureType.Minor;
            return {
                title: `Key signature from ${atBar}`,
                text: "It lasts until the next change, in every track.",
                fields: [
                    { key: "mode", label: "Mode", type: "select", value: minor ? "minor" : "major", options: options(["major", "minor"], capital) },
                    { key: "key", label: "Key", type: "select", value: String(bar.keySignature), options: mk.KEYS.map((key) => ({ value: String(key.value), label: keyLabel(key) })) },
                ],
                answer: ({ key, mode }) => ({ label: "Key signature", change: (s) => mk.setKeySignature(s, p.bar, Number(key), mode === "minor") }),
            };
        }
        case "tripletFeel":
            return {
                title: `Triplet feel from ${atBar}`,
                text: "It lasts until the next change, and it is heard.",
                fields: [{ key: "feel", label: "Feel", type: "select", value: String(master.tripletFeel), options: mk.TRIPLET_FEELS.map((f) => ({ value: String(f.value), label: f.label })) }],
                answer: ({ feel }) => ({ label: "Triplet feel", change: (s) => mk.setTripletFeel(s, p.bar, Number(feel)) }),
            };
        case "direction":
            return {
                title: `Segno, coda or jump at ${atBar}`,
                fields: [{
                    key: "direction",
                    label: "Mark (the same again takes it out)",
                    type: "select",
                    value: "1",
                    options: mk.DIRECTIONS.map((d) => ({ value: String(d.value), label: d.label })),
                }],
                answer: ({ direction }) => ({
                    label: mk.DIRECTIONS.find((d) => String(d.value) === direction)!.label,
                    change: (s) => mk.toggleDirection(s, p.bar, Number(direction)),
                }),
            };
        case "tuplet":
            return {
                title: "Group of notes in the time of this beat",
                fields: [{ key: "count", label: "Notes in the group", type: "select", value: "5", options: options([2, 3, 4, 5, 6, 7, 8, 9]) }],
                answer: ({ count }) => ({ run: `tuplet${count}` }),
            };
    }
    return null;
}
