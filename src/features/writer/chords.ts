/**
 * Chords and scales of the score editor (02 bis: A, Shift+A, Alt+F, Shift+S): naming the
 * notes of a beat, the fingerings of a chord on the strings of the track, and scale shapes.
 * Plain functions on MIDI notes, so they do not depend on alphaTab.
 */

export const NOTE_NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
const LETTERS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Chord qualities, as intervals over the root, the plainest first */
const QUALITIES: { suffix: string; intervals: number[] }[] = [
    { suffix: "", intervals: [0, 4, 7] },
    { suffix: "m", intervals: [0, 3, 7] },
    { suffix: "5", intervals: [0, 7] },
    { suffix: "7", intervals: [0, 4, 7, 10] },
    { suffix: "maj7", intervals: [0, 4, 7, 11] },
    { suffix: "m7", intervals: [0, 3, 7, 10] },
    { suffix: "sus4", intervals: [0, 5, 7] },
    { suffix: "sus2", intervals: [0, 2, 7] },
    { suffix: "6", intervals: [0, 4, 7, 9] },
    { suffix: "m6", intervals: [0, 3, 7, 9] },
    { suffix: "add9", intervals: [0, 2, 4, 7] },
    { suffix: "madd9", intervals: [0, 2, 3, 7] },
    { suffix: "9", intervals: [0, 2, 4, 7, 10] },
    { suffix: "m9", intervals: [0, 2, 3, 7, 10] },
    { suffix: "maj9", intervals: [0, 2, 4, 7, 11] },
    { suffix: "7sus4", intervals: [0, 5, 7, 10] },
    { suffix: "dim", intervals: [0, 3, 6] },
    { suffix: "dim7", intervals: [0, 3, 6, 9] },
    { suffix: "m7b5", intervals: [0, 3, 6, 10] },
    { suffix: "aug", intervals: [0, 4, 8] },
    { suffix: "mMaj7", intervals: [0, 3, 7, 11] },
    // Without the fifth, as they are often played
    { suffix: "7", intervals: [0, 4, 10] },
    { suffix: "m7", intervals: [0, 3, 10] },
    { suffix: "maj7", intervals: [0, 4, 11] },
];

const pc = (note: number) => ((note % 12) + 12) % 12;

/**
 * The name of the chord the notes make, such as Am7 or D/F#. Null when they make none:
 * fewer than two pitch classes, or no quality that has them all.
 */
export function detectChord(notes: number[]): string | null {
    const classes = [...new Set(notes.map(pc))];
    if (classes.length < 2) return null;
    const bass = pc(Math.min(...notes));
    let best: { name: string; score: number } | null = null;
    for (const root of classes) {
        const intervals = new Set(classes.map((item) => pc(item - root)));
        QUALITIES.forEach((quality, rank) => {
            if (quality.intervals.length !== intervals.size || !quality.intervals.every((interval) => intervals.has(interval))) return;
            // The bass as root wins, then the plainest quality
            const score = (root === bass ? 0 : 100) + rank;
            if (!best || score < best.score) {
                best = { name: NOTE_NAMES[root] + quality.suffix + (root === bass ? "" : `/${NOTE_NAMES[bass]}`), score };
            }
        });
    }
    return (best as { name: string } | null)?.name ?? null;
}

/** Root, chord tones and bass of a name such as F#m7 or C/E. Null when it is not understood. */
/** A chord name read loosely: am7, AM7 and Am7 are the same chord, and so are Bb and bb */
function readChordName(name: string): { root: number; quality: { suffix: string; intervals: number[] }; bass: number | null } | null {
    const match = /^([A-Ga-g])([#b]?)(.*?)(?:\/([A-Ga-g])([#b]?))?$/.exec(name.trim());
    if (!match) return null;
    const note = (letter: string, accidental: string) => pc(LETTERS[letter.toUpperCase()] + (accidental === "#" ? 1 : accidental === "b" ? -1 : 0));
    const typed = match[3];
    const aliases = (suffix: string) => suffix.replace(/^M$/, "").replace(/^min(?!or)/, "m").replace(/^M7/, "maj7").replace(/^maj$/, "").replace(/^-/, "m");
    // As written first, where M and m differ; then in any case, where "M" alone means major
    const quality = QUALITIES.find((item) => item.suffix === aliases(typed)) ??
        QUALITIES.find((item) => item.suffix.toLowerCase() === aliases(typed.toLowerCase().replace(/^maj7?$/, (all) => all === "maj" ? "" : "maj7")).toLowerCase());
    if (!quality) return null;
    return { root: note(match[1], match[2]), quality, bass: match[4] ? note(match[4], match[5]) : null };
}

export function parseChord(name: string): { root: number; tones: number[]; bass: number } | null {
    const chord = readChordName(name);
    if (!chord) return null;
    const bass = chord.bass ?? chord.root;
    return { root: chord.root, tones: [...new Set([...chord.quality.intervals.map((interval) => pc(chord.root + interval)), bass])], bass };
}

/** The name as it is usually written (am7 → Am7, c/e → C/E), or null when it is not a known chord */
export function chordName(name: string): string | null {
    const chord = readChordName(name);
    if (!chord) return null;
    const accidental = /^[A-Ga-g]([#b]?)/.exec(name.trim())![1];
    const root = name.trim()[0].toUpperCase() + accidental;
    const bassMatch = /\/([A-Ga-g])([#b]?)$/.exec(name.trim());
    return root + chord.quality.suffix + (bassMatch ? `/${bassMatch[1].toUpperCase()}${bassMatch[2]}` : "");
}

/** Frets of a fingering, from the lowest string to the highest; -1 is a string not played */
export type Fingering = number[];

/**
 * The ways of playing a chord on these strings, the most common first: every chord tone,
 * the bass on the lowest string played, at least three strings, a stretch of four frets.
 * @param tuning Open notes from the lowest string to the highest
 */
export function fingerings(name: string, tuning: number[], maxFret = 15, limit = 24): Fingering[] {
    const chord = parseChord(name);
    if (!chord || tuning.length < 3) return [];
    const found: { frets: Fingering; cost: number }[] = [];
    const strings = tuning.length;
    for (let position = 0; position <= maxFret - 3; position++) {
        // Each string: muted, open or a fret of the window
        const options = tuning.map((open) => {
            const list = [-1];
            if (chord.tones.includes(pc(open))) list.push(0);
            for (let fret = Math.max(position, 1); fret <= position + 3; fret++) {
                if (chord.tones.includes(pc(open + fret))) list.push(fret);
            }
            return list;
        });
        const frets: number[] = new Array(strings).fill(-1);
        const walk = (string: number) => {
            if (string === strings) {
                const played = frets.map((fret, i) => fret < 0 ? -1 : tuning[i] + fret).filter((note) => note >= 0);
                if (played.length < 3) return;
                const first = frets.findIndex((fret) => fret >= 0);
                if (pc(tuning[first] + frets[first]) !== chord.bass) return;
                // No muted string between two played ones: it could not be strummed
                const last = frets.findLastIndex((fret) => fret >= 0);
                if (frets.slice(first, last + 1).some((fret) => fret < 0)) return;
                const classes = new Set(played.map(pc));
                if (!chord.tones.every((tone) => classes.has(tone))) return;
                const fretted = frets.filter((fret) => fret > 0);
                if (fretted.length && Math.min(...fretted) !== Math.max(position, 1) && position > 0) return;
                const lowest = fretted.length ? Math.min(...fretted) : 0;
                const cost = lowest * 3 + (strings - played.length) * 2 + fretted.length + (Math.max(...fretted, 0) - lowest);
                found.push({ frets: [...frets], cost });
                return;
            }
            for (const fret of options[string]) {
                frets[string] = fret;
                walk(string + 1);
            }
            frets[string] = -1;
        };
        walk(0);
    }
    const seen = new Set<string>();
    return found.sort((a, b) => a.cost - b.cost).map((item) => item.frets).filter((frets) => {
        const key = frets.join(",");
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    }).slice(0, limit);
}

// ---------------------------------------------------------------- Scales

export const SCALES: Record<string, { label: string; intervals: number[] }> = {
    major: { label: "major", intervals: [0, 2, 4, 5, 7, 9, 11] },
    minor: { label: "minor", intervals: [0, 2, 3, 5, 7, 8, 10] },
    majorPentatonic: { label: "major pentatonic", intervals: [0, 2, 4, 7, 9] },
    minorPentatonic: { label: "minor pentatonic", intervals: [0, 3, 5, 7, 10] },
    blues: { label: "blues", intervals: [0, 3, 5, 6, 7, 10] },
    dorian: { label: "dorian", intervals: [0, 2, 3, 5, 7, 9, 10] },
    mixolydian: { label: "mixolydian", intervals: [0, 2, 4, 5, 7, 9, 10] },
    harmonicMinor: { label: "harmonic minor", intervals: [0, 2, 3, 5, 7, 8, 11] },
};

/** How a scale diagram is written over a beat, so that it is kept in the Guitar Pro file */
export const SCALE_PREFIX = "Scale: ";

export interface ScaleMark {
    root: number;
    scale: string;
    /** First fret of the window */
    position: number;
}

export function scaleText(mark: ScaleMark): string {
    return `${SCALE_PREFIX}${NOTE_NAMES[mark.root]} ${SCALES[mark.scale].label} @${mark.position}`;
}

export function readScale(text: string | null | undefined): ScaleMark | null {
    if (!text?.startsWith(SCALE_PREFIX)) return null;
    const match = /^([A-G][#b]?) (.+?)(?: @(\d+))?$/.exec(text.slice(SCALE_PREFIX.length).trim());
    if (!match) return null;
    const scale = Object.keys(SCALES).find((key) => SCALES[key].label === match[2]);
    const root = parseChord(match[1]);
    if (!scale || !root) return null;
    return { root: root.root, scale, position: Number(match[3] ?? 0) };
}

/**
 * The dots of a scale in a window of five frets: string from the lowest, fret, and whether
 * it is the root.
 */
export function scaleDots(mark: ScaleMark, tuning: number[]): { string: number; fret: number; root: boolean }[] {
    const intervals = SCALES[mark.scale].intervals;
    const dots = [];
    for (let string = 0; string < tuning.length; string++) {
        for (let fret = mark.position; fret <= mark.position + 4; fret++) {
            const interval = pc(tuning[string] + fret - mark.root);
            if (intervals.includes(interval)) dots.push({ string, fret, root: interval === 0 });
        }
    }
    return dots;
}
