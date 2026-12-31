import { hzOf, midiOf, noteOf } from "@/shared/music/pitch.ts";
import { readAudioInput } from "../../audio/audio-input.ts";

/**
 * The tunings of the tuner, and the note each string has to sound. No DOM here, except what is saved.
 *
 * A string is a MIDI note and, only in the advanced tunings, some cents away from it: an open chord in just
 * intonation sounds its thirds lower than an equal tempered one.
 */
export interface TunedString {
    midi: number;
    /** Away from the equal tempered note */
    cents?: number;
}

export type Instrument = "guitar" | "bass";

export interface Tuning {
    id: string;
    name: string;
    instrument: Instrument;
    /** From the lowest string to the highest */
    strings: TunedString[];
    /** Its strings are not on equal tempered notes, or it was made here */
    isAdvanced?: boolean;
    isCustom?: boolean;
    /** Why the cents */
    about?: string;
}

/** What a string has to sound */
export function targetHz(string: TunedString, reference = 440): number {
    return hzOf(string.midi + (string.cents ?? 0) / 100, reference);
}

export function centsFrom(hz: number, target: number): number {
    return 1200 * Math.log2(hz / target);
}

const strings = (...midi: number[]): TunedString[] => midi.map((note) => ({ midi: note }));
const shifted = (tuning: TunedString[], semitones: number) => tuning.map(({ midi, cents }) => ({ midi: midi + semitones, cents }));

const STANDARD = strings(40, 45, 50, 55, 59, 64);
const SEVEN = strings(35, 40, 45, 50, 55, 59, 64);
const BASS = strings(28, 33, 38, 43);
const JUST = "Fifths 2 cents higher and major thirds 14 cents lower than on the frets: the open chord rings without beating, the chords on the frets sound a bit off.";

export const TUNINGS: Tuning[] = [
    { id: "standard", name: "Standard", instrument: "guitar", strings: STANDARD },
    { id: "half-down", name: "Half step down", instrument: "guitar", strings: shifted(STANDARD, -1) },
    { id: "whole-down", name: "Whole step down", instrument: "guitar", strings: shifted(STANDARD, -2) },
    { id: "drop-d", name: "Drop D", instrument: "guitar", strings: strings(38, 45, 50, 55, 59, 64) },
    { id: "drop-c-sharp", name: "Drop C#", instrument: "guitar", strings: strings(37, 44, 49, 54, 58, 63) },
    { id: "drop-c", name: "Drop C", instrument: "guitar", strings: strings(36, 43, 48, 53, 57, 62) },
    { id: "drop-b", name: "Drop B", instrument: "guitar", strings: strings(35, 42, 47, 52, 56, 61) },
    { id: "dadgad", name: "DADGAD", instrument: "guitar", strings: strings(38, 45, 50, 55, 57, 62) },
    { id: "open-g", name: "Open G", instrument: "guitar", strings: strings(38, 43, 50, 55, 59, 62) },
    { id: "open-d", name: "Open D", instrument: "guitar", strings: strings(38, 45, 50, 54, 57, 62) },
    { id: "open-e", name: "Open E", instrument: "guitar", strings: strings(40, 47, 52, 56, 59, 64) },
    { id: "open-a", name: "Open A", instrument: "guitar", strings: strings(40, 45, 52, 57, 61, 64) },
    { id: "open-c", name: "Open C", instrument: "guitar", strings: strings(36, 43, 48, 55, 60, 64) },
    { id: "seven", name: "7 strings · Standard", instrument: "guitar", strings: SEVEN },
    { id: "seven-drop-a", name: "7 strings · Drop A", instrument: "guitar", strings: strings(33, 40, 45, 50, 55, 59, 64) },
    { id: "bass", name: "Bass · Standard", instrument: "bass", strings: BASS },
    { id: "bass-drop-d", name: "Bass · Drop D", instrument: "bass", strings: strings(26, 33, 38, 43) },
    { id: "bass-half-down", name: "Bass · Half step down", instrument: "bass", strings: shifted(BASS, -1) },
    { id: "bass-five", name: "Bass · 5 strings", instrument: "bass", strings: strings(23, 28, 33, 38, 43) },
    {
        id: "open-g-just",
        name: "Open G · just",
        instrument: "guitar",
        isAdvanced: true,
        about: JUST,
        strings: [{ midi: 38, cents: 2 }, { midi: 43 }, { midi: 50, cents: 2 }, { midi: 55 }, { midi: 59, cents: -14 }, { midi: 62, cents: 2 }],
    },
    {
        id: "open-d-just",
        name: "Open D · just",
        instrument: "guitar",
        isAdvanced: true,
        about: JUST,
        strings: [{ midi: 38 }, { midi: 45, cents: 2 }, { midi: 50 }, { midi: 54, cents: -14 }, { midi: 57, cents: 2 }, { midi: 62 }],
    },
    {
        id: "open-e-just",
        name: "Open E · just",
        instrument: "guitar",
        isAdvanced: true,
        about: JUST,
        strings: [{ midi: 40 }, { midi: 47, cents: 2 }, { midi: 52 }, { midi: 56, cents: -14 }, { midi: 59, cents: 2 }, { midi: 64 }],
    },
    {
        id: "dadgad-just",
        name: "DADGAD · just",
        instrument: "guitar",
        isAdvanced: true,
        about: "The A strings 2 cents higher, as fifths of the D strings: the drones ring without beating.",
        strings: [{ midi: 38 }, { midi: 45, cents: 2 }, { midi: 50 }, { midi: 55, cents: -2 }, { midi: 57, cents: 2 }, { midi: 62 }],
    },
];

/** A tuning of a score, as alphaTab gives it: from the highest string to the lowest */
export function tuningOfSong(name: string, notes: number[]): Tuning {
    const low = [...notes].reverse();
    return { id: "song", name, instrument: low[0] < 35 && low.length <= 5 ? "bass" : "guitar", strings: strings(...low) };
}

/** Its notes, without the octaves */
export function spell(tuning: Tuning): string {
    return tuning.strings.map(({ midi }) => noteOf(midi).name).join(" ");
}

/**
 * The string that is being played: the closest one, counted in cents. Without a clear winner, the one that was
 * already chosen, so a note between two strings does not jump from one to the other.
 */
export function closestString(hz: number, tuning: Tuning, reference: number, current: number | null): number {
    let best = 0;
    let bestCents = Infinity;
    tuning.strings.forEach((string, i) => {
        const away = Math.abs(centsFrom(hz, targetHz(string, reference)));
        if (away < bestCents) {
            [best, bestCents] = [i, away];
        }
    });
    if (current !== null && current !== best && tuning.strings[current]) {
        const currentCents = Math.abs(centsFrom(hz, targetHz(tuning.strings[current], reference)));
        if (currentCents - bestCents < 60) {
            return current;
        }
    }
    return best;
}

/** What is saved of the tuner, in this browser */
export interface TunerSettings {
    tuningId: string;
    /** Hz of A4 */
    reference: number;
    /** Cents that count as in tune */
    tolerance: number;
    display: "needle" | "strobe";
    custom: Tuning[];
    inputId: string;
    channel: number;
}

const KEY = "tuner-settings";
export const REFERENCES = { min: 415, max: 466 };

export function readTunerSettings(storage: Pick<Storage, "getItem"> = localStorage): TunerSettings {
    let saved: Partial<TunerSettings> = {};
    try {
        saved = JSON.parse(storage.getItem(KEY) ?? "{}") ?? {};
    } catch {
        // Starts again
    }
    const reference = Number(saved.reference);
    const tolerance = Number(saved.tolerance);
    const custom = Array.isArray(saved.custom)
        ? saved.custom.filter((tuning) => tuning && typeof tuning.name === "string" && Array.isArray(tuning.strings) && tuning.strings.every((s) => Number.isFinite(s?.midi)))
            .map((tuning) => ({ ...tuning, isCustom: true, isAdvanced: true }))
        : [];
    return {
        tuningId: typeof saved.tuningId === "string" ? saved.tuningId : "standard",
        reference: reference >= REFERENCES.min && reference <= REFERENCES.max ? reference : 440,
        tolerance: tolerance >= 0.5 && tolerance <= 10 ? tolerance : 2,
        display: saved.display === "strobe" ? "strobe" : "needle",
        custom,
        // The same one as Listen
        ...readAudioInput(storage),
    };
}

export function saveTunerSettings(settings: TunerSettings, storage: Pick<Storage, "setItem"> = localStorage): void {
    const custom = settings.custom.map(({ id, name, instrument, strings }) => ({ id, name, instrument, strings }));
    const { inputId: _inputId, channel: _channel, ...own } = settings;
    storage.setItem(KEY, JSON.stringify({ ...own, custom }));
}
