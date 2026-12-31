/** What a score says of the strokes and the fingering of a bar (R69). */
import type { model } from "@coderline/alphatab";
import { fitsName, usualShape } from "../player/chord-shapes.ts";
import type { Attack } from "./strum.ts";

// Values of alphaTab, which is only loaded with the player
const PICK = { 1: "up", 2: "down" } as const;
const BRUSH = { 1: "up", 2: "down", 3: "up", 4: "down" } as const;

function textStroke(text: string | null | undefined): Attack["written"] {
    const symbol = text?.trim().replace(/\uFE0F/g, "");
    if (!symbol) return;
    if (/^(?:↑|⇧|⬆|[vV∨∧])$/.test(symbol)) return "up";
    if (/^(?:↓|⇩|⬇|⊓|Π|П|┌─┐|∏)$/.test(symbol)) return "down";
}

/** Struck beats of a bar. Notes struck at once are one attack, and tied ones none. */
export function readAttacks(track: model.Track, bar: number): Attack[] {
    const attacks = new Map<number, Attack>();
    for (const voice of track.staves[0].bars[bar]?.voices ?? []) {
        for (const beat of voice.beats) {
            const notes = beat.notes.filter((note) => !note.isTieDestination);
            if (beat.graceType || !notes.length) {
                continue;
            }
            const tick = Math.round(beat.displayStart);
            const direction = PICK[beat.pickStroke as 1 | 2] ?? BRUSH[beat.brushType as 1 | 2 | 3 | 4] ?? textStroke(beat.text);
            const written = notes.every((note) => note.isDead) ? "muted" : direction;
            const previous = attacks.get(tick);
            const accent = previous?.accent || notes.some((note) => note.accentuated === 1 || note.accentuated === 2);
            attacks.set(tick, { tick, written: previous?.written ?? written, accent });
        }
    }
    return [...attacks.values()].sort((a, b) => a.tick - b.tick);
}

export interface Fingering {
    /** Empty when the score does not say it */
    name: string;
    /** Where the positions come from. "usual" is only from the name, and "none" when there is nothing. */
    origin: "diagram" | "tab" | "usual" | "none";
    /** From the highest string. Null is a string that is not played. */
    frets: (number | null)[];
    /** From the thumb, 0, to the little finger, 4. Null when it is not written. */
    fingers: (number | null)[];
}

export const ORIGINS: Record<Fingering["origin"], string> = { diagram: "Diagram of the score", tab: "Notes of the tab", usual: "Usual position", none: "" };

/** The one that Songsterr writes for every chord, whatever its name */
const FILLER = "3,1,2,2,0,-1";

/** Frets of the diagram of a chord, null without one. Some files repeat the same for all, and it is not theirs. */
function diagramOf(chord: model.Chord, staff: model.Staff): number[] | null {
    const { name, strings } = chord;
    const isRepeated = [...staff.chords?.values() ?? []].some((other) => other.name !== name && String(other.strings) === String(strings));
    const isTheirs = (!isRepeated && String(strings) !== FILLER) || fitsName(name, strings, staff.tuning);
    return strings.some((fret) => fret >= 0) && isTheirs ? strings : null;
}

function fromNotes(beat: model.Beat, strings: number): Pick<Fingering, "frets" | "fingers"> {
    const frets: (number | null)[] = Array(strings).fill(null);
    const fingers: (number | null)[] = Array(strings).fill(null);
    for (const note of beat.notes) {
        // alphaTab counts the strings of a note from the lowest one
        const i = strings - note.string;
        if (note.string > 0 && i >= 0 && !note.isDead) {
            frets[i] = note.fret;
            fingers[i] = note.leftHandFinger >= 0 ? note.leftHandFinger : null;
        }
    }
    return { frets, fingers };
}

/** The chord in force at a tick of a bar. What the score says goes first, and then the usual position for its name. */
export function readFingering(track: model.Track, bar: number, tick: number): Fingering {
    const staff = track.staves[0];
    const strings = staff.tuning.length;
    let struck: model.Beat | undefined;
    let named: model.Beat | undefined;
    for (let i = bar; i >= 0 && !named; i--) {
        const beats = (staff.bars[i]?.voices ?? []).flatMap((voice) => voice.beats).filter((beat) => i < bar || beat.displayStart <= tick)
            .sort((a, b) => a.displayStart - b.displayStart);
        named = beats.findLast((beat) => beat.chord);
        // Notes of another bar do not tell the chord of this one
        struck ??= i === bar ? beats.findLast((beat) => beat.notes.some((note) => note.string > 0)) : undefined;
    }
    // What was struck before a chord is of the previous one
    if (struck && named && struck.voice.bar.index === named.voice.bar.index && struck.displayStart < named.displayStart) {
        struck = undefined;
    }
    const read = struck && fromNotes(struck, strings);
    // Other notes struck later are another chord, although the score does not name it. A single line of notes is not.
    const diagram = named?.chord ? diagramOf(named.chord, staff) : null;
    const isWhole = !!read && read.frets.filter((fret) => fret !== null).length > 2;
    const isOther = !!diagram && isWhole && struck !== named && read.frets.some((fret, i) => fret !== null && fret !== diagram[i]);
    const chord = isOther ? undefined : named?.chord;
    const name = chord?.name ?? "";
    if (chord && diagram) {
        return { name, origin: "diagram", frets: diagram.map((fret) => fret < 0 ? null : fret), fingers: diagram.map(() => null) };
    }
    // One or two notes, as in an arpeggio, are not the chord
    const usual = chord && !isWhole ? usualShape(name, staff.tuning) : null;
    if (usual) {
        return { name, origin: "usual", frets: usual, fingers: usual.map(() => null) };
    }
    if (read?.frets.some((fret) => fret !== null)) {
        return { name, origin: "tab", ...read };
    }
    return { name, origin: "none", frets: [], fingers: [] };
}
