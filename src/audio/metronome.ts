/**
 * What the metronome plays (R58): a click on each beat of the meter, softer ones between them,
 * and a stronger one where a bar starts. The same clicks go with the synthesizer and with a recording.
 */
import type { PlayedBar } from "../features/player/bar-map.ts";
import { TICKS_PER_QUARTER } from "../features/player/bar-map.ts";

/** Clicks per beat: 1 only the beats, 2 halves, 3 triplets, 4 quarters of a beat */
export type Subdivision = 1 | 2 | 3 | 4;
export const SUBDIVISIONS: Subdivision[] = [1, 2, 3, 4];

export interface MetronomeStyle {
    subdivision: Subdivision;
    /** The first beat of each bar stands out */
    accent: boolean;
}

export const PLAIN_STYLE: MetronomeStyle = { subdivision: 1, accent: true };

export interface MetronomeClick {
    tick: number;
    /** First beat of a bar, when the style accents it */
    accent: boolean;
    /** Between two beats */
    soft: boolean;
}

/** The beat is the unit of the meter: an eighth in 6/8, as alphaTab counts it. */
export function beatTicks(bar: Pick<PlayedBar, "denominator">): number {
    return (TICKS_PER_QUARTER * 4) / bar.denominator;
}

/** Clicks of the bars, in playing order. A bar shorter than its meter, like a pickup, has the clicks that fit. */
export function metronomeClicks(bars: readonly PlayedBar[], style: MetronomeStyle): MetronomeClick[] {
    const clicks: MetronomeClick[] = [];
    for (const bar of bars) {
        const beat = beatTicks(bar);
        const step = beat / style.subdivision;
        for (let beatTick = bar.start; beatTick < bar.end; beatTick += beat) {
            for (let i = 0; i < style.subdivision; i++) {
                const tick = Math.round(beatTick + i * step);
                if (tick >= bar.end) break;
                clicks.push({ tick, accent: style.accent && i === 0 && beatTick === bar.start, soft: i > 0 });
            }
        }
    }
    return clicks;
}

/** A saved style, or the plain one for what is not valid. */
export function readStyle(value: { subdivision?: unknown; accent?: unknown } | null | undefined): MetronomeStyle {
    const subdivision = SUBDIVISIONS.find((option) => option === value?.subdivision) ?? PLAIN_STYLE.subdivision;
    return { subdivision, accent: typeof value?.accent === "boolean" ? value.accent : PLAIN_STYLE.accent };
}
