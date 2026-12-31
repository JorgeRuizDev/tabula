/**
 * Strumming guide (R69, R70): the strokes of a bar for a track. Plain data: no DOM, no player.
 *
 * The bar is cut in equal steps. The hand goes down and up once per step, also
 * where it does not touch the strings, and starts each bar down.
 */
import { TICKS_PER_WHOLE } from "../cues/cues.ts";

export const strokes = ["down", "up", "none", "muted"] as const;
export type Stroke = (typeof strokes)[number];
export const MAX_STEPS = 192;
export const MAX_PATTERNS = 256;
/** Steps per whole note that a pattern can have. Those with 3 are triplets. */
export const DIVISIONS = [2, 4, 6, 8, 12, 16, 24, 32, 48, 64];

export interface Meter {
    numerator: number;
    denominator: number;
}

export interface StrumPattern extends Meter {
    id: string;
    name: string;
    /** Steps per whole note */
    division: number;
    strokes: Stroke[];
    accents?: number[];
}

export interface StrumAssignment {
    track: number;
    /** Written bar, zero-based */
    bar: number;
    /** Id of the pattern */
    pattern: string;
    /** Pending when the score changed and it lost its place */
    status: "ok" | "pending";
}

export interface StrumBook {
    patterns: StrumPattern[];
    assignments: StrumAssignment[];
}

export function stepCount({ numerator, denominator, division }: Meter & { division: number }): number {
    return (numerator * division) / denominator;
}

/** Divisions that fill the bar with whole steps. */
export function divisionsFor(meter: Meter): number[] {
    return DIVISIONS.filter((division) => division >= meter.denominator && Number.isInteger(stepCount({ ...meter, division })) && stepCount({ ...meter, division }) <= MAX_STEPS);
}

/** A stroke written in the score. */
export interface Attack {
    /** From the start of the bar */
    tick: number;
    written?: "down" | "up" | "muted";
    accent?: boolean;
}

export interface GuideStep {
    tick: number;
    stroke: Stroke;
    accent?: boolean;
    /** Where it comes from */
    from: "pattern" | "score" | "guess";
    count: string;
    isBeat: boolean;
}

export interface GuideBar {
    steps: GuideStep[];
    division: number;
    pattern?: StrumPattern;
    /** Attacks that do not fall on a step */
    offGrid: number;
}

/** The smallest division, from the meter's own, that has a step at each attack. The finest one when none does. */
export function divisionOf(attacks: Attack[], meter: Meter): number {
    const options = divisionsFor(meter);
    return options.find((division) => attacks.every(({ tick }) => Number.isInteger((tick * division) / TICKS_PER_WHOLE))) ??
        options.findLast((division) => division <= meter.denominator * 4) ?? meter.denominator;
}

/** "1 & 2 &", "1 e & a", or "1 & a" with triplets. */
export function countOf(step: number, division: number, { denominator }: Meter): string {
    const perBeat = division / denominator;
    const inside = step % perBeat;
    if (inside === 0) {
        return String(step / perBeat + 1);
    }
    const names: Record<number, string[]> = { 2: ["&"], 3: ["&", "a"], 4: ["e", "&", "a"], 6: ["", "&", "", "a", ""] };
    return names[perBeat]?.[inside - 1] ?? "";
}

function grid(meter: Meter, division: number): Pick<GuideStep, "tick" | "count" | "isBeat">[] {
    return Array.from({ length: Math.round(stepCount({ ...meter, division })) }, (_, i) => ({
        tick: (i * TICKS_PER_WHOLE) / division,
        count: countOf(i, division, meter),
        isBeat: i % (division / meter.denominator) === 0,
    }));
}

/** What the guide shows without a pattern: written directions first, the rest alternating from down. */
export function guess(attacks: Attack[], meter: Meter, division = divisionOf(attacks, meter)): GuideBar {
    const byStep = new Map<number, Attack>();
    let offGrid = 0;
    for (const attack of attacks) {
        const step = (attack.tick * division) / TICKS_PER_WHOLE;
        if (!Number.isInteger(step)) {
            offGrid++;
        } else if (!byStep.get(step)?.written) {
            byStep.set(step, attack);
        }
    }
    const steps = grid(meter, division).map((step, i) => {
        const attack = byStep.get(i);
        // A written stroke does not change the phase of the others
        const stroke: Stroke = !attack ? "none" : attack.written ?? (i % 2 ? "up" : "down");
        return { ...step, stroke, accent: attack?.accent, from: attack?.written ? "score" as const : "guess" as const };
    });
    return { steps, division, offGrid };
}

export function fits(pattern: Meter, meter: Meter): boolean {
    return pattern.numerator === meter.numerator;
}

export function patternFor(book: StrumBook, track: number, bar: number, meter?: Meter): StrumPattern | undefined {
    const assigned = book.assignments.find((assignment) => assignment.track === track && assignment.bar === bar && assignment.status === "ok");
    const pattern = assigned && book.patterns.find(({ id }) => id === assigned.pattern);
    return pattern && (!meter || fits(pattern, meter)) ? pattern : undefined;
}

export function guideFor(book: StrumBook, track: number, bar: number, meter: Meter, attacks: Attack[], division?: number): GuideBar {
    const pattern = patternFor(book, track, bar);
    if (!pattern) {
        return guess(attacks, meter, division);
    }
    // Keep the subdivision of each pulse, even when the time signature changes.
    const perPulse = pattern.strokes.length / pattern.numerator;
    const subdivision = perPulse * meter.denominator;
    const accents = new Set(pattern.accents);
    const steps = grid(meter, subdivision).map((step, i) => {
        const index = i % pattern.strokes.length;
        return { ...step, stroke: pattern.strokes[index], accent: accents.has(index), from: "pattern" as const };
    });
    return { steps, division: subdivision, pattern, offGrid: 0 };
}

/** Empty, or alternating from down. */
export function newPattern(name: string, { numerator, denominator }: Meter, division: number, isAlternating: boolean): StrumPattern {
    const steps = stepCount({ numerator, denominator, division });
    return {
        id: crypto.randomUUID(),
        name,
        numerator,
        denominator,
        division,
        strokes: Array.from({ length: steps }, (_, i) => isAlternating ? (i % 2 ? "up" : "down") : "none"),
    };
}

/** One pattern per track and bar. Without a pattern the bar goes back to the automatic guide. */
export function assign(book: StrumBook, track: number, bars: number[], pattern?: string): StrumBook {
    const rest = book.assignments.filter((assignment) => assignment.status === "pending" || assignment.track !== track || !bars.includes(assignment.bar));
    return { ...book, assignments: pattern ? [...rest, ...bars.map((bar) => ({ track, bar, pattern, status: "ok" as const }))] : rest };
}

export function removePattern(book: StrumBook, id: string): StrumBook {
    return { patterns: book.patterns.filter((pattern) => pattern.id !== id), assignments: book.assignments.filter(({ pattern }) => pattern !== id) };
}

/**
 * "5, 7-9" as zero-based bars.
 * @throws If something in it is not a bar of the score
 */
export function parseBars(text: string, barCount: number): number[] {
    const bars = new Set<number>();
    for (const part of text.split(",")) {
        const match = /^\s*(\d+)\s*(?:[-–]\s*(\d+)\s*)?$/.exec(part);
        const from = Number(match?.[1]);
        const to = Number(match?.[2] ?? from);
        if (!match || from < 1 || to < from || to > barCount) {
            throw new Error(`Write bars from 1 to ${barCount}, such as 5, 7-9`);
        }
        for (let bar = from; bar <= to; bar++) {
            bars.add(bar - 1);
        }
    }
    return [...bars].sort((a, b) => a - b);
}

export const divisionNames: Record<number, string> = {
    2: "Halves",
    4: "Quarters",
    6: "Quarter triplets",
    8: "Eighths",
    12: "Eighth triplets",
    16: "Sixteenths",
    24: "Sixteenth triplets",
    32: "32nds",
    48: "32nd triplets",
    64: "64ths",
};

/** The same strokes on other steps. Those that have no step there are lost. */
export function withDivision(pattern: StrumPattern, division: number): StrumPattern {
    const steps = Array.from({ length: stepCount({ ...pattern, division }) }, (_, i) => pattern.strokes[(i * pattern.division) / division] ?? "none");
    const accents = pattern.accents?.map((i) => i * division / pattern.division).filter(Number.isInteger);
    return { ...pattern, division, strokes: steps, accents };
}

const symbols: Record<Stroke, string> = { up: "U", down: "D", muted: "x", none: "-" };

export function patternText(pattern: StrumPattern): string {
    return pattern.strokes.map((stroke, i) => (pattern.accents?.includes(i) ? ">" : "") + symbols[stroke]).join("");
}

export function parsePattern(text: string, pattern: StrumPattern): StrumPattern {
    const sequence = text.replace(/\s/g, "").toUpperCase();
    if (!/^(?:>?[UDX]|-)+$/.test(sequence)) throw new Error("Use U, D, x, - and > before an accented stroke.");
    const steps: Stroke[] = [];
    const accents: number[] = [];
    for (const token of sequence.match(/>?[UDX-]/g)!) {
        if (token.startsWith(">")) accents.push(steps.length);
        const symbol = token.at(-1);
        steps.push(symbol === "U" ? "up" : symbol === "D" ? "down" : symbol === "X" ? "muted" : "none");
    }
    const division = steps.length * pattern.denominator / pattern.numerator;
    if (steps.length > MAX_STEPS || division > MAX_STEPS || !Number.isInteger(division)) {
        throw new Error("Choose a sequence that fills the bar or change the number of pulses.");
    }
    return { ...pattern, strokes: steps, accents, division };
}
