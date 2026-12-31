/**
 * Delay of the equipment (R44): from a sound of the app until it comes back through the input. One for each pair of
 * input and output, kept only in this device. It has nothing to do with the one of the cursor.
 */
import { median } from "@/shared/math.ts";

/** Between clicks, in ms. They are uneven so that a click cannot pass for the next one. */
const GAPS = [430, 570, 490, 640, 450, 600, 520];
/** When each click sounds, from the first one */
export const CLICKS = GAPS.reduce((times, gap) => [...times, times.at(-1)! + gap], [0]);
export const MAX_DELAY_MS = 600;
/** Clicks that agree this well are the same delay */
const AGREE_MS = 6;
const LEAST = 6;

export interface Delay {
    ms: number;
    /** Clicks that were heard with it */
    heard: number;
}

/** The delay that explains most clicks, or null when too few of them agree. Any other noise is left out. */
export function findDelay(clicks: number[], attacks: number[], least = LEAST): Delay | null {
    const all = clicks.flatMap((click) => attacks.map((attack) => attack - click).filter((delay) => delay >= 0 && delay <= MAX_DELAY_MS));
    const near = (delay: number) => clicks.flatMap((click) => attacks.map((attack) => attack - click).filter((other) => Math.abs(other - delay) <= AGREE_MS).slice(0, 1));
    const best = all.map(near).reduce((a, b) => b.length > a.length ? b : a, []);
    if (best.length < least) {
        return null;
    }
    return { ms: median(best), heard: best.length };
}

/** To play along with: an even beat, and slow enough for a delay to belong to only one click */
const BEAT_MS = 800;
/** The musician only listens to these */
export const COUNT = 4;
export const PLAYED = 12;
export const BEATS = Array.from({ length: COUNT + PLAYED }, (_, i) => i * BEAT_MS);
/** Somebody can play this much before the click */
const AHEAD_MS = 150;
/** Nobody plays as evenly as a click. Farther than this it is another thing. */
const HUMAN_MS = 60;
/** Half of the notes have to be this close to the usual one. A late click makes playing on it harder. */
const EVEN_MS = 30;
const LEAST_PLAYED = 8;
/** Clicks of the count that agree: the input hears them */
const LEAST_COUNT = 2;

export type PlayedDelay = (Delay & { leaks: boolean }) | "too few" | "uneven";

/**
 * For an input that cannot hear the app, as the cable of a guitar: the musician plays a note with each click.
 * It includes the habit of playing a bit before or after.
 */
export function findPlayedDelay(beats: number[], attacks: number[]): PlayedDelay {
    // An input that hears the clicks, as an interface that records what the computer plays: they give the delay
    if (findDelay(beats.slice(0, COUNT), attacks, LEAST_COUNT)) {
        const heard = findDelay(beats, attacks);
        if (heard) {
            return { ...heard, leaks: true };
        }
    }
    const offsets = beats.slice(COUNT).map((beat) => attacks.map((attack) => attack - beat).filter((offset) => offset >= -AHEAD_MS && offset <= MAX_DELAY_MS));
    const near = (center: number) => offsets.flatMap((all) => all.filter((one) => Math.abs(one - center) <= HUMAN_MS).sort((a, b) => Math.abs(a - center) - Math.abs(b - center)).slice(0, 1));
    const best = offsets.flat().map(near).reduce((a, b) => b.length > a.length ? b : a, []);
    if (best.length < LEAST_PLAYED) {
        return offsets.filter((all) => all.length).length < LEAST_PLAYED ? "too few" : "uneven";
    }
    const ms = median(best);
    if (median(best.map((one) => Math.abs(one - ms))) > EVEN_MS) {
        return "uneven";
    }
    return { ms: Math.max(0, ms), heard: best.length, leaks: false };
}

export interface Equipment {
    delayMs: number;
    /** The input hears what the app plays, as without headphones */
    leaks: boolean;
}

const KEY = "listen-equipment";
type Saved = Record<string, Equipment>;

function read(): Saved {
    try {
        return JSON.parse(localStorage.getItem(KEY) ?? "{}") ?? {};
    } catch {
        return {};
    }
}

const nameOf = (input: string, output: string) => JSON.stringify([input, output]);

/** Null when this pair was never calibrated. */
export function readEquipment(input: string, output: string): Equipment | null {
    const saved = read()[nameOf(input, output)];
    return saved && Number.isFinite(saved.delayMs) ? { delayMs: saved.delayMs, leaks: saved.leaks !== false } : null;
}

export function saveEquipment(input: string, output: string, equipment: Equipment): void {
    localStorage.setItem(KEY, JSON.stringify({ ...read(), [nameOf(input, output)]: equipment }));
}
