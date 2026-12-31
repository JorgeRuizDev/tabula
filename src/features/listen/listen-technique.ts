/**
 * Bends and vibratos while listening (R48): once the note has rung, what was heard of it goes through the analyzer
 * of the recordings, which says whether the bend reached its height and the vibrato was there.
 */
import { hop, type Note, type Report } from "../pitch/pitch.ts";
import type { WrittenNote } from "../sync/score-notes.ts";

export interface Technique {
    /** Fretted, before the bend */
    midi: number;
    /** Written bend in cents: first, farthest and last point */
    bend?: [start: number, peak: number, end: number];
    /** The written bend, in ticks from the start of the note and cents */
    line?: [tick: number, cents: number][];
    vibrato?: boolean;
    /** Including the notes tied to it */
    ticks: number;
}

/** What was heard of the note, for its picture: cents over the fret every `CURVE_STEP_MS` from the attack */
export interface Heard {
    curve: (number | null)[];
    /** How long it sounded, and how long it is written */
    lengthMs: number;
    writtenMs: number;
    /** The written pitch, in ms from the attack and cents */
    written: [ms: number, cents: number][];
}

export type TechniqueVerdict =
    | { state: "pending" }
    | {
        state: "hit" | "off";
        lines: string[];
        /** Of its bend or vibrato, "none" without them */
        shape: "none" | "good" | "off";
        /** It stopped before its time */
        isShort: boolean;
        heard?: Heard;
    }
    /** The note was not heard clearly enough to tell */
    | { state: "unjudged" };

/** Before and after the note, so that its attack and its end are in the piece */
export const AROUND_MS = 150;
/** Longer notes are judged on their start: what matters of a bend happens there */
export const MOST_MS = 4000;
export const CURVE_STEP_MS = 20;
/** Up to this far from the written height, a bend arrived */
const HEIGHT_CENTS = 35;
/** A bend or a release is on time up to this far, or this part of the note */
const BEND_MS = 90;
const BEND_SHARE = 0.2;
/** A note shorter than written by this much, or this part of it, was cut */
const SHORT_MS = 120;
const SHORT_SHARE = 0.4;
/** Past this a string fades by itself: the note counts as held */
const HELD_MS = 1000;
/** The analyzer calls a note that stops before its time unreliable, but with this much it still knows when it stopped */
const LENGTH_CONFIDENCE = 0.6;

/** What is listened for in a single note once it has rung: how long it lasts, and its bend and vibrato. */
export function techniqueOf(written: Pick<WrittenNote, "line" | "bend" | "vibrato" | "ticks">, midi: number): Technique {
    const cents = written.line.map(([, value]) => value);
    const peak = cents.reduce((most, value) => Math.abs(value) > Math.abs(most) ? value : most, 0);
    return {
        ...written.bend ? { bend: [cents[0], peak, cents.at(-1)!] as [number, number, number], line: written.line.map(([tick, value]) => [tick, value] as [number, number]) } : {},
        ...written.vibrato ? { vibrato: true } : {},
        ticks: written.ticks,
        midi,
    };
}

/** The note as the analyzer wants it, in a piece that starts `AROUND_MS` before the attack. */
export function noteFor(technique: Technique, lengthMs: number): Note {
    const start = AROUND_MS / 1000;
    return { start, end: start + Math.min(lengthMs, MOST_MS) / 1000, midi: technique.midi, bend: technique.bend, vibrato: technique.vibrato };
}

function tones(cents: number): string {
    const value = Number((Math.abs(cents) / 200).toFixed(2));
    return value === 0.5 ? "½ tone" : value === 0.25 ? "¼ tone" : `${value} tone${value === 1 ? "" : "s"}`;
}

/**
 * The pitch it was struck at, in cents over the fret, when it is bent: the analyzer tells it apart from the bend.
 * Null when it does not.
 */
export function attackCents(technique: Technique, report: Report | undefined): number | null {
    if (!technique.bend || !report || report.flags.includes("unreliable") || !Number.isFinite(report.startCents)) return null;
    return report.startCents - technique.bend[0];
}

/** When the written bend gets up, and when it starts to come down, in ms from the attack. Null where it does not. */
export function bendTimes(written: [ms: number, cents: number][]): { up: number | null; down: number | null } {
    if (written.length < 2) return { up: null, down: null };
    const peak = written.reduce((most, [, cents]) => Math.abs(cents) > Math.abs(most) ? cents : most, 0);
    const first = written.findIndex(([, cents]) => cents === peak);
    const last = written.findLastIndex(([, cents]) => cents === peak);
    return {
        up: first > 0 && written[0][1] !== peak ? written[first][0] : null,
        down: last < written.length - 1 && written.at(-1)![1] !== peak ? written[last][0] : null,
    };
}

const seconds = (ms: number) => ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms)} ms`;

/** The curve of the report, a point every `CURVE_STEP_MS` from the attack */
function curveOf(report: Report): (number | null)[] {
    const every = Math.max(1, Math.round(CURVE_STEP_MS / (hop * 1000)));
    const curve: (number | null)[] = [];
    for (let i = 0; i < report.curve.length; i += every) {
        const block = Array.from(report.curve.subarray(i, i + every)).filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
        curve.push(block.length ? Math.round(block[block.length >> 1]) : null);
    }
    return curve;
}

/**
 * What came of a note once it has rung: if it lasted, and if its bend got to its height in its time and its
 * vibrato was there.
 * @param lengthMs Written, at the speed it was played
 * @param written Its pitch as written, in ms from the attack and cents
 */
export function judgeTechnique(technique: Technique, report: Report | undefined, lengthMs: number, written: [ms: number, cents: number][] = [[0, 0]]): TechniqueVerdict {
    if (!report || report.flags.includes("noAttack") || !Number.isFinite(report.start)) return { state: "unjudged" };
    const has = (flag: Report["flags"][number]) => report.flags.includes(flag);
    // Only its length, when the rest of it cannot be trusted
    const isWhole = !has("unreliable");
    if (!isWhole && report.confidence < LENGTH_CONFIDENCE) return { state: "unjudged" };
    const lines: string[] = [];
    const at = (time: number) => (time - report.start) * 1000;
    const heardMs = Number.isFinite(report.end) ? at(report.end) : NaN;
    const room = Math.max(BEND_MS, lengthMs * BEND_SHARE);
    if (technique.bend && isWhole) {
        const [start, peak] = technique.bend;
        const wanted = peak - start;
        const heard = report.peakCents - report.startCents;
        if (has("bendMissing")) {
            lines.push("bend not heard");
        } else {
            if (Number.isFinite(heard) && Math.abs(heard - wanted) > HEIGHT_CENTS) {
                lines.push(Math.abs(heard) < Math.abs(wanted) ? `bend short: ${tones(heard)} of ${tones(wanted)}` : `bend over: ${tones(heard)}, not ${tones(wanted)}`);
            } else if (has("bendHeight")) {
                lines.push(`bend to another height than ${tones(wanted)}`);
            }
            // As long as it is written: up in its time, and down in its time or held
            const { up, down } = bendTimes(written);
            const upHeard = Number.isFinite(report.bendTo) ? at(report.bendTo) : null;
            // Written up at the very end it only says to get there by then
            const isByTheEnd = up !== null && up >= lengthMs * 0.9;
            if (up !== null && upHeard !== null && (upHeard - up > room || (!isByTheEnd && up - upHeard > room))) {
                lines.push(`bend ${upHeard > up ? "late" : "early"}: up at ${seconds(upHeard)}, not ${seconds(up)}`);
            }
            const downHeard = Number.isFinite(report.releaseFrom) ? at(report.releaseFrom) : null;
            if (down !== null) {
                if (downHeard === null) lines.push("not released");
                else if (Math.abs(downHeard - down) > room) lines.push(`released ${downHeard > down ? "late" : "early"}: at ${seconds(downHeard)}, not ${seconds(down)}`);
            } else if (downHeard !== null && downHeard < Math.min(lengthMs, HELD_MS) - room) {
                lines.push(`bend held ${seconds(downHeard)} of ${seconds(Math.min(lengthMs, HELD_MS))}`);
            } else if (has("bendShape") && !lines.length) {
                lines.push(technique.bend[2] === technique.bend[1] ? "bend not held" : "bend released elsewhere");
            }
        }
    }
    if (technique.vibrato && isWhole && has("vibratoMissing")) {
        lines.push("no vibrato");
    }
    const shape = (!technique.bend && !technique.vibrato) || !isWhole ? "none" : lines.length ? "off" : "good";
    // Cut before its time. Longer is how a string sounds.
    const needed = Math.min(lengthMs - Math.max(SHORT_MS, lengthMs * SHORT_SHARE), HELD_MS);
    const isShort = !report.endUncertain && Number.isFinite(heardMs) && heardMs < needed;
    if (isShort) {
        lines.push(`short: ${seconds(heardMs)} of ${seconds(lengthMs)}`);
    }
    const heard: Heard = { curve: curveOf(report), lengthMs: Number.isFinite(heardMs) ? Math.round(heardMs) : 0, writtenMs: Math.round(lengthMs), written };
    if (lines.length) return { state: "off", lines, shape, isShort, heard };
    if (!isWhole) return { state: "unjudged" };
    return {
        state: "hit",
        shape,
        isShort,
        lines: [technique.bend ? `bend ${tones(technique.bend[1] - technique.bend[0])} ✓` : "", technique.vibrato ? "vibrato ✓" : ""].filter(Boolean),
        heard,
    };
}
