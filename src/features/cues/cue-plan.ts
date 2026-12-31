/**
 * When each cue sounds (R51, R52, R56, R63). Plain data: no DOM, no player.
 *
 * Positions are milliseconds of a timeline: the written music at normal speed, or a recording.
 * Real time is that divided by the speed.
 */
import type { BarMap, PlayedBar, TickRange } from "../player/bar-map.ts";
import { beatLength, type Cue, expandCues, positionTicks } from "./cues.ts";
import { TICKS_PER_QUARTER } from "../player/bar-map.ts";

export interface Timeline {
    /** Null where the position has no known time */
    msAt(tick: number): number | null;
}

export interface PlanContext {
    map: BarMap;
    timeline: Timeline;
    /** Selected bars, null for the whole score */
    range: TickRange | null;
    /** 1 is normal */
    speed: number;
    /** One-based */
    lap: number;
}

export interface PlannedCue {
    /** One per cue, written pass and lap */
    key: string;
    cue: Cue;
    lap: number;
    /** One-based */
    pass: number;
    targetTick: number;
    /** On the timeline. Before `startMs` when the lead begins before the music does. */
    fireMs: number;
    targetMs: number;
    /** Real time from the cue to its target */
    leadMs: number;
    clicks: CueClick[];
}

export interface CueClick {
    /** On the timeline */
    ms: number;
    /** The last one before the cue: the change comes next */
    accent: boolean;
    /** Before the first selected bar: at the end of a lap, or with the count-in */
    isBefore: boolean;
}

export interface Plan {
    startMs: number;
    endMs: number;
    cues: PlannedCue[];
}

/** Real length of some written ticks at the start of a range, where a count-in goes. */
function leadTicksMs(ticks: number, bpm: number, speed: number): number {
    return (ticks * 60000) / (bpm * TICKS_PER_QUARTER * speed);
}

/** Goes back from a position by whole or partial beats or bars, following each meter on the way. */
function stepBack(map: BarMap, tick: number, amount: number, lengthOf: (bar: PlayedBar) => number, startTick: number): { tick: number; missing: number } {
    let i = map.positionAt(tick);
    if (tick <= map.bars[i].start) {
        i--;
    }
    while (amount > 1e-9) {
        const bar = map.bars[i];
        if (!bar || tick <= startTick) {
            break;
        }
        const length = lengthOf(bar);
        const floor = Math.max(bar.start, startTick);
        const available = (tick - floor) / length;
        if (available >= amount) {
            return { tick: tick - amount * length, missing: 0 };
        }
        amount -= available;
        tick = floor;
        i--;
    }
    return { tick, missing: Math.max(0, amount) };
}

/** Real time between a cue and its target. */
export function leadOf(cue: Cue, targetTick: number, { map, timeline, range, speed }: Omit<PlanContext, "lap">): number {
    const { value, unit } = cue.lead;
    if (unit === "seconds") {
        return value * 1000;
    }
    if (value === 0) {
        return 0;
    }
    const startTick = range?.startTick ?? map.bars[0]?.start ?? 0;
    const lengthOf = unit === "bars" ? (bar: PlayedBar) => bar.end - bar.start : beatLength;
    const { tick, missing } = stepBack(map, targetTick, value, lengthOf, startTick);
    // The count-in has the meter and the tempo of the first bar
    const first = map.at(startTick)!;
    const before = missing ? leadTicksMs(missing * lengthOf(first), map.tempoAt(startTick), speed) : 0;
    const from = timeline.msAt(tick);
    const to = timeline.msAt(targetTick);
    const inside = from !== null && to !== null ? (to - from) / speed : leadTicksMs(targetTick - tick, map.tempoAt(targetTick), speed);
    return before + inside;
}

/** The beats right before the target, the last one first. */
export function clicksOf(cue: Cue, targetTick: number, { map, timeline, range }: Pick<PlanContext, "map" | "timeline" | "range">): CueClick[] {
    const startTick = range?.startTick ?? map.bars[0]?.start ?? 0;
    const first = map.at(startTick)!;
    const clicks: CueClick[] = [];
    for (let i = 1; i <= cue.clicks; i++) {
        const { tick, missing } = stepBack(map, targetTick, i, beatLength, startTick);
        const ms = timeline.msAt(tick);
        if (ms !== null) {
            const before = missing ? leadTicksMs(missing * beatLength(first), map.tempoAt(startTick), 1) : 0;
            clicks.push({ ms: ms - before, accent: i === 1, isBefore: missing > 0 });
        }
    }
    return clicks;
}

function applies(filter: number[], value: number): boolean {
    return filter.length === 0 || filter.includes(value);
}

/** The cues of a lap, by the time they sound. Without a target in the score, or with the target outside the selection, there is none. */
export function planCues(cues: Cue[], context: PlanContext): Plan {
    const { map, timeline, range, lap, speed } = context;
    const startTick = range?.startTick ?? map.bars[0]?.start ?? 0;
    const endTick = range ? range.endTick + 1 : map.bars.at(-1)?.end ?? 0;
    const startMs = timeline.msAt(startTick);
    const endMs = timeline.msAt(endTick);
    const active = expandCues(cues).filter((cue) => cue.enabled && cue.status === "ok" && applies(cue.laps, lap));
    const byBar = Map.groupBy(active, (cue) => cue.bar);
    const passes = new Map<number, number>();
    const planned: PlannedCue[] = [];
    map.bars.forEach((bar, order) => {
        const pass = (passes.get(bar.index) ?? 0) + 1;
        passes.set(bar.index, pass);
        for (const cue of byBar.get(bar.index) ?? []) {
            const targetTick = bar.start + positionTicks(cue.position);
            const targetMs = timeline.msAt(targetTick);
            if (!applies(cue.passes, pass) || targetTick >= bar.end || targetTick < startTick || targetTick >= endTick || targetMs === null) {
                continue;
            }
            const leadMs = leadOf(cue, targetTick, context);
            planned.push({ key: `${cue.id}|${order}|${lap}`, cue, lap, pass, targetTick, targetMs, leadMs, fireMs: targetMs - leadMs * speed, clicks: clicksOf(cue, targetTick, context) });
        }
    });
    const place = new Map(cues.map((cue, i) => [cue.id, i]));
    planned.sort((a, b) => a.fireMs - b.fireMs || place.get(a.cue.id)! - place.get(b.cue.id)!);
    return { startMs: startMs ?? 0, endMs: endMs ?? Infinity, cues: planned };
}

export type CueSound = "voice" | "tone" | "none";

/** A tone later than this would say another moment. */
export const MAX_LATE_MS = 300;
export const TONE_MS = 120;

export interface SoundChoice {
    sound: CueSound;
    /** Why the voice, or the tone, is not used */
    reason: "" | "too long" | "no voice" | "overlap" | "too late" | "no clock";
}

/**
 * How a cue sounds. A voice never goes past its target or speaks over another one. It may start late when there is
 * still room for it, as when the music starts a few beats before.
 * @param room Real time left to the target
 * @param late Real time since the cue should have started
 * @param voiceMs Null when the voice is not ready
 * @param isBusy Another voice is speaking
 */
export function chooseSound(cue: Pick<Cue, "voice" | "tone">, { room, late, voiceMs, isBusy }: { room: number; late: number; voiceMs: number | null; isBusy: boolean }): SoundChoice {
    const isLate = late > MAX_LATE_MS;
    // Not worth a millisecond of rounding
    const reason = !cue.voice ? "" : isLate && (voiceMs === null || voiceMs > room + 1) ? "too late" : voiceMs === null ? "no voice" : voiceMs > room + 1 ? "too long" : isBusy ? "overlap" : "";
    if (cue.voice && !reason) {
        return { sound: "voice", reason };
    }
    return cue.tone && !isLate ? { sound: "tone", reason } : { sound: "none", reason: cue.tone && isLate ? "too late" : reason };
}
