/**
 * How a hand bends and shakes a string. alphaTab goes from one point of a bend to
 * the next in a straight line that takes all the time there is, and its vibrato is
 * the same sine from the first instant. A hand gets there soon and waits, and lets
 * the note sound before it shakes it. Pitches are in semitones, and times in ms.
 */

export interface Segment {
    at: number;
    length: number;
    from: number;
    to: number;
}

/** A hand takes this long to bend, and longer the farther it goes */
const BEND = 95, BEND_SEMITONE = 55;
/** The new pitch is heard before the finger pushes */
const PREPARE = 45;

const ease = (x: number) => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
/** Between -1 and 1, always the same for each number */
const chance = (seed: number) => {
    const x = Math.sin(seed * 12.9898 + 4.137) * 43758.5453;
    return 2 * (x - Math.floor(x)) - 1;
};

/** Curves with many points were drawn, or measured in a recording: they already are what a hand did. */
export function isDrawn(segments: Segment[]): boolean {
    const moves = segments.filter(({ from, to }) => Math.abs(to - from) > 0.01);
    return moves.some((move, i) => {
        const next = moves[i + 1];
        return next && Math.abs(next.at - move.at - move.length) < 2 && Math.sign(next.to - next.from) === Math.sign(move.to - move.from);
    });
}

export function bentPitch(segments: Segment[], time: number): number {
    const current = segments.findLast(({ at }) => at <= time) ?? segments[0];
    if (!current) return 0;
    const { at, length, from, to } = current;
    const span = Math.min(length, BEND + BEND_SEMITONE * Math.abs(to - from));
    return from + (to - from) * ease((time - at - Math.min(PREPARE, length - span)) / Math.max(1, span));
}

export interface Vibrato {
    base: number;
    /** Semitones from one side to the other */
    depth: number;
    /** The note was already shaking */
    goesOn: boolean;
    seed: number;
}

/** On a fret the string can only be pushed, so the pitch goes up from the note. On top of a bend it falls from it. */
export function shakenPitch({ base, depth, goesOn, seed }: Vibrato, time: number): number {
    const wait = goesOn ? 0 : 110 + 40 * chance(seed);
    const since = time - wait;
    if (since <= 0) return base;
    const grown = goesOn ? 1 : ease(since / 320);
    // It starts slower and hurries a little, and no turn is like the one before
    const rate = 5.3 + 0.35 * chance(seed + 1);
    const turns = rate * since / 1000 + 0.07 * Math.sin(since / 410 + seed) - 0.07 * Math.sin(seed);
    const uneven = 1 + 0.14 * chance(seed + 7 * Math.floor(Math.max(0, turns)) + 2);
    return base + (base > 0.01 ? -1 : 1) * depth * grown * uneven * (1 - Math.cos(2 * Math.PI * turns)) / 2;
}
