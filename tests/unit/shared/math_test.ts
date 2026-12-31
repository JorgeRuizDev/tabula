// The numbers that several parts of the app work out with shared/math.ts.
import { assert, assertEquals } from "jsr:@std/assert@^1.0.17";
import { clamp, mean, median, upperMedian } from "../../../src/shared/math.ts";

Deno.test("clamp keeps a value in its range, and the lower end wins in an empty one", () => {
    assertEquals([clamp(5, 0, 10), clamp(-3, 0, 10), clamp(12, 0, 10)], [5, 0, 10]);
    assertEquals(clamp(0, 0, Infinity), 0);
    // An index into an empty list
    assertEquals(clamp(3, 0, -1), 0);
    assertEquals(clamp(-0.6, -0.5, 0.5), -0.5);
});

Deno.test("the median takes the mean of the two middle values; the upper median takes one of them", () => {
    assertEquals(median([3, 1, 2]), 2);
    assertEquals(median([4, 1, 3, 2]), 2.5);
    assertEquals(upperMedian([4, 1, 3, 2]), 3);
    assertEquals(upperMedian([7]), 7);
    assert(Number.isNaN(median([])));
    assert(Number.isNaN(upperMedian([])));
});

Deno.test("the medians do not reorder what they are given", () => {
    const values = [3, 1, 2];
    median(values);
    upperMedian(values);
    assertEquals(values, [3, 1, 2]);
});

Deno.test("the mean", () => {
    assertEquals(mean([1, 2, 3, 6]), 3);
    assert(Number.isNaN(mean([])));
});
