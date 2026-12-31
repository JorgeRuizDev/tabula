import { clamp } from "@/shared/math.ts";
import type { TickRange } from "./bar-map.ts";

/** alphaTab tells its position in steps. Between them the cursor goes on, but not for longer than this. */
const MAX_GUESS_MS = 120;

/** Follows the music that is heard now between two positions of alphaTab. */
export class HeardTick {
    private last = { tick: -1, at: 0 };

    /**
     * @param rate Ticks per millisecond, 0 when stopped
     * @param latency Of the audio output, in ms
     */
    at(tick: number, rate: number, range: TickRange | null, latency: number, now = performance.now()): number {
        if (tick !== this.last.tick) {
            this.last = { tick, at: now };
        }
        const guess = tick + (Math.min(now - this.last.at, MAX_GUESS_MS) - latency) * rate;
        return rate ? clamp(guess, range?.startTick ?? 0, range?.endTick ?? Infinity) : tick;
    }
}
