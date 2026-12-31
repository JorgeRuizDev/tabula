// Pitches as MIDI numbers, as frequencies and as names. A4 is MIDI 69 and, by default, 440 Hz.

/** The names with sharps, from C */
export const SHARP_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

export function hzOf(midi: number, reference = 440): number {
    return reference * 2 ** ((midi - 69) / 12);
}

/** Not rounded: the fraction is the distance in semitones */
export function midiOf(hz: number, reference = 440): number {
    return 69 + 12 * Math.log2(hz / reference);
}

/** The nearest note: C4 is { name: "C", octave: 4 } */
export function noteOf(midi: number): { name: string; octave: number } {
    const rounded = Math.round(midi);
    return { name: SHARP_NAMES[((rounded % 12) + 12) % 12], octave: Math.floor(rounded / 12) - 1 };
}

/** "C4", "F#2" */
export function noteName(midi: number): string {
    const { name, octave } = noteOf(midi);
    return name + octave;
}
