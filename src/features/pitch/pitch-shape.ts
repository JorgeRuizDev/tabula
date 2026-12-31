/**
 * How a measured note is drawn and corrected: a few points joined smoothly, with a vibrato over them.
 * The kept curve is made again from that shape, so it has no jumps, holes or wrong octaves.
 */
import { clamp, median } from "@/shared/math.ts";
import { CURVE_MS, differences, MAX_CURVE, type MeasuredNote } from "./expression.ts";

/** Milliseconds from the start of the note, and cents over the fret */
export type Key = [ms: number, cents: number];

export interface Shape {
    /** In order, the first at 0 and the last at the end of the note */
    keys: Key[];
    vibrato?: { from: number; to: number; hz: number; cents: number };
    tremolo?: { hz: number; db: number };
}

/** A string bends this far at most, up or down */
const MAX_CENTS = 1200;
/** Points closer than this are one */
const MIN_GAP_MS = CURVE_MS;
/** Smaller moves are the hand, not a bend */
const MIN_BEND = 40;
/** A reading this far from the ones around it is another octave or a wrong one */
const OCTAVE_ERROR = 600;
/** Holes this long are filled from both sides, in points */
const MAX_HOLE = 6;
const MIN_VIBRATO_CENTS = 8;
const VIBRATO_HZ: [number, number] = [2.5, 12];
/** The vibrato starts and stops softly over this time, so the curve does not jump */
const FADE_IN_MS = 120;
const FADE_OUT_MS = 60;

export function lengthOf(note: Pick<MeasuredNote, "durationMs" | "curve">): number {
    return Math.max(CURVE_MS * 2, note.durationMs ?? note.curve.length * CURVE_MS);
}

const clampCents = (cents: number) => clamp(cents, -MAX_CENTS, MAX_CENTS);
const ease = (a: number) => a * a * (3 - 2 * a);

/**
 * The readings that can be trusted: wrong octaves folded back or dropped, single spikes dropped, short holes
 * filled from both sides. Null stays where nothing was heard for long.
 */
export function cleanCurve(curve: (number | null)[]): (number | null)[] {
    const known = (from: number, to: number) => curve.slice(Math.max(0, from), Math.max(0, to)).filter((v): v is number => v !== null);
    const clean = curve.map((value, i) => {
        if (value === null) return null;
        const around = [...known(i - 4, i), ...known(i + 1, i + 5)];
        if (around.length < 2) return value;
        const reference = median(around);
        const off = value - reference;
        if (Math.abs(off) <= OCTAVE_ERROR) return value;
        const folded = value - 1200 * Math.round(off / 1200);
        return Math.abs(folded - reference) < 100 ? folded : null;
    });
    // A point that goes far and comes straight back
    for (let i = 1; i < clean.length - 1; i++) {
        const [before, value, after] = [clean[i - 1], clean[i], clean[i + 1]];
        if (before === null || value === null || after === null) continue;
        if (Math.abs(value - before) > 100 && Math.abs(value - after) > 100 && Math.sign(value - before) !== Math.sign(after - value)) clean[i] = null;
    }
    for (let i = 1; i < clean.length; i++) {
        if (clean[i] !== null || clean[i - 1] === null) continue;
        let j = i;
        while (j < clean.length && clean[j] === null) j++;
        if (j < clean.length && j - i <= MAX_HOLE) {
            const [from, to] = [clean[i - 1]!, clean[j]!];
            for (let k = i; k < j; k++) clean[k] = from + ((to - from) * (k - i + 1)) / (j - i + 1);
        }
        i = j;
    }
    return clean.map((value) => value === null ? null : Math.round(clampCents(value)));
}

/** The keys in order, inside the note, far enough apart, with the ends at 0 and at the length. */
export function tidyKeys(keys: Key[], length: number): Key[] {
    const sorted = keys.map(([ms, cents]): Key => [clamp(Math.round(ms), 0, length), Math.round(clampCents(cents))]).sort((a, b) => a[0] - b[0]);
    const tidy: Key[] = [];
    for (const key of sorted) {
        const last = tidy.at(-1);
        if (last && key[0] - last[0] < MIN_GAP_MS) {
            // The later one wins, except at the start
            if (tidy.length > 1) tidy[tidy.length - 1] = key;
            continue;
        }
        tidy.push(key);
    }
    if (!tidy.length) return [[0, 0], [length, 0]];
    tidy[0] = [0, tidy[0][1]];
    if (tidy.length === 1) tidy.push([length, tidy[0][1]]);
    if (length - tidy.at(-1)![0] < MIN_GAP_MS) tidy[tidy.length - 1] = [length, tidy.at(-1)![1]];
    else tidy.push([length, tidy.at(-1)![1]]);
    return tidy;
}

/** Cents of the keys alone at a time: an S between each two, so the line has no corners. */
export function keysAt(keys: Key[], ms: number): number {
    if (ms <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) {
        const [[a, from], [b, to]] = [keys[i - 1], keys[i]];
        if (ms <= b) return from + (to - from) * ease((ms - a) / Math.max(1, b - a));
    }
    return keys.at(-1)![1];
}

function vibratoAt(vibrato: Shape["vibrato"], ms: number): number {
    if (!vibrato || ms < vibrato.from || ms > vibrato.to) return 0;
    const envelope = Math.min(1, (ms - vibrato.from) / FADE_IN_MS, (vibrato.to - ms) / FADE_OUT_MS);
    return Math.sin(((ms - vibrato.from) / 1000) * vibrato.hz * 2 * Math.PI) * vibrato.cents * Math.max(0, envelope);
}

/** Cents at a time, with the vibrato */
export function shapeAt(shape: Shape, ms: number): number {
    return keysAt(shape.keys, ms) + vibratoAt(shape.vibrato, ms);
}

/** A point every CURVE_MS, as kept in the project */
export function renderShape(shape: Shape, length: number): number[] {
    const count = clamp(Math.round(length / CURVE_MS), 2, MAX_CURVE);
    return Array.from({ length: count }, (_, i) => Math.round(clampCents(shapeAt(shape, i * CURVE_MS))));
}

/**
 * Speed and width of a vibrato over a line, from how often the readings cross it. Null when there is none
 * or it is too short to tell.
 */
export function estimateVibrato(curve: (number | null)[], line: (ms: number) => number, from: number, to: number): { hz: number; cents: number } | null {
    const residual: number[] = [];
    for (let i = Math.ceil(from / CURVE_MS); i * CURVE_MS <= to && i < curve.length; i++) {
        const value = curve[i];
        if (value !== null) residual.push(value - line(i * CURVE_MS));
    }
    const seconds = (residual.length * CURVE_MS) / 1000;
    if (residual.length < 8) return null;
    const mean = residual.reduce((sum, v) => sum + v, 0) / residual.length;
    const centred = residual.map((v) => v - mean);
    const cents = Math.sqrt(2 * centred.reduce((sum, v) => sum + v * v, 0) / centred.length);
    // Crossings beyond a small band, so that the noise does not count
    const band = Math.max(2, cents * 0.25);
    let side = 0;
    let crossings = 0;
    for (const value of centred) {
        const now = value > band ? 1 : value < -band ? -1 : 0;
        if (now && side && now !== side) crossings++;
        if (now) side = now;
    }
    const hz = crossings / 2 / seconds;
    if (cents < MIN_VIBRATO_CENTS || hz < VIBRATO_HZ[0] || hz > VIBRATO_HZ[1] || crossings < 3) return null;
    return { hz: Number(hz.toFixed(1)), cents: Math.round(cents) };
}

/** The shape that the measurement already says, as it was kept. */
export function shapeOf(note: MeasuredNote): Shape {
    const length = lengthOf(note);
    if (note.keys) {
        const drawn: Shape = { keys: tidyKeys(note.keys, length) };
        if (note.vibrato) drawn.vibrato = { from: note.vibrato.from, to: Math.min(length, note.vibrato.to ?? length), hz: note.vibrato.hz, cents: note.vibrato.cents };
        if (note.tremolo) drawn.tremolo = { ...note.tremolo };
        return drawn;
    }
    const keys: Key[] = [[0, note.start]];
    if (note.bend) keys.push([note.bend[0], note.start], [note.bend[1], note.peak]);
    if (note.release) keys.push([note.release[0], note.peak], [note.release[1], note.end]);
    keys.push([length, note.release || !note.bend ? note.end : note.peak]);
    const shape: Shape = { keys: tidyKeys(keys, length) };
    if (note.vibrato) {
        // Until the release, unless it comes after it
        const from = Math.min(note.vibrato.from, length - CURVE_MS);
        const to = note.release && note.release[0] > from ? note.release[0] : length;
        shape.vibrato = { from, to, hz: note.vibrato.hz, cents: note.vibrato.cents };
    }
    if (note.tremolo) shape.tremolo = { ...note.tremolo };
    return shape;
}

/** Where a move from one height to another happens, from 10% to 90% of the way, in points. */
function moveSpan(line: number[], from: number, to: number, start: number, end: number): [number, number] {
    const rise = end - start;
    const at = (part: number) => {
        for (let i = from; i <= to; i++) if ((line[i] - start) / rise >= part) return i;
        return to;
    };
    const [a, b] = [at(0.1), at(0.9)];
    return [Math.min(a, b - 1), Math.max(b, a + 1)];
}

/**
 * A clean shape made again from the readings: the bend, release and vibrato are looked for in the trusted
 * points. When there are too few, the measurement as it was kept.
 */
export function estimateShape(note: MeasuredNote): Shape {
    const length = lengthOf(note);
    const clean = cleanCurve(note.curve);
    const known = clean.flatMap((value, i) => value === null ? [] : [i]);
    if (known.length < 6) return shapeOf(note);
    // Fill what is left so that the trend can be followed, then average over a vibrato cycle
    const filled = clean.map((value, i) => value ?? clean[known.reduce((best, k) => Math.abs(k - i) < Math.abs(best - i) ? k : best, known[0])]!);
    const window = 5;
    const trend = filled.map((_, i) => {
        const part = filled.slice(Math.max(0, i - window), i + window + 1);
        return part.reduce((sum, v) => sum + v, 0) / part.length;
    });
    const first = known[0];
    const last = known.at(-1)!;
    const start = median(trend.slice(first, first + 3));
    const end = median(trend.slice(Math.max(first, last - 2), last + 1));
    let top = first;
    for (let i = first; i <= last; i++) if (Math.abs(trend[i] - start) > Math.abs(trend[top] - start)) top = i;
    const peak = trend[top];
    const ms = (i: number) => i * CURVE_MS;
    const keys: Key[] = [[0, start]];
    let releaseAt = length;
    if (Math.abs(peak - start) >= MIN_BEND) {
        const [a, b] = moveSpan(trend, first, top, start, peak);
        keys.push([ms(a), start], [ms(b), peak]);
        if (Math.abs(peak - end) >= MIN_BEND) {
            // The end of the plateau, from the far side
            let back = last;
            while (back > top && (trend[back] - end) / (peak - end) < 0.9) back--;
            const [c, d] = moveSpan(trend, back, last, peak, end);
            keys.push([ms(c), peak], [ms(d), end]);
            releaseAt = ms(c);
        }
        keys.push([length, Math.abs(peak - end) >= MIN_BEND ? end : peak]);
    } else {
        keys.push([length, end]);
    }
    const shape: Shape = { keys: tidyKeys(keys, length) };
    const bendTo = keys.length > 2 ? keys[2][0] : 0;
    const from = note.vibrato ? Math.max(note.vibrato.from, bendTo) : bendTo;
    const found = estimateVibrato(clean, (t) => keysAt(shape.keys, t), from, releaseAt);
    const vibrato = found ?? (note.vibrato ? { hz: note.vibrato.hz, cents: note.vibrato.cents } : null);
    if (vibrato && releaseAt - from >= FADE_IN_MS + FADE_OUT_MS) shape.vibrato = { from, to: releaseAt, ...vibrato };
    if (note.tremolo) shape.tremolo = { hz: Number(clamp(note.tremolo.hz, 0.1, 30).toFixed(1)), db: Number(clamp(note.tremolo.db, 0, 60).toFixed(1)) };
    return shape;
}

/** The note as the shape says, with its curve made again. It is no longer uncertain: someone looked at it. */
export function applyShape(note: MeasuredNote, shape: Shape): MeasuredNote {
    const length = lengthOf(note);
    const keys = tidyKeys(shape.keys, length);
    const tidy: Shape = { ...shape, keys };
    const start = keys[0][1];
    const end = keys.at(-1)![1];
    let top = 0;
    keys.forEach(([, cents], i) => {
        if (Math.abs(cents - start) > Math.abs(keys[top][1] - start)) top = i;
    });
    const peak = keys[top][1];
    const { estimated: _estimated, bend: _bend, release: _release, vibrato: _vibrato, tremolo: _tremolo, keys: _keys, ...rest } = note;
    const result: MeasuredNote = {
        ...rest,
        curve: renderShape(tidy, length),
        keys,
        start,
        peak,
        end,
        flags: [...note.flags.filter((flag) => flag !== "uncertain" && flag !== "edited"), "edited"],
    };
    if (top > 0 && Math.abs(peak - start) >= MIN_BEND / 2) result.bend = [keys[top - 1][0], keys[top][0]];
    // The last point at the top, and the next one
    let last = top;
    while (last + 1 < keys.length && keys[last + 1][1] === peak) last++;
    if (last + 1 < keys.length && Math.abs(peak - end) >= MIN_BEND / 2) result.release = [keys[last][0], keys[last + 1][0]];
    if (shape.vibrato && shape.vibrato.cents >= 1 && shape.vibrato.to > shape.vibrato.from) {
        result.vibrato = {
            from: clamp(Math.round(shape.vibrato.from), 0, 60000),
            to: clamp(Math.round(shape.vibrato.to), 0, 60000),
            hz: Number(clamp(shape.vibrato.hz, 0.1, 30).toFixed(1)),
            cents: Math.round(clamp(shape.vibrato.cents, 1, 600)),
        };
    }
    if (shape.tremolo) result.tremolo = { hz: Number(clamp(shape.tremolo.hz, 0.1, 30).toFixed(1)), db: Number(clamp(shape.tremolo.db, 0, 60).toFixed(1)) };
    return result;
}

/** A key moved, kept between its neighbours. The first and the last stay at their times. */
export function moveKey(shape: Shape, index: number, ms: number, cents: number, length: number): Shape {
    const keys = shape.keys.map((key): Key => [...key]);
    const isEnd = index === 0 || index === keys.length - 1;
    const low = index === 0 ? 0 : keys[index - 1][0] + MIN_GAP_MS;
    const high = index === keys.length - 1 ? length : keys[index + 1][0] - MIN_GAP_MS;
    keys[index] = [isEnd ? keys[index][0] : Math.round(clamp(ms, low, high)), Math.round(clampCents(cents))];
    return { ...shape, keys };
}

/** A new key on the line at a time */
export function addKey(shape: Shape, ms: number): { shape: Shape; index: number } {
    const at = Math.round(ms);
    const index = shape.keys.findIndex(([time]) => time > at);
    if (index <= 0 || at - shape.keys[index - 1][0] < MIN_GAP_MS || shape.keys[index][0] - at < MIN_GAP_MS) return { shape, index: -1 };
    const keys = [...shape.keys];
    keys.splice(index, 0, [at, Math.round(keysAt(shape.keys, at))]);
    return { shape: { ...shape, keys }, index };
}

export function removeKey(shape: Shape, index: number): Shape {
    if (index <= 0 || index >= shape.keys.length - 1) return shape;
    return { ...shape, keys: shape.keys.filter((_, i) => i !== index) };
}

/** Changes to a vibrato or a tremolo, inside what can be kept */
export function withVibrato(shape: Shape, change: Partial<NonNullable<Shape["vibrato"]>> | null, length: number): Shape {
    if (change === null) {
        const { vibrato: _, ...rest } = shape;
        return rest;
    }
    const base = shape.vibrato ?? { from: shape.keys.length > 2 ? shape.keys[2][0] : 0, to: length, hz: 5.5, cents: 20 };
    const next = { ...base, ...change };
    next.from = clamp(Math.round(next.from), 0, length - FADE_IN_MS);
    next.to = clamp(Math.round(next.to), next.from + FADE_IN_MS, length);
    next.hz = Number(clamp(next.hz, VIBRATO_HZ[0], VIBRATO_HZ[1]).toFixed(1));
    next.cents = Math.round(clamp(next.cents, 2, 200));
    return { ...shape, vibrato: next };
}

export function withTremolo(shape: Shape, change: Partial<NonNullable<Shape["tremolo"]>> | null): Shape {
    if (change === null) {
        const { tremolo: _, ...rest } = shape;
        return rest;
    }
    const next = { hz: 8, db: 6, ...shape.tremolo, ...change };
    return { ...shape, tremolo: { hz: Number(clamp(next.hz, 1, 30).toFixed(1)), db: Number(clamp(next.db, 0.5, 60).toFixed(1)) } };
}

/** Points where the readings were thrown away by cleanCurve: wrong octaves and spikes */
export function rejectedPoints(curve: (number | null)[]): number[] {
    const clean = cleanCurve(curve);
    return curve.flatMap((value, i) => value !== null && (clean[i] === null || Math.abs(clean[i]! - value) > 300) ? [i] : []);
}

/** Whether someone should look at a measured note: edited by hand, heard clearly, or not */
export function reviewState(note: MeasuredNote): "sure" | "check" | "edited" {
    if (note.flags.includes("edited")) return "edited";
    return note.flags.includes("uncertain") || note.confidence < 0.7 || differences(note).length > 0 ? "check" : "sure";
}
