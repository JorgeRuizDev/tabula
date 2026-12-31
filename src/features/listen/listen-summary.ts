/** What came of a lap (R50). In memory only: it is gone with the page. */
import { median } from "@/shared/math.ts";
import type { Comparison } from "./listen-match.ts";

export interface Judged {
    /** Written bar, zero-based */
    bar: number;
    comparison: Comparison;
}

export interface Count {
    targets: number;
    /** Attacks that could be judged */
    evaluated: number;
    /** In time */
    hits: number;
    early: number;
    late: number;
    missed: number;
    /** Attacks that no target asked for */
    extras: number;
    /** Notes whose pitch could be judged, and the ones in tune */
    pitched: number;
    tuned: number;
    /** Bends and vibratos that could be judged, and the ones as written */
    techniques: number;
    shaped: number;
    /** Single notes whose length could be judged, and the ones cut short */
    lengths: number;
    short: number;
    /** Positive is late, null without any */
    medianMs: number | null;
    /** Positive is high */
    medianCents: number | null;
}

export interface LapSummary extends Count {
    lap: number;
    /** Targets that could not be judged */
    excluded: number;
    bars: (Count & { bar: number })[];
}

const medianOrNull = (values: number[]) => (values.length ? median(values) : null);

function count(judged: Judged[], extras: number): Count {
    const timings = judged.map(({ comparison }) => comparison.timing);
    const pitches = judged.map(({ comparison }) => comparison.pitch).flatMap((pitch) => "value" in pitch ? [pitch] : []);
    const played = timings.flatMap((timing) => "value" in timing ? [timing] : []);
    const missed = timings.filter(({ state }) => state === "missed").length;
    const rung = judged.flatMap(({ comparison: { technique } }) => technique?.state === "hit" || technique?.state === "off" ? [technique] : []);
    const techniques = rung.filter(({ shape }) => shape !== "none");
    return {
        targets: judged.length,
        evaluated: played.length + missed,
        hits: played.filter(({ state }) => state === "hit").length,
        early: played.filter(({ state, value }) => state === "off" && value < 0).length,
        late: played.filter(({ state, value }) => state === "off" && value > 0).length,
        missed,
        extras,
        pitched: pitches.length,
        tuned: pitches.filter(({ state }) => state === "hit").length,
        techniques: techniques.length,
        shaped: techniques.filter(({ shape }) => shape === "good").length,
        lengths: rung.length,
        short: rung.filter(({ isShort }) => isShort).length,
        medianMs: medianOrNull(played.map(({ value }) => value)),
        medianCents: medianOrNull(pitches.map(({ value }) => value)),
    };
}

/** @param extras Bar of each attack that no target asked for */
export function summarize(lap: number, judged: Judged[], extras: number[]): LapSummary {
    const known = judged.filter(({ comparison }) => comparison.timing.state !== "pending");
    const bars = [...new Set([...known.map(({ bar }) => bar), ...extras])].sort((a, b) => a - b);
    const all = count(known, extras.length);
    return {
        lap,
        ...all,
        excluded: all.targets - all.evaluated,
        bars: bars.map((bar) => ({ bar, ...count(known.filter((one) => one.bar === bar), extras.filter((other) => other === bar).length) })),
    };
}
