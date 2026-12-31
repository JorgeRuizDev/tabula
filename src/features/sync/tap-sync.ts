/**
 * Sync marks from beats tapped by ear (R54). The score knows how many beats there are, where the
 * tempo changes and what is repeated, so a few taps in some sections are enough: the rest is worked out.
 *
 * What is tapped is a list of ticks in listening order: the beats, the hits of the drums or the notes of a
 * riff (tap-source.ts).
 */
import { mean, upperMedian } from "@/shared/math.ts";
import { resolveMarks, type SyncMark, type SyncPoint } from "./sync-map.ts";
import { type BarMap, type PlayedBar, routeOf } from "../player/bar-map.ts";
import { beatTicks, writtenClock } from "./media-map.ts";

export const MIN_TAPS = 4;
/** Bars of each part when the score has no sections */
const PART_BARS = 8;
/** Closer than this part of a beat, it is the same tap twice */
const SAME_TAP = 0.3;
/** Usual error of a tap: a few very even taps do not make it smaller */
const TAP_ERROR_MS = 15;
/** How far from the expected tempo a recording usually is, as a ratio */
const TEMPO_SPREAD = 0.02;
const OUTLIER_MS = 70;
/** Written time between two marks that says something about the tempo of the recording */
const LONG_MS = 5000;

export interface TapSection {
    name: string;
    /** Zero-based written bar and time it is played */
    bar: number;
    pass: number;
    start: number;
    /** Exclusive */
    end: number;
}

export interface Take {
    marks: SyncMark[];
    /** Taps that count */
    used: number;
    /** Taps too far from the rest */
    ignored: number;
    /** Usual distance from the taps to the beats */
    errorMs: number;
}

export type SectionState = { kind: "marked" | "calculated" | "none" } | { kind: "check"; percent: number; isTapped: boolean };

/** In listening order, so a repeated section is there once per pass. */
export function tapSections(map: BarMap): TapSection[] {
    const { bars } = map;
    const hasNames = bars.some(({ section }) => section);
    const passes = new Map<number, number>();
    const sections: TapSection[] = [];
    bars.forEach((bar, i) => {
        const pass = passes.get(bar.index) ?? 0;
        passes.set(bar.index, pass + 1);
        if (i === 0 || (hasNames ? bar.section : i % PART_BARS === 0)) {
            const last = bars[Math.min(bars.length, i + PART_BARS) - 1];
            const name = bar.section ?? (hasNames ? "Start" : `Bars ${bar.index + 1}–${last.index + 1}`);
            sections.push({ name, bar: bar.index, pass, start: bar.start, end: bar.end });
        }
        sections[sections.length - 1].end = bar.end;
    });
    return sections;
}

/** Ticks where the foot goes down: dotted quarters in 6/8, 9/8 and 12/8, as in the count-in. */
export function pulsesOf(map: BarMap): number[] {
    return map.bars.flatMap((bar) => {
        const isCompound = bar.denominator >= 8 && bar.numerator > 3 && bar.numerator % 3 === 0;
        const step = beatTicks(bar) * (isCompound ? 3 : 1);
        const ticks: number[] = [];
        for (let tick = bar.start; tick < bar.end; tick += step) {
            ticks.push(tick);
        }
        return ticks;
    });
}

/** The first tap is the first target. The others go to the closest one, so targets can be left out. */
export function matchTaps(targets: number[], clock: (tick: number) => number, first: number, taps: number[], ratio: number): { target: number; ms: number }[] {
    const matched: { target: number; ms: number }[] = [];
    for (const ms of taps) {
        const last = matched.at(-1);
        if (!last) {
            matched.push({ target: first, ms });
            continue;
        }
        if (last.target + 1 >= targets.length) {
            break;
        }
        const from = clock(targets[last.target]);
        const gap = (ms - last.ms) / ratio;
        if (gap < SAME_TAP * (clock(targets[last.target + 1]) - from)) {
            continue;
        }
        let target = last.target + 1;
        while (target + 1 < targets.length && Math.abs(clock(targets[target + 1]) - from - gap) < Math.abs(clock(targets[target]) - from - gap)) {
            target++;
        }
        matched.push({ target, ms });
    }
    return matched;
}

/** How many times slower than written the recording goes. The middle value of the long stretches, 1 without them. */
export function mediaRatio(points: SyncPoint[], clock: (tick: number) => number): number {
    const ratios = stretches(points, clock).filter(({ written }) => written >= LONG_MS).map(({ ratio }) => ratio);
    return upperMedianOf(ratios) ?? 1;
}

function stretches(points: SyncPoint[], clock: (tick: number) => number) {
    return points.slice(1).map((to, i) => {
        const written = clock(to.tick) - clock(points[i].tick);
        return { from: points[i].tick, to: to.tick, written, ratio: (to.ms - points[i].ms) / written };
    });
}

const upperMedianOf = (values: number[]) => (values.length ? upperMedian(values) : undefined);

/**
 * Marks of some taps. One is enough: over a few beats the tempo of the taps is a guess, and it is
 * known much better from the distance to another take. Only a clearly different tempo gets a second one.
 * @param first Index of the target of the first tap
 * @param isFree Without a steady tempo: a mark in each tapped bar, at the time of its tap
 * @throws If the taps cannot be the beats of the score
 */
export function takeOf(map: BarMap, targets: number[], first: number, taps: number[], ratio: number, isFree = false): Take {
    const clock = writtenClock(map);
    const matched = matchTaps(targets, clock, first, taps, ratio);
    if (matched.length < (isFree ? 2 : MIN_TAPS)) {
        throw new Error(isFree ? "Tap at least 2 times." : `Tap at least ${MIN_TAPS} times.`);
    }
    if (isFree) {
        const starts = new Set(map.bars.map(({ start }) => start));
        const kept = matched.filter(({ target }, i) => i === 0 || i === matched.length - 1 || starts.has(targets[target]));
        return { marks: kept.map(({ target, ms }) => markAt(map, targets[target], ms)), used: matched.length, ignored: 0, errorMs: 0 };
    }

    let used = matched.map(({ target, ms }) => ({ x: clock(targets[target]), ms }));
    let line = fit(used, ratio);
    while (used.length > MIN_TAPS) {
        const errors = used.map(({ x, ms }) => Math.abs(ms - line.at(x)));
        const worst = Math.max(...errors);
        if (worst <= Math.max(OUTLIER_MS, 2 * line.errorMs)) {
            break;
        }
        used = used.filter((_, i) => errors[i] !== worst);
        line = fit(used, ratio);
    }
    if (line.measured / ratio < 0.75 || line.measured / ratio > 1.33) {
        throw new Error("These taps do not follow what is written. Check what you are tapping, and that the first tap is the marked one.");
    }
    const ticks = [targets[matched[0].target]];
    if (line.isOtherTempo) {
        ticks.push(targets[matched[matched.length - 1].target]);
    }
    return { marks: ticks.map((tick) => markAt(map, tick, line.at(clock(tick)))), used: used.length, ignored: taps.length - used.length, errorMs: line.errorMs };
}

/**
 * Least squares, with the slope drawn towards the expected tempo as much as its own error asks for,
 * unless it is clearly another one.
 */
function fit(taps: { x: number; ms: number }[], expected: number) {
    const centerX = mean(taps.map(({ x }) => x));
    const centerMs = mean(taps.map(({ ms }) => ms));
    const spread = taps.reduce((sum, { x }) => sum + (x - centerX) ** 2, 0);
    const measured = taps.reduce((sum, { x, ms }) => sum + (x - centerX) * (ms - centerMs), 0) / spread;
    const squares = taps.reduce((sum, { x, ms }) => sum + (ms - centerMs - measured * (x - centerX)) ** 2, 0);
    const errorMs = Math.sqrt(squares / Math.max(1, taps.length - 2));
    const slopeError = Math.max(errorMs, TAP_ERROR_MS) / Math.sqrt(spread);
    const isOtherTempo = Math.abs(measured - expected) > TEMPO_SPREAD * expected + 2 * slopeError;
    const trust = isOtherTempo ? 1 : TEMPO_SPREAD ** 2 / (TEMPO_SPREAD ** 2 + slopeError ** 2);
    const slope = expected + (measured - expected) * trust;
    return {
        at: (x: number) => centerMs + slope * (x - centerX),
        measured,
        errorMs,
        isOtherTempo,
    };
}

export function markAt(map: BarMap, tick: number, ms: number): SyncMark {
    // The end of the score is not in any bar
    const place = map.placeOf(tick)!;
    const { start, end } = map.at(tick)!;
    return { bar: place.bar, pass: place.pass, position: Math.min(1, (tick - start) / (end - start)), ms: Math.max(0, Math.round(ms)) };
}

/** Put a take in the place of what its section had. */
export function withTake(map: BarMap, marks: SyncMark[], section: TapSection, take: SyncMark[]): SyncMark[] {
    const route = routeOf(map);
    const own = resolveMarks(take, route).points;
    const isLast = section.end === map.bars.at(-1)!.end;
    const start = Math.min(section.start, own[0].tick);
    const end = Math.max(isLast ? section.end + 1 : section.end, own.at(-1)!.tick + 1);
    const others = marks.filter((mark) => {
        const tick = resolveMarks([mark], route).points[0]?.tick;
        return tick === undefined || tick < start || tick >= end;
    });
    return resolveMarks([...others, ...take], route).marks;
}

/** Time of any tick. Beyond the marks it goes on at the tempo of the recording. */
export function timeline(map: BarMap, points: SyncPoint[], ratio?: number): (tick: number) => number {
    const clock = writtenClock(map);
    const pace = ratio ?? mediaRatio(points, clock);
    return (tick) => {
        const next = points.findIndex((point) => point.tick > tick);
        const from = points[next < 0 ? points.length - 1 : Math.max(0, next - 1)];
        const to = next > 0 ? points[next] : null;
        const slope = to ? (to.ms - from.ms) / (clock(to.tick) - clock(from.tick)) : pace;
        return from.ms + (clock(tick) - clock(from.tick)) * slope;
    };
}

/** What is known of each section, and where the recording does not go as the score says. */
export function sectionStates(map: BarMap, sections: TapSection[], points: SyncPoint[]): SectionState[] {
    // The end of the score is worked out from the rest: it says nothing new
    const end = map.bars.at(-1)?.end ?? 0;
    const all = stretches(points.filter(({ tick }) => tick < end), writtenClock(map));
    // With few stretches there is nothing to compare with but the score, and other recordings are often a bit faster
    const usual = all.length >= 3 ? upperMedianOf(all.map(({ ratio }) => ratio))! : 1;
    const limit = all.length >= 3 ? 0.04 : 0.08;
    const strange = all.filter(({ ratio, written }) => written >= LONG_MS && Math.abs(ratio / usual - 1) > limit + 60 / written);
    const hasMark = ({ start, end }: TapSection) => points.some(({ tick }) => tick >= start && tick < end);
    const states: SectionState[] = sections.map((section) => {
        if (hasMark(section)) return { kind: "marked" };
        const isInside = points.length > 1 && section.start >= points[0].tick && section.end <= points.at(-1)!.tick;
        return { kind: isInside ? "calculated" : "none" };
    });
    for (const { from, to, ratio } of strange) {
        const percent = Math.round((ratio / usual - 1) * 100);
        const between = sections.flatMap((section, i) => section.start < to && section.end > from ? [i] : []);
        const free = between.filter((i) => states[i].kind === "calculated");
        for (const i of free.length ? free : between.slice(0, 1)) {
            states[i] = { kind: "check", percent, isTapped: !free.length };
        }
    }
    return states;
}

/** The section that helps most now: the start, the end, and then the ones that do not fit. Null when all is well. */
export function nextSection(states: SectionState[]): number | null {
    const isDone = ({ kind }: SectionState) => kind === "marked" || kind === "check";
    if (!states.some(isDone)) {
        return states.length ? 0 : null;
    }
    const last = states.length - 1;
    if (states.filter(isDone).length === 1) {
        return isDone(states[last]) ? (last > 0 ? 0 : null) : last;
    }
    // Tapping again would not change the ones that already are
    const doubtful = states.findIndex((state) => state.kind === "check" && !state.isTapped);
    return doubtful < 0 ? null : doubtful;
}

/** With two marks or more, the click covers the whole score. The end is worked out again each time. */
export function withEnds(map: BarMap, allMarks: SyncMark[]): SyncMark[] {
    const route = routeOf(map);
    const last = map.bars.at(-1)!;
    const known = resolveMarks(allMarks, route);
    const marks = known.marks.filter((_, i) => known.points[i].tick < last.end);
    const points = known.points.filter(({ tick }) => tick < last.end);
    if (points.length < 2) {
        return marks;
    }
    const timeAt = timeline(map, points);
    const added: SyncMark[] = [];
    // The recording may start after the score does
    if (points[0].tick > 0 && timeAt(0) >= 0) {
        added.push(markAt(map, 0, timeAt(0)));
    }
    added.push(markAt(map, last.end, timeAt(last.end)));
    return resolveMarks([...marks, ...added], route).marks;
}

/** What to play to check a place by ear: from one bar before it to some after it. */
export function listeningWindow(map: BarMap, marks: SyncMark[], tick: number, ratio?: number) {
    const { points, marks: placed } = resolveMarks(marks, routeOf(map));
    const at = map.positionAt(tick);
    const bars: PlayedBar[] = map.bars.slice(Math.max(0, at - 1), at + 4);
    const start = bars[0].start;
    const end = bars[bars.length - 1].end;
    const timeAt = timeline(map, points, ratio);
    const anchors = [...placed];
    const all = [...points];
    if (start < points[0].tick) {
        all.unshift({ tick: start, ms: timeAt(start) });
        anchors.unshift({ ...markAt(map, start, 0), ms: timeAt(start) });
    }
    if (end > points[points.length - 1].tick) {
        all.push({ tick: end, ms: timeAt(end) });
        anchors.push(markAt(map, end, timeAt(end)));
    }
    return { start, ms: Math.max(0, timeAt(start)), endMs: timeAt(end), points: all, marks: anchors };
}
