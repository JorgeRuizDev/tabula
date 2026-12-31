/** Practice speed (R16). The percentage keeps its decimals: rounding it would break exact BPM steps. */
import { clamp } from "@/shared/math.ts";
export const MIN_SPEED = 20;
export const MAX_SPEED = 1000;
export const NORMAL_SPEED = 100;

export function clampSpeed(value: unknown): number {
    const speed = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
    if (typeof speed !== "number" || !Number.isFinite(speed)) {
        return NORMAL_SPEED;
    }
    return clamp(speed, MIN_SPEED, MAX_SPEED);
}

export function effectiveBpm(writtenBpm: number, speed: number): number {
    return (writtenBpm * speed) / 100;
}

/** Speed that moves the tempo heard at this point of the score by `delta` BPM. */
export function stepBpm(writtenBpm: number, speed: number, delta: number): number {
    return clampSpeed(((effectiveBpm(writtenBpm, speed) + delta) / writtenBpm) * 100);
}

/** At most one decimal, without a trailing zero. Only for display. */
export function formatNumber(value: number): string {
    return String(Math.round(value * 10) / 10);
}
