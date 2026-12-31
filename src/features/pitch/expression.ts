/**
 * Bends, vibrato and tremolo as they were played in a recording: what to listen to, what is kept in the GPC
 * project, and how to say it.
 */
import { hop, type Note, type Report } from "./pitch.ts";
import type { BarMap, BarRange } from "../player/bar-map.ts";
import { hasTechnique, type LinePoint, type WrittenNote } from "../sync/score-notes.ts";

/** Milliseconds between two points of a kept curve. Enough for a fast vibrato. */
export const CURVE_MS = 20;
/** Of a long note, 30 s */
export const MAX_CURVE = 1500;
export const MAX_MEASURED = 5000;
/** All the curves of a project together, so that it fits in the manifest */
export const MAX_POINTS = 60_000;
/** Extra audio around the notes, in seconds. A note that is played late or early is looked for in it. */
const MARGIN_S = 1;
/** Shorter pauses are cheaper to hear than to skip */
const JOIN_S = 3;
/** A vibrato softer than this is the hand */
const MIN_VIBRATO_CENTS = 8;
/** What the tab does not write has to be clearer */
const UNWRITTEN_CONFIDENCE = 0.9;
/** Nobody bends this fast, in cents per millisecond: it is another note */
const MAX_SPEED = 5;
/** Shorter notes cannot tell whether there is a vibrato, in seconds: it needs a cycle and a half */
const VIBRATO_S = 0.35;
/** Bars in one part to choose */
const PART_BARS = 4;

/** A stretch in milliseconds from the start of the note */
export type Span = [from: number, to: number];

/** Pitches in cents over the fret. */
export interface MeasuredNote {
    pass?: number;
    durationMs?: number;
    startUncertain?: boolean;
    endUncertain?: boolean;
    estimated?: Span[];
    /** Written bar, zero-based, and ticks from its start */
    bar: number;
    tick: number;
    string: number;
    /** It tells whether the note is still the measured one */
    midi: number;
    /** Ticks between the written start and the played one */
    late: number;
    /** Ticks for each millisecond when it was measured */
    pace: number;
    /** A point every CURVE_MS from the start, null where there is no clear pitch */
    curve: (number | null)[];
    start: number;
    peak: number;
    end: number;
    bend?: Span;
    release?: Span;
    /** `to` only when it was drawn by hand */
    vibrato?: { from: number; to?: number; hz: number; cents: number };
    /** Milliseconds and cents of a shape drawn by hand. The curve is made from them. */
    keys?: [ms: number, cents: number][];
    tremolo?: { hz: number; db: number };
    /** 0 to 1 */
    confidence: number;
    /** What the tab says otherwise */
    flags: string[];
}

export interface TrackExpression {
    track: number;
    /** The recording: `youtube-…` or `audio-…`, as in the list of sources */
    source: string;
    notes: MeasuredNote[];
}

/** A note to look for, with its place in the recording in seconds */
export interface Target {
    pass?: number;
    position?: number;
    bar: number;
    written: WrittenNote;
    start: number;
    end: number;
    pace: number;
}

export interface Range {
    from: number;
    to: number;
}

/**
 * The notes to hear, once each: only the bars with bends, vibrato or tremolo.
 * @param timeAt Milliseconds in the recording of a tick
 * @param duration Of the recording, in seconds
 */
export function targetsOf(
    map: BarMap,
    notesOf: (bar: number) => WrittenNote[],
    timeAt: (tick: number) => number,
    duration: number,
    bars?: BarRange,
    complete = false,
): { targets: Target[]; ranges: Range[]; bars: BarTargets[] } {
    const seen = new Set<number>();
    const targets: Target[] = [];
    const ranges: Range[] = [];
    const each: BarTargets[] = [];
    for (const [position, played] of map.bars.entries()) {
        if ((!complete && seen.has(played.index)) || (bars && (played.index < bars.from || played.index > bars.to))) continue;
        const all = notesOf(played.index).map((written) => {
            const start = played.start + written.tick;
            const [from, to] = [timeAt(start) / 1000, timeAt(start + written.ticks) / 1000];
            return {
                bar: played.index,
                ...(complete ? { pass: map.placeOf(played.start)!.pass, position } : {}),
                written,
                start: from,
                end: to,
                pace: written.ticks / Math.max(1, (to - from) * 1000),
            };
        }).filter(({ start, end }) => start >= 0 && end > start && end <= duration);
        const special = complete ? all : all.filter(({ written }) => hasTechnique(written));
        if (!special.length) continue;
        seen.add(played.index);
        const range = { from: Math.max(0, Math.min(...special.map(({ start }) => start)) - MARGIN_S), to: Math.min(duration, Math.max(...special.map(({ end }) => end)) + MARGIN_S) };
        const inside = all.filter(({ start, end }) => start >= range.from && end <= range.to);
        targets.push(...inside);
        ranges.push(range);
        each.push({ bar: played.index, position, range, targets: inside });
    }
    return { targets: targets.sort((a, b) => a.start - b.start), ranges: joinRanges(ranges), bars: each.sort((a, b) => a.range.from - b.range.from) };
}

/** The notes of one written bar to measure, and what has to be heard for them */
export interface BarTargets {
    bar: number;
    position?: number;
    range: Range;
    targets: Target[];
}

/** Short pauses are heard too: it is quicker than to play the video again. */
export function joinRanges(ranges: Range[]): Range[] {
    const joined: Range[] = [];
    for (const range of [...ranges].sort((a, b) => a.from - b.from)) {
        const last = joined.at(-1);
        if (last && range.from - last.to < JOIN_S) last.to = Math.max(last.to, range.to);
        else joined.push({ ...range });
    }
    return joined;
}

/** Some bars together that the musician can choose to measure or not */
export interface Part {
    /** Written bars, zero-based, in the order they are played */
    bars: number[];
    positions: number[];
    from: number;
    to: number;
    bends: number;
    vibratos: number;
    tremolos: number;
    /** Measured before in this recording, out of the notes with techniques */
    measured: number;
    /** What is ticked at first */
    isSuggested: boolean;
    /** Why it is not, when it is not */
    reason?: string;
}

/**
 * The bars to measure in parts of a few bars that go one after another, with what is ticked at first: all
 * that has not been measured yet, except where only short vibratos are written, which cannot be heard.
 * @param measured Of this track and this recording
 */
export function partsOf(bars: BarTargets[], measured: MeasuredNote[] = []): Part[] {
    const parts: Part[] = [];
    let open: BarTargets[] = [];
    const close = () => {
        if (!open.length) return;
        const special = open.flatMap(({ bar, targets }) => targets.filter(({ written }) => hasTechnique(written)).map((target) => ({ bar, target })));
        const count = (has: (target: Target) => boolean) => special.filter(({ target }) => has(target)).length;
        const all = open.flatMap(({ targets }) => targets);
        const reliable = (target: Target) => {
            const note = measuredOf(measured, target.bar, target.written, target.pass);
            return note && !note.flags.includes("uncertain");
        };
        const done = special.filter(({ target }) => reliable(target)).length;
        const countMeasured = all.filter(reliable).length;
        const hearable = special.filter(({ target }) => target.written.bend || target.written.tremolo || target.end - target.start >= VIBRATO_S);
        const reason = !special.length
            ? (countMeasured === all.length ? "Measured before" : "Plain notes")
            : done === special.length
            ? "Measured before"
            : !hearable.length
            ? "Only short vibratos, too short to hear"
            : undefined;
        parts.push({
            bars: open.map(({ bar }) => bar),
            positions: open.map(({ position, bar }) => position ?? bar),
            from: Math.min(...open.map(({ range }) => range.from)),
            to: Math.max(...open.map(({ range }) => range.to)),
            bends: count(({ written }) => written.bend),
            vibratos: count(({ written }) => written.vibrato),
            tremolos: count(({ written }) => written.tremolo),
            measured: special.length ? done : countMeasured,
            isSuggested: !reason,
            reason,
        });
        open = [];
    };
    for (const item of bars) {
        const last = open.at(-1);
        if (
            last &&
            (last.targets.some((t) => hasTechnique(t.written)) !== item.targets.some((t) => hasTechnique(t.written)) || open.length >= PART_BARS || item.range.from - last.range.to >= JOIN_S ||
                item.bar !== last.bar + 1)
        ) close();
        open.push(item);
    }
    close();
    return parts;
}

/** The flags that say how it differs from the tab, and not how well it was heard */
export function differences(note: Pick<MeasuredNote, "flags">): string[] {
    return note.flags.filter((flag) => flag in FLAGS);
}

export function secondsOf(ranges: Range[]): number {
    return ranges.reduce((sum, { from, to }) => sum + to - from, 0);
}

/** The heard ranges go one after another. Null for a time that was not heard. */
export function timeInPieces(pieces: { time: number; pcm: ArrayLike<number> }[], sampleRate: number, time: number): number | null {
    let before = 0;
    for (const { time: from, pcm } of pieces) {
        const seconds = pcm.length / sampleRate;
        if (time >= from && time <= from + seconds) return before + time - from;
        before += seconds;
    }
    return null;
}

/**
 * Where a note is in the heard ranges one after another, with the ends of its own range: a note can only be
 * looked for inside the one it is in. Null when it was not heard whole.
 */
export function placeInPieces(pieces: { time: number; pcm: ArrayLike<number> }[], sampleRate: number, start: number, end: number): { start: number; end: number; from: number; to: number } | null {
    let before = 0;
    for (const { time, pcm } of pieces) {
        const seconds = pcm.length / sampleRate;
        if (start >= time && end <= time + seconds) return { start: before + start - time, end: before + end - time, from: before, to: before + seconds };
        before += seconds;
    }
    return null;
}

export function noteOf({ written }: Target, start: number, end: number): Note {
    const cents = written.line.map(([, value]) => value);
    const peak = cents.reduce((most, value) => Math.abs(value) > Math.abs(most) ? value : most, 0);
    return { start, end, midi: written.midi, string: written.string, bend: written.bend ? [cents[0], peak, cents.at(-1)!] : undefined, vibrato: written.vibrato, tremolo: written.tremolo };
}

const isKnown = (...values: number[]) => values.every(Number.isFinite);

/** The best hearing of a note, from the mix or from one side. */
export function bestReport(reports: Report[]): Report {
    // The mix goes first: a side has to be clearly better
    return reports.reduce((best, other) => {
        const isBetter = best.flags.includes("unreliable") ? !other.flags.includes("unreliable") : !other.flags.includes("unreliable") && other.confidence > best.confidence + 0.05;
        return isBetter ? other : best;
    });
}

/** What is kept of a note. Null when it cannot be trusted, or it is just a steady note as written. */
export function keep(target: Target, start: number, report: Report, complete = false): MeasuredNote | null {
    if (report.flags.includes("unreliable") || !isKnown(report.start, report.startCents, report.peakCents, report.endCents)) return null;
    const { written } = target;
    const has = (flag: Report["flags"][number]) => report.flags.includes(flag);
    if (!complete && !hasTechnique(written)) {
        // Without a whammy bar, a string only bends up
        const isBent = has("bendUnwritten") && report.peakCents > report.startCents - 20 && report.endCents > -50;
        if (report.confidence < UNWRITTEN_CONFIDENCE || (has("bendUnwritten") ? !isBent : !has("vibratoUnwritten"))) return null;
    }
    const span = (from: number, to: number, cents: number): Span | undefined =>
        isKnown(from, to) && to - from > Math.abs(cents) * 0.8 / MAX_SPEED / 1000 ? [Math.round((from - report.start) * 1000), Math.round((to - report.start) * 1000)] : undefined;
    const every = Math.round(CURVE_MS / (hop * 1000));
    const curve: (number | null)[] = [];
    // The median of each block, and not one point of it: a single wrong reading does not show
    for (let i = 0; i < report.curve.length && curve.length < MAX_CURVE; i += every) {
        const block = Array.from(report.curve.subarray(i, i + every)).filter((v) => !Number.isNaN(v)).sort((a, b) => a - b);
        curve.push(block.length * 2 > every || (block.length && every === 1) ? Math.round(block[block.length >> 1]) : null);
    }
    const moves = Math.max(Math.abs(report.peakCents - report.startCents), Math.abs(report.peakCents - report.endCents)) >= 40;
    const note: MeasuredNote = {
        bar: target.bar,
        tick: written.tick,
        string: written.string,
        midi: written.midi,
        late: Math.round((report.start - start) * 1000 * target.pace),
        pace: Number(target.pace.toFixed(4)),
        curve,
        start: Math.round(report.startCents),
        peak: Math.round(report.peakCents),
        end: Math.round(report.endCents),
        confidence: Number(Math.min(1, report.confidence).toFixed(2)),
        // A short note has no time for a vibrato to show
        flags: report.flags.filter((flag) => flag !== "noAttack" && !(flag === "vibratoMissing" && report.end - report.start < VIBRATO_S)),
    };
    if (complete) {
        note.pass = target.pass ?? 0;
        note.durationMs = Math.max(1, Math.round((report.end - report.start) * 1000));
        if (report.startUncertain) note.startUncertain = true;
        if (report.endUncertain) note.endUncertain = true;
        if (report.confidence < 0.7) {
            note.flags = ["uncertain"];
            if (report.sharedPitch) note.flags.push("unison");
            return note;
        }
        // The contour is audible, but a discrepancy cannot be attributed to either string.
        if (report.sharedPitch) note.flags = ["unison"];
        if (!moves && !hasTechnique(written) && !has("vibratoUnwritten") && curve.every((c) => c !== null && Math.abs(c - note.start) < 15)) note.curve = [];
    }
    if (moves) {
        note.bend = span(report.bendFrom, report.bendTo, report.peakCents - report.startCents);
        note.release = span(report.releaseFrom, report.releaseTo, report.peakCents - report.endCents);
    }
    if (isKnown(report.vibratoHz, report.vibratoCents) && report.vibratoCents >= MIN_VIBRATO_CENTS) {
        note.vibrato = {
            from: isKnown(report.vibratoStart) ? Math.max(0, Math.round((report.vibratoStart - report.start) * 1000)) : 0,
            hz: Number(report.vibratoHz.toFixed(1)),
            cents: Math.round(report.vibratoCents),
        };
    }
    // In a mix, the level of the others also goes up and down: it only counts where the tab writes it
    if (written.tremolo && isKnown(report.tremoloHz, report.tremoloDb)) {
        note.tremolo = { hz: Number(report.tremoloHz.toFixed(1)), db: Number(report.tremoloDb.toFixed(1)) };
    }
    return note;
}

/** Final attacks are known only after all blocks have returned. Work backwards
 * in score order, using the recording clock (seconds) even across tempo changes. */
export function reconcileStrings(rows: { time: number; measured?: MeasuredNote | null }[]): void {
    const next = new Map<number, number>();
    for (let i = rows.length - 1; i >= 0; i--) {
        const { time, measured: n } = rows[i];
        if (!n?.durationMs || n.flags.includes("uncertain")) continue;
        const start = time * 1000 + n.late / n.pace;
        const stop = next.get(n.string);
        const length = stop === undefined ? n.durationMs : Math.floor(stop - start);
        if (length < n.durationMs) {
            // Two attacks too close to resolve, or a gesture attributed to the
            // next pluck. Keep the tentative curve without claiming a difference.
            if (length < 60 || (n.bend?.[1] ?? 0) > length || (n.release?.[1] ?? 0) > length || (n.vibrato?.from ?? 0) >= length) {
                n.confidence = Math.min(n.confidence, 0.55);
                n.flags = ["uncertain"];
                continue;
            }
            n.durationMs = length;
            n.endUncertain = true;
            n.curve = n.curve.slice(0, Math.ceil(length / CURVE_MS));
            n.end = n.curve.findLast((c) => c !== null) ?? n.start;
        }
        next.set(n.string, start);
    }
}

/** Bridge only short holes with compatible endpoints. Leave the raw samples null for statistics. */
export function estimateGaps(note: MeasuredNote): void {
    const spans: Span[] = [];
    const { curve } = note;
    for (let i = 1; i < curve.length; i++) {
        if (curve[i] !== null || curve[i - 1] === null) continue;
        let j = i;
        while (j < curve.length && curve[j] === null) j++;
        if (j < curve.length && j - i <= 3 && Math.abs(curve[j]! - curve[i - 1]!) < 55) spans.push([i - 1, j]);
        i = j;
    }
    if (spans.length) note.estimated = spans;
}

/** Puts new measurements in the place of the old ones of the same bars. */
export function mergeExpression(all: TrackExpression[], added: TrackExpression, bars: number[], passes?: Set<string>): TrackExpression[] {
    const replaced = new Set(bars);
    const before = all.find(({ track }) => track === added.track);
    const notes = [...(before?.source === added.source ? before.notes : []).filter(({ bar, pass }) => !replaced.has(bar) || (passes && !passes.has(`${bar}:${pass ?? 0}`))), ...added.notes].sort((
        a,
        b,
    ) => a.bar - b.bar || a.tick - b.tick || a.string - b.string);
    const others = all.filter((item) => item !== before);
    return notes.length ? [...others, { ...added, notes }].sort((a, b) => a.track - b.track) : others;
}

export function countPoints(all: { notes: { curve: unknown[] }[] }[]): number {
    return all.reduce((sum, { notes }) => sum + notes.reduce((part, { curve }) => part + curve.length, 0), 0);
}

/** Zero-based bars as people count them, in runs: "bars 6–9 and 18" */
export function barRuns(bars: number[]): string {
    const sorted = [...new Set(bars)].sort((a, b) => a - b);
    const runs: string[] = [];
    for (let i = 0; i < sorted.length;) {
        let j = i;
        while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++;
        runs.push(i === j ? `${sorted[i] + 1}` : `${sorted[i] + 1}–${sorted[j] + 1}`);
        i = j + 1;
    }
    const list = runs.length > 1 ? `${runs.slice(0, -1).join(", ")} and ${runs.at(-1)}` : runs[0] ?? "";
    return `${sorted.length === 1 ? "bar" : "bars"} ${list}`;
}

/** The measurement of a written note, if the score has not changed under it. */
export function measuredOf(notes: MeasuredNote[], bar: number, written: WrittenNote, pass = 0): MeasuredNote | undefined {
    return notes.find((note) => note.bar === bar && (note.pass ?? 0) === pass && note.string === written.string && note.midi === written.midi && Math.abs(note.tick - written.tick) < 2);
}

/** Ticks from the written start, and cents. Null where there is no clear pitch. */
export function measuredLine(note: MeasuredNote): [tick: number, cents: number | null][] {
    const end = note.late + (note.durationMs ?? note.curve.length * CURVE_MS) * note.pace;
    if (!note.curve.length) return note.durationMs ? [[note.late, note.start], [end, note.end]] : [];
    const line: [number, number | null][] = note.curve.map((cents, i) => [note.late + i * CURVE_MS * note.pace, cents]);
    for (const [a, b] of note.estimated ?? []) {
        const first = note.curve[a];
        const last = note.curve[b];
        if (first === null || last === null || last === undefined || first === undefined) continue;
        for (let i = a + 1; i < b; i++) line[i][1] = first + (last - first) * (i - a) / (b - a);
    }
    if (note.durationMs && line.at(-1)![0] < end) line.push([end, line.at(-1)![1]]);
    return line;
}

/** Cents of a line at a tick. Written lines go straight from point to point. */
export function centsAt(line: (LinePoint | [number, number | null])[], tick: number): number | null {
    if (!line.length) return null;
    const next = line.findIndex(([at]) => at >= tick);
    if (next === 0) return line[0][1];
    if (next < 0) return line.at(-1)![1];
    const [[a, from], [b, to]] = [line[next - 1], line[next]];
    if (tick === b) return to;
    return from === null || to === null ? null : from + ((to - from) * (tick - a)) / Math.max(1e-6, b - a);
}

function tones(cents: number): string {
    return `${Number((Math.abs(cents) / 200).toFixed(2))} tone${Math.abs(cents) > 205 ? "s" : ""}`;
}

export interface Fact {
    name: "Bend" | "Release" | "Vibrato" | "Tremolo" | "Tab";
    text: string;
    /** Milliseconds from the start of the note while it happens */
    from: number;
    to: number;
}

const speed = (cents: number, [from, to]: Span) => `${to - from} ms (${(Math.abs(cents) * 0.8 / 200 / Math.max(0.001, (to - from) / 1000)).toFixed(1)} tones/s)`;

const FLAGS: Record<string, (note: MeasuredNote, written: WrittenNote) => string> = {
    bendMissing: () => "the tab writes a bend that is not heard",
    bendUnwritten: () => "this bend is not in the tab",
    bendHeight: (_, written) => `the tab says ${tones(written.line.reduce((most, [, cents]) => Math.abs(cents) > Math.abs(most) ? cents : most, 0))}`,
    bendShape: () => "it starts or ends at another height than in the tab",
    vibratoMissing: () => "the tab writes a vibrato that is not heard",
    vibratoUnwritten: () => "this vibrato is not in the tab",
    tremoloMissing: () => "the tab writes a tremolo that is not heard",
    otherPitch: () => "it sounds at another pitch than in the tab",
};

/** What to say of a measured note. */
export function factsOf(note: MeasuredNote, written: WrittenNote): Fact[] {
    const facts: Fact[] = [];
    const length = note.durationMs ?? note.curve.length * CURVE_MS;
    if (note.flags.includes("uncertain")) return [];
    if (note.bend) {
        const [from, to] = note.bend;
        facts.push({
            name: "Bend",
            text: `${note.peak < note.start ? "−" : "+"}${tones(note.peak - note.start)} in ${speed(note.peak - note.start, note.bend)}`,
            from,
            to: note.release?.[0] ?? Math.max(to, length),
        });
    } else if (Math.abs(note.start) >= 40 && !note.flags.includes("otherPitch")) {
        facts.push({ name: "Bend", text: `${note.start < 0 ? "−" : "+"}${tones(note.start)} from the start`, from: 0, to: note.release?.[0] ?? length });
    }
    if (note.release) facts.push({ name: "Release", text: `${tones(note.peak - note.end)} in ${speed(note.peak - note.end, note.release)}`, from: note.release[0], to: note.release[1] });
    if (note.vibrato) facts.push({ name: "Vibrato", text: `${note.vibrato.hz} per second, ±${note.vibrato.cents} cents`, from: note.vibrato.from, to: length });
    if (note.tremolo) facts.push({ name: "Tremolo", text: `${note.tremolo.hz} per second, ±${note.tremolo.db} dB`, from: 0, to: length });
    const others = note.flags.flatMap((flag) => FLAGS[flag]?.(note, written) ?? []);
    if (others.length) facts.push({ name: "Tab", text: others.join(" · "), from: 0, to: length });
    return facts;
}
