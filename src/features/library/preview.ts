/** A few bars of tablature as plain data, to draw them without the score engine. */
import type { model } from "@coderline/alphatab";

export interface PreviewBeat {
    /** From 0 to 1 in the bar */
    x: number;
    /** String from the highest one, zero-based, and what is written on it */
    notes: [number, string][];
    stem: boolean;
    /** Joined to the next beat */
    beam: boolean;
}

export interface Preview {
    strings: number;
    bars: { chords: { x: number; name: string }[]; beats: PreviewBeat[] }[];
}

const HALF = 2;
const EIGHTH = 8;

/** Undefined for a track without strings. */
export function readPreview(track: model.Track, from: number, count = 4): Preview | undefined {
    const staff = track.staves[0];
    const strings = staff.tuning.length;
    if (!strings || staff.isPercussion) {
        return undefined;
    }
    const bars = staff.bars.slice(from, from + count).map((bar) => {
        const { masterBar } = bar;
        const length = masterBar.calculateDuration();
        // Compound meters join by dotted quarters
        const group = masterBar.timeSignatureDenominator === 8 && masterBar.timeSignatureNumerator % 3 === 0 ? 1440 : 960;
        const beats = bar.voices[0].beats.filter((beat) => !beat.graceType);
        return {
            chords: beats.filter((beat) => beat.chord?.name).map((beat) => ({ x: beat.displayStart / length, name: beat.chord!.name })),
            beats: beats.map((beat, i) => {
                const next = beats[i + 1];
                return {
                    x: beat.displayStart / length,
                    // alphaTab counts the strings of a note from the lowest one
                    notes: beat.notes.filter((note) => note.string > 0 && !note.isTieDestination).map((note): [number, string] => [strings - note.string, note.isDead ? "x" : String(note.fret)]),
                    stem: beat.duration >= HALF,
                    beam: beat.duration >= EIGHTH && !!next && !next.isRest && next.duration >= EIGHTH && Math.floor(beat.displayStart / group) === Math.floor(next.displayStart / group),
                };
            }).filter((_, i) => !beats[i].isRest),
        };
    });
    return { strings, bars };
}
