// Numbers that several parts of the app work out the same way.

/**
 * `value` kept between `min` and `max`. If `min` is above `max` (an empty range), `min` wins:
 * `clamp(i, 0, list.length - 1)` gives 0 for an empty list, never -1.
 */
export function clamp(value: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, value));
}

/** The middle value, or the mean of the two middle ones. NaN without values. The array is not changed. */
export function median(values: readonly number[]): number {
    const sorted = [...values].sort((a, b) => a - b);
    const half = sorted.length >> 1;
    return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
}

/** The middle value, the higher one of the two with an even count: always one of the values. NaN without values. */
export function upperMedian(values: readonly number[]): number {
    return values.length ? [...values].sort((a, b) => a - b)[values.length >> 1] : NaN;
}

/** The mean. NaN without values. */
export function mean(values: readonly number[]): number {
    return values.reduce((sum, value) => sum + value, 0) / values.length;
}
