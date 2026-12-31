/**
 * Puts what was heard next to what was written (R48, R49). Times are milliseconds of one clock, already without
 * the delay of the equipment. Rhythm and pitch are told apart, and what cannot be judged is never a mistake.
 */
import { hzOf } from "@/shared/music/pitch.ts";
import { clamp } from "@/shared/math.ts";
import { centsBetween } from "./listen-detect.ts";
import type { TechniqueVerdict } from "./listen-technique.ts";

/** An attack belongs to a target up to this far, or up to the middle of the way to the next one */
export const REACH_MS = 150;
export const DEFAULT_MARGINS: Margins = { ms: 40, cents: 25, share: 25 };
/** Farther than this it is another note */
const OTHER_NOTE_CENTS = 60;
/** A pitch that has not come by now will not */
const PITCH_WAIT_MS = 450;

/** The usual corrections of the clock are smaller */
const MOVED_MS = 20;

export interface Margins {
    /** Both inclusive */
    ms: number;
    cents: number;
    /** In fast notes, at most this percent of the time to the closest one: ±40 ms between sixteenths at 180 is half of the way */
    share: number;
}

/** The margin of a note this far from the closest one, in ms */
export function marginFor(margins: Margins, interval: number): number {
    return clamp(Number.isFinite(interval) ? interval * margins.share / 100 : Infinity, 5, margins.ms);
}

export type Unjudged =
    /** Slurred: it may sound without an attack of its own */
    | "legato"
    | "chord"
    | "muted"
    | "percussion"
    /** Bends, slides and harmonics */
    | "technique"
    /** No signal then */
    | "gap"
    /** It could be the sound of the app */
    | "leak"
    /** Heard, but without a clear pitch */
    | "unclear";

export interface Target {
    /** One for each time that it is played */
    key: string;
    /** When it should be heard */
    at: number;
    /** Expected pitch, null when it is not judged */
    midi: number | null;
    /** Why, when `midi` is null */
    noPitch?: Unjudged;
    /** It needs no attack of its own */
    noRhythm?: Unjudged;
    /** Its technique can sound like more attacks: around it they are not extra ones */
    isLoose?: boolean;
}

export type Verdict =
    | { state: "pending" }
    /** `value` is in ms or cents. Positive is late or high. */
    | { state: "hit" | "off"; value: number }
    | { state: "missed" }
    | { state: "unjudged"; reason: Unjudged };

export interface Comparison {
    target: Target;
    timing: Verdict;
    pitch: Verdict;
    /** ± ms that were in time for it */
    margin?: number;
    /** Of a bend or a vibrato, once the note has rung */
    technique?: TechniqueVerdict;
}

/** What the app plays that the microphone can hear. Null when it hears nothing of it, as with headphones. */
export type Leak = null | {
    /** MIDI pitches that the app may be playing at that time, or null when it can be anything, as with a recording */
    pitches(at: number): Set<number> | null;
};

interface Attack {
    id: number;
    at: number;
    hz: number | null;
    isFinal: boolean;
}

interface Slot extends Comparison {
    from: number;
    to: number;
    /** To the closest target, in ms */
    interval: number;
    attack: Attack | null;
    isClosed: boolean;
}

const PENDING: Verdict = { state: "pending" };

export class Matcher {
    leak: Leak = null;
    /** Open targets, in order */
    private slots: Slot[] = [];
    private free = new Map<number, Attack>();
    /** Where loose targets were */
    private loose: number[] = [];
    private gaps: { from: number; to: number }[] = [];
    private heardUntil = -Infinity;

    /**
     * @param onChange A target has news. It can come several times.
     * @param onExtra An attack that is of no target
     */
    constructor(public margins: Margins, private onChange: (comparison: Comparison) => void, private onExtra: (at: number) => void = () => {}) {}

    /** The next targets, in order, some time before they come. Known ones only get their new time. */
    expect(targets: Target[]): void {
        for (const target of targets) {
            const known = this.slots.find((slot) => slot.target.key === target.key);
            if (!known) {
                if (target.isLoose) {
                    this.loose.push(target.at);
                }
                this.slots.push({ target, timing: PENDING, pitch: PENDING, from: 0, to: 0, interval: Infinity, attack: null, isClosed: false });
            } else if (!known.attack && !known.isClosed) {
                known.target = target;
            } else if (known.attack && !known.isClosed && Math.abs(target.at - known.target.at) > MOVED_MS) {
                // The music did not start when it was going to. Whoever followed the count was right, and the music too.
                if (Math.abs(known.attack.at - target.at) < Math.abs(known.attack.at - known.target.at)) {
                    known.target = target;
                    this.judge(known);
                }
            }
        }
        this.slots.sort((a, b) => a.target.at - b.target.at);
        this.slots.forEach((slot, i) => {
            const { at } = slot.target;
            const before = this.slots[i - 1]?.target.at ?? -Infinity;
            const after = this.slots[i + 1]?.target.at ?? Infinity;
            slot.from = Math.max(at - REACH_MS, (before + at) / 2);
            slot.to = Math.min(at + REACH_MS, (at + after) / 2);
            // Struck at once they are one: the time to the next one that is not
            slot.interval = Math.min(slot.interval, ...[at - before, after - at].filter((gap) => gap > 5));
        });
    }

    attack(id: number, at: number): void {
        const attack: Attack = { id, at, hz: null, isFinal: false };
        // Right in the middle it is of the first one
        const slot = this.slots.find(({ from, to, isClosed }) => !isClosed && at > from && at <= to) ??
            this.slots.find(({ from, target, isClosed }) => !isClosed && at === from && from === target.at - REACH_MS);
        if (!slot) {
            this.free.set(id, attack);
            return;
        }
        if (slot.attack) {
            const isCloser = Math.abs(at - slot.target.at) < Math.abs(slot.attack.at - slot.target.at);
            this.free.set(isCloser ? slot.attack.id : id, isCloser ? slot.attack : attack);
            if (!isCloser) {
                return;
            }
        }
        slot.attack = attack;
        this.judge(slot);
    }

    pitch(id: number, hz: number, isFinal: boolean): void {
        const slot = this.slots.find(({ attack }) => attack?.id === id);
        if (slot) {
            slot.attack = { ...slot.attack!, hz, isFinal };
            this.judge(slot);
        }
    }

    /** Nothing was heard between these times because the capture failed. */
    gap(from: number, to: number): void {
        this.gaps.push({ from, to });
    }

    /** Everything until this time was analyzed. */
    settle(until: number): void {
        this.heardUntil = Math.max(this.heardUntil, until);
        for (const slot of this.slots) {
            this.close(slot);
        }
        const oldest = this.slots.find(({ isClosed }) => !isClosed)?.from ?? Infinity;
        // Closed ones still give their neighbors where to end
        this.slots = this.slots.filter((slot) => !slot.isClosed || slot.target.at > until - 2 * PITCH_WAIT_MS);
        for (const [id, { at }] of this.free) {
            if (at < Math.min(oldest, until - REACH_MS)) {
                this.free.delete(id);
                // With the app in the microphone nobody knows who played it
                if (!this.leak && !this.isLost(at, at) && !this.loose.some((other) => Math.abs(other - at) <= 2 * REACH_MS)) {
                    this.onExtra(at);
                }
            }
        }
        this.gaps = this.gaps.filter(({ to }) => to > until - 2000);
        this.loose = this.loose.filter((at) => at > until - 2000);
    }

    /**
     * The music stopped or went elsewhere: what had no answer is forgotten, and never a miss.
     * @param after With it, what had to be played before that time is still judged
     */
    cancel(after = -Infinity): void {
        this.slots = this.slots.filter(({ attack, to, isClosed }) => isClosed || attack || to <= after);
    }

    /** Start from nothing. */
    clear(): void {
        this.slots = [];
        this.free.clear();
        this.gaps = [];
        this.loose = [];
        this.heardUntil = -Infinity;
    }

    private isSilentAt(at: number, midi: number): boolean {
        const pitches = this.leak!.pitches(at);
        return pitches !== null && !pitches.has(midi);
    }

    private isLost(from: number, to: number): boolean {
        return this.gaps.some((gap) => gap.from <= to && gap.to >= from);
    }

    private judge(slot: Slot): void {
        const { target, attack } = slot;
        const { timing, pitch } = slot;
        if (target.noRhythm) {
            slot.timing = { state: "unjudged", reason: target.noRhythm };
            slot.pitch = { state: "unjudged", reason: target.noRhythm };
        } else if (attack) {
            const cents = attack.hz !== null && target.midi !== null ? centsBetween(attack.hz, hzOf(target.midi)) : null;
            // The app cannot have played it: it has the pitch of the target, and the app has not
            const isTheirs = !this.leak || (cents !== null && Math.abs(cents) <= OTHER_NOTE_CENTS && this.isSilentAt(attack.at, target.midi!));
            if (isTheirs) {
                slot.margin = marginFor(this.margins, slot.interval);
                slot.timing = verdict(attack.at - target.at, slot.margin);
                slot.pitch = target.midi === null ? { state: "unjudged", reason: target.noPitch ?? "unclear" } : cents === null ? PENDING : verdict(cents, this.margins.cents);
            } else if (target.midi === null || attack.hz !== null) {
                slot.timing = { state: "unjudged", reason: "leak" };
                slot.pitch = { state: "unjudged", reason: target.midi === null ? target.noPitch ?? "leak" : "leak" };
            }
        }
        if (JSON.stringify([timing, pitch]) !== JSON.stringify([slot.timing, slot.pitch])) {
            this.onChange({ target: slot.target, timing: slot.timing, pitch: slot.pitch, margin: slot.margin });
        }
    }

    private close(slot: Slot): void {
        const { target, attack, to, from } = slot;
        if (slot.isClosed || this.heardUntil < to) {
            return;
        }
        if (target.noRhythm) {
            slot.isClosed = true;
            this.judge(slot);
            return;
        }
        if (attack) {
            if (!attack.isFinal && target.midi !== null && this.heardUntil < attack.at + PITCH_WAIT_MS) {
                return;
            }
            slot.isClosed = true;
            if (attack.hz === null && target.midi !== null) {
                const reason = this.isLost(attack.at, attack.at + PITCH_WAIT_MS) ? "gap" : "unclear";
                slot.pitch = { state: "unjudged", reason };
                if (this.leak) {
                    slot.timing = { state: "unjudged", reason: "leak" };
                }
            } else {
                return;
            }
        } else {
            slot.isClosed = true;
            const isLost = this.isLost(from, to);
            slot.timing = isLost ? { state: "unjudged", reason: "gap" } : { state: "missed" };
            slot.pitch = { state: "unjudged", reason: isLost ? "gap" : target.noPitch ?? "unclear" };
        }
        this.onChange({ target, timing: slot.timing, pitch: slot.pitch, margin: slot.margin });
    }
}

function verdict(value: number, margin: number): Verdict {
    // Inclusive, also for what binary numbers cannot write
    return { state: Math.abs(value) <= margin + 1e-6 ? "hit" : "off", value };
}
