/** Readings of the tuner, made calm enough to read. No DOM here. */
import { median } from "@/shared/math.ts";

/** Readings that do not agree by more than this are another note */
const SAME_CENTS = 35;
/** A new note is shown once it was read this many times */
const CONFIRM = 2;
const KEPT = 7;
/** Of the new reading, so the needle moves calmly but follows the string */
const EASE = 0.35;

/**
 * Readings that agree, as one note. A reading that does not agree with the others is a glitch until another one
 * agrees with it: then it is a new note. The median and an easing keep the needle from shaking.
 */
export class Steady {
    private kept: number[] = [];
    private pending: number[] = [];
    private eased: number | null = null;

    push(hz: number | null): number | null {
        if (hz === null) {
            return this.eased === null ? null : 2 ** this.eased;
        }
        const log = Math.log2(hz);
        const agrees = (others: number[]) => others.length > 0 && Math.abs(log - median(others)) * 1200 < SAME_CENTS;
        if (this.kept.length && !agrees(this.kept)) {
            this.pending = agrees(this.pending) ? [...this.pending, log] : [log];
            if (this.pending.length < CONFIRM) {
                return this.eased === null ? null : 2 ** this.eased;
            }
            [this.kept, this.pending, this.eased] = [this.pending, [], null];
        } else {
            this.kept = [...this.kept, log].slice(-KEPT);
            this.pending = [];
        }
        if (this.kept.length < CONFIRM && this.eased === null) {
            return null;
        }
        const middle = median(this.kept);
        this.eased = this.eased === null ? middle : this.eased + (middle - this.eased) * EASE;
        return 2 ** this.eased;
    }

    clear(): void {
        [this.kept, this.pending, this.eased] = [[], [], null];
    }
}
