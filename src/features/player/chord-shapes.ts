/** Usual positions of a chord on a guitar, by its name (R75). For scores that only have the name. */

const NOTES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 } as const;

/** Semitones from the root of what makes each chord, by the ways to write it */
const KINDS: { names: string[]; notes: number[] }[] = [
    { names: ["", "maj", "M"], notes: [0, 4, 7] },
    { names: ["m", "min", "-"], notes: [0, 3, 7] },
    { names: ["5"], notes: [0, 7] },
    { names: ["7", "dom7"], notes: [0, 4, 7, 10] },
    { names: ["maj7", "M7", "Δ", "Δ7"], notes: [0, 4, 7, 11] },
    { names: ["m7", "min7", "-7"], notes: [0, 3, 7, 10] },
    { names: ["6"], notes: [0, 4, 7, 9] },
    { names: ["m6", "min6"], notes: [0, 3, 7, 9] },
    { names: ["9"], notes: [0, 2, 4, 7, 10] },
    { names: ["add9", "add2"], notes: [0, 2, 4, 7] },
    { names: ["sus2"], notes: [0, 2, 7] },
    { names: ["sus4", "sus"], notes: [0, 5, 7] },
    { names: ["7sus4", "7sus"], notes: [0, 5, 7, 10] },
    { names: ["dim", "°", "o"], notes: [0, 3, 6] },
    { names: ["dim7", "°7", "o7"], notes: [0, 3, 6, 9] },
    { names: ["m7b5", "ø", "Ø", "ø7", "Ø7"], notes: [0, 3, 6, 10] },
    { names: ["aug", "+"], notes: [0, 4, 8] },
];

/** From the lowest string. x is not played. */
const OPEN: Record<string, string> = {
    C: "x32010",
    D: "xx0232",
    G: "320003",
    Dm: "xx0231",
    C7: "x32310",
    D7: "xx0212",
    G7: "320001",
    B7: "x21202",
    Cmaj7: "x32000",
    Dmaj7: "xx0222",
    Fmaj7: "xx3210",
    Gmaj7: "320002",
    Dm7: "xx0211",
    C6: "x32210",
    D6: "xx0202",
    G6: "320000",
    Cadd9: "x32030",
    Eadd9: "022102",
    Fadd9: "xx3213",
    Gadd9: "320203",
    Dsus2: "xx0230",
    Fsus2: "xx3011",
    Csus4: "x33011",
    Dsus4: "xx0233",
    Gsus4: "330013",
    A9: "x02423",
    "C/E": "032010",
    "C/G": "332010",
    "D/F#": "200232",
    "D/A": "x00232",
    "G/B": "x20003",
    "Am/G": "302210",
    "Am/E": "002210",
    "Dsus2/A": "x00230",
};
/** With the root on the lowest string, and on the next one. They move along the neck. */
const ON_SIXTH: Record<string, number[]> = {
    "": [0, 2, 2, 1, 0, 0],
    m: [0, 2, 2, 0, 0, 0],
    "5": [0, 2, 2, -1, -1, -1],
    "7": [0, 2, 0, 1, 0, 0],
    maj7: [0, 2, 1, 1, 0, 0],
    m7: [0, 2, 0, 0, 0, 0],
    "6": [0, 2, 2, 1, 2, 0],
    sus4: [0, 2, 2, 2, 0, 0],
    "7sus4": [0, 2, 0, 2, 0, 0],
};
const ON_FIFTH: Record<string, number[]> = {
    "": [-1, 0, 2, 2, 2, 0],
    m: [-1, 0, 2, 2, 1, 0],
    "5": [-1, 0, 2, 2, -1, -1],
    "7": [-1, 0, 2, 0, 2, 0],
    maj7: [-1, 0, 2, 1, 2, 0],
    m7: [-1, 0, 2, 0, 1, 0],
    "6": [-1, 0, 2, 2, 2, 2],
    m6: [-1, 0, 2, 2, 1, 2],
    "9": [-1, 1, 0, 1, 1, 1],
    add9: [-1, 0, 2, 4, 2, 0],
    sus2: [-1, 0, 2, 2, 0, 0],
    sus4: [-1, 0, 2, 2, 3, 0],
    "7sus4": [-1, 0, 2, 0, 3, 0],
    dim: [-1, 0, 1, 2, 1, -1],
    dim7: [-1, 0, 1, 2, 1, 2],
    m7b5: [-1, 0, 1, 0, 1, -1],
    aug: [-1, 0, 3, 2, 2, 1],
};

/** Between the strings of a guitar, from the highest. Tuned down as a whole, the positions are the same. */
const INTERVALS = [5, 4, 5, 5, 5];

function readNote(text: string): number | null {
    const [, letter, sign] = /^([A-G])([#b]?)$/.exec(text) ?? [];
    return letter ? (NOTES[letter as keyof typeof NOTES] + (sign === "#" ? 1 : sign === "b" ? 11 : 0)) % 12 : null;
}

function readName(name: string) {
    const [, note, rest, bass] = /^([A-G][#b]?)([^/]*)(?:\/([A-G][#b]?))?$/.exec(name.trim().replace(/♯/g, "#").replace(/♭/g, "b")) ?? [];
    const root = note ? readNote(note) : null;
    const kind = KINDS.find(({ names }) => names.includes((rest ?? "").replace(/[()\s]/g, "")));
    return root === null || !kind ? null : { root, kind, bass: bass ? readNote(bass) : null };
}

export function isChordName(text: string): boolean {
    return readName(text) !== null;
}

/** Whether every note of a diagram belongs to the chord of that name. */
export function fitsName(name: string, frets: (number | null)[], tuning: number[]): boolean {
    const chord = readName(name);
    if (!chord) {
        return false;
    }
    const allowed = [...chord.kind.notes.map((note) => (chord.root + note) % 12), chord.bass];
    const played = frets.flatMap((fret, i) => fret === null || fret < 0 ? [] : [(tuning[i] + fret) % 12]);
    return played.includes(chord.root) && played.every((note) => allowed.includes(note));
}

/** Frets from the highest string, null for one that is not played. Null when the name or the tuning is not a known one. */
export function usualShape(name: string, tuning: number[]): (number | null)[] | null {
    const chord = readName(name);
    if (!chord || tuning.length !== 6 || INTERVALS.some((interval, i) => tuning[i] - tuning[i + 1] !== interval)) {
        return null;
    }
    const open = Object.entries(OPEN).find(([other]) => {
        const { root, kind, bass } = readName(other)!;
        return root === chord.root && kind === chord.kind && bass === chord.bass;
    });
    if (open) {
        return [...open[1]].map((fret) => fret === "x" ? null : Number(fret)).reverse();
    }
    if (chord.bass !== null && chord.bass !== chord.root) {
        return null;
    }
    const kind = chord.kind.names[0] === "maj" ? "" : chord.kind.names[0];
    const [shape] = [[ON_SIXTH[kind], NOTES.E], [ON_FIFTH[kind], NOTES.A]].flatMap(([frets, string]) => {
        if (!frets) return [];
        const root = (frets as number[]).find((fret) => fret >= 0)!;
        // Some have a note before the root
        let fret = (chord.root - (string as number) - root + 24) % 12;
        if (fret < 0) fret += 12;
        return [{ frets: frets as number[], fret }];
    }).sort((a, b) => a.fret - b.fret);
    return shape ? shape.frets.map((fret) => fret < 0 ? null : fret + shape.fret).reverse() : null;
}
