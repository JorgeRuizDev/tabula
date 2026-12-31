/**
 * Cues (R51, R52, R61, R62): what they are, how they are edited and how they are written as text.
 * Plain data: no DOM, no player. `cue-plan.ts` works out when they sound.
 */
import { clamp } from "@/shared/math.ts";
import type { BarMap, PlayedBar } from "../player/bar-map.ts";
import { TICKS_PER_QUARTER } from "../player/bar-map.ts";

export const TICKS_PER_WHOLE = TICKS_PER_QUARTER * 4;
export const leadUnits = ["beats", "bars", "seconds"] as const;
export type LeadUnit = (typeof leadUnits)[number];

/** Exact part of a whole note */
export interface Fraction {
    num: number;
    den: number;
}

export interface Cue {
    id: string;
    /** Primary bar for editing. Older songs have only this bar. */
    bar: number;
    /** A reusable cue has one set of options and a list of places in the score. */
    placements?: CuePlacement[];
    /** From the start of the bar */
    position: Fraction;
    /** Track it is meant for, by index. Without one it is for everybody. */
    track?: number;
    /** What is shown */
    label: string;
    /** What is said. The label when empty. */
    speech: string;
    voiceId: string;
    /** File of the musician's own recording, used instead of the voice */
    clip?: string;
    visual: boolean;
    tone: boolean;
    voice: boolean;
    lead: { value: number; unit: LeadUnit };
    /** Beats that are clicked right before it, 0 for none */
    clicks: number;
    /** 0 to 100 */
    volume: number;
    enabled: boolean;
    /** Written passes of the bar, one-based. Empty for all. */
    passes: number[];
    /** Laps of the practice loop, one-based. Empty for all. */
    laps: number[];
    /** A pending cue lost its place in the score and waits for a new one */
    status: "ok" | "pending";
    /** Text of a score that it comes from */
    source?: string;
}

export interface CuePlacement {
    bar: number;
    status: Cue["status"];
}

export function cuePlacements(cue: Cue): CuePlacement[] {
    return cue.placements ?? [{ bar: cue.bar, status: cue.status }];
}

export function withCuePlacements(cue: Cue, placements: CuePlacement[]): Cue {
    const first = placements.find(({ status }) => status === "ok") ?? placements[0];
    return { ...cue, placements, ...first };
}

/** Playback, score labels and Guitar Pro export operate on individual occurrences. */
export function expandCues(cues: Cue[]): Cue[] {
    return cues.flatMap((cue) => {
        if (!cue.placements) return [cue];
        const { placements, ...settings } = cue;
        return placements.map((place) => ({ ...settings, ...place }));
    });
}

export const MAX_CUES = 1000;
export const MAX_CLICKS = 16;

export function newCue(bar: number, label: string, more: Partial<Cue> = {}): Cue {
    return {
        id: crypto.randomUUID(),
        bar,
        position: { num: 0, den: 1 },
        label,
        speech: "",
        voiceId: "",
        visual: true,
        tone: false,
        voice: true,
        lead: { value: 2, unit: "beats" },
        clicks: 0,
        volume: 100,
        enabled: true,
        passes: [],
        laps: [],
        status: "ok",
        ...more,
    };
}

/** One bar of clicks, and room to say the cue before them. */
export function withClicks(clicks: number): Pick<Cue, "clicks" | "lead"> {
    return { clicks, lead: { value: clicks + 2, unit: "beats" } };
}

/** Beats of a bar, up to four, for the clicks of a new cue. */
export function usualClicks(bar: Pick<PlayedBar, "numerator" | "denominator"> | undefined): number {
    return bar ? clamp(Math.round((bar.numerator * TICKS_PER_WHOLE) / bar.denominator / beatLength(bar)), 1, 4) : 4;
}

export function speechOf(cue: Cue): string {
    return cue.speech.trim() || cue.label;
}

export function reduce({ num, den }: Fraction): Fraction {
    const gcd = (a: number, b: number): number => b ? gcd(b, a % b) : a;
    const divisor = gcd(num, den) || 1;
    return { num: num / divisor, den: den / divisor };
}

export function positionTicks(position: Fraction): number {
    return (position.num * TICKS_PER_WHOLE) / position.den;
}

/** Ticks per beat of the meter, with the dotted beat of 6/8, 9/8 and 12/8. */
export function beatLength({ numerator, denominator }: Pick<PlayedBar, "numerator" | "denominator">): number {
    const isCompound = denominator >= 8 && numerator > 3 && numerator % 3 === 0;
    return (TICKS_PER_WHOLE / denominator) * (isCompound ? 3 : 1);
}

/** Stable order: place in the score, then as they were created. */
export function sortCues(cues: Cue[]): Cue[] {
    return cues.map((cue, i) => ({ cue, i }))
        .sort((a, b) => a.cue.bar - b.cue.bar || positionTicks(a.cue.position) - positionTicks(b.cue.position) || a.i - b.i)
        .map(({ cue }) => cue);
}

/** Why a cue has no place in the score, empty when it has one. */
export function placeProblem(cue: Cue, map: BarMap): string {
    if (cue.placements?.length === 0) return "Choose a bar for this cue.";
    if (cue.status === "pending") {
        return "The score changed. Choose where this cue goes.";
    }
    const bar = map.first(cue.bar);
    return !bar ? "Its bar is not in the score" : positionTicks(cue.position) >= bar.end - bar.start ? "Its position is outside the bar" : "";
}

/** Session history of the cue list. */
export class CueHistory {
    private past: Cue[][] = [];

    get canUndo(): boolean {
        return this.past.length > 0;
    }

    remember(cues: Cue[]): void {
        this.past = [...this.past, JSON.parse(JSON.stringify(cues))].slice(-50);
    }

    undo(): Cue[] | undefined {
        return this.past.pop();
    }
}

// --- As text in a Guitar Pro score ---

export const CUE_PREFIX = "[cue]";
export const GUIDE_TRACK = "Cues";
const SEPARATOR = " · ";

/** Shown in the score. A label must not look like the details that follow it. */
export function cueText(cue: Cue, trackName = ""): string {
    const { value, unit } = cue.lead;
    return [
        `${CUE_PREFIX} ${cue.label.replaceAll("·", "-").replace(/\s+/g, " ").trim()}`,
        trackName && `for ${trackName.replaceAll("·", "-").replace(/\s+/g, " ").trim()}`,
        value > 0 && `${value} ${value === 1 ? unit.slice(0, -1) : unit} before`,
        cue.clicks > 0 && `${cue.clicks} ${cue.clicks === 1 ? "click" : "clicks"}`,
        cue.passes.length && `pass ${cue.passes.join(", ")}`,
        cue.laps.length && `lap ${cue.laps.join(", ")}`,
        !cue.enabled && "off",
    ].filter(Boolean).join(SEPARATOR);
}

/** Reads one line written by `cueText`, or typed by hand with the prefix. Null for any other text. */
export function parseCueText(line: string): { label: string; trackName: string; lead?: Cue["lead"]; clicks?: number; passes: number[]; laps: number[]; enabled: boolean } | null {
    const match = /^\s*\[cue\]\s*(.+)$/i.exec(line);
    if (!match) {
        return null;
    }
    const [label, ...details] = match[1].split(SEPARATOR).map((part) => part.trim());
    if (!label) {
        return null;
    }
    const result: ReturnType<typeof parseCueText> = { label: label.slice(0, 512), trackName: "", passes: [], laps: [], enabled: true };
    const numbers = (text: string) => text.split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0);
    for (const detail of details) {
        const lead = /^(\d+(?:\.\d+)?) (beat|bar|second)s? before$/.exec(detail);
        if (lead) {
            result.lead = { value: Number(lead[1]), unit: `${lead[2]}s` as LeadUnit };
        } else if (/^\d+ clicks?$/.test(detail)) {
            result.clicks = Math.min(MAX_CLICKS, parseInt(detail));
        } else if (detail.startsWith("for ")) {
            result.trackName = detail.slice(4);
        } else if (detail.startsWith("pass ")) {
            result.passes = numbers(detail.slice(5));
        } else if (detail.startsWith("lap ")) {
            result.laps = numbers(detail.slice(4));
        } else if (detail === "off") {
            result.enabled = false;
        }
    }
    return result;
}

/** A cue found in the text of a score. */
export interface CueCandidate {
    text: string;
    bar: number;
    position: Fraction;
    track?: number;
}

export function cueFromCandidate({ text, bar, position, track }: CueCandidate): Cue {
    const read = parseCueText(text)!;
    return newCue(bar, read.label, {
        position,
        track,
        // Typed by hand, it is a new cue
        ...(read.lead || read.clicks !== undefined ? { lead: read.lead ?? { value: 0, unit: "beats" }, clicks: read.clicks ?? 0 } : withClicks(usualClicks(undefined))),
        passes: read.passes,
        laps: read.laps,
        enabled: read.enabled,
        source: text,
    });
}

/** The candidates that the cues do not have yet. Importing the same file twice adds nothing. */
export function newCandidates(candidates: CueCandidate[], cues: Cue[], trackNames: string[]): CueCandidate[] {
    const key = (text: string, bar: number, position: Fraction, track?: number) => JSON.stringify([text, bar, positionTicks(position), track ?? -1]);
    const known = new Set(
        expandCues(cues).flatMap((cue) => {
            const texts = [cueText(cue, cue.track === undefined ? "" : trackNames[cue.track]), ...(cue.source ? [cue.source] : [])];
            return texts.map((text) => key(text, cue.bar, cue.position, cue.track));
        }),
    );
    return candidates.filter(({ text, bar, position, track }) => {
        const id = key(text, bar, position, track);
        return !known.has(id) && known.add(id);
    });
}
