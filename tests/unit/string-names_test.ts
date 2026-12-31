import { deepStrictEqual } from "node:assert";
import { stringNames } from "../../src/features/player/string-names.ts";

Deno.test("the strings are named from the highest to the lowest", () => {
    deepStrictEqual(stringNames([64, 59, 55, 50, 45, 40]), ["E", "B", "G", "D", "A", "E"]);
    deepStrictEqual(stringNames([43, 38, 33, 26]), ["G", "D", "A", "D"]);
    deepStrictEqual(stringNames([63, 58, 54, 49, 44, 39]), ["D#", "A#", "F#", "C#", "G#", "D#"]);
});
