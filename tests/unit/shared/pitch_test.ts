// MIDI numbers, frequencies and names of shared/music/pitch.ts.
import { assertAlmostEquals, assertEquals } from "jsr:@std/assert@^1.0.17";
import { hzOf, midiOf, noteName, noteOf } from "../../../src/shared/music/pitch.ts";

Deno.test("A4 is 440 Hz, and a frequency goes back to its MIDI number", () => {
    assertEquals(hzOf(69), 440);
    assertAlmostEquals(hzOf(40), 82.407, 1e-3);
    assertEquals(hzOf(69, 432), 432);
    assertAlmostEquals(midiOf(hzOf(52.3)), 52.3, 1e-9);
    assertAlmostEquals(midiOf(432, 432), 69, 1e-9);
});

Deno.test("names go to the nearest note, with sharps", () => {
    assertEquals(noteOf(60), { name: "C", octave: 4 });
    assertEquals(noteOf(60.6), { name: "C#", octave: 4 });
    assertEquals(noteName(40), "E2");
    assertEquals(noteName(23), "B0");
    assertEquals(noteName(-1), "B-2");
});
