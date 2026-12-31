// The usual positions have the notes of their chord.
import { assert, assertEquals } from "jsr:@std/assert@^1.0.17";
import { fitsName, usualShape } from "../../src/features/player/chord-shapes.ts";

const guitar = [64, 59, 55, 50, 45, 40];
const written = (name: string, tuning = guitar) => usualShape(name, tuning)?.map((fret) => fret ?? "x").reverse().join(" ");

Deno.test("CA-R75 the usual position of each chord", () => {
    assertEquals(written("Am"), "x 0 2 2 1 0");
    assertEquals(written("Fmaj7"), "x x 3 2 1 0");
    assertEquals(written("F"), "1 3 3 2 1 1");
    assertEquals(written("C#m7b5"), written("D♭Ø"));
    assertEquals(written("Bm"), "x 2 4 4 3 2");
    assertEquals(written("D/F#"), "2 0 0 2 3 2");
    // Half a tone down the hand does the same
    assertEquals(written("Am", guitar.map((note) => note - 1)), "x 0 2 2 1 0");
    // What is not known is not guessed
    for (const name of ["", "N.C.", "C13#11", "F/B", "H7"]) {
        assertEquals(usualShape(name, guitar), null);
    }
    assertEquals(usualShape("Am", [43, 38, 33, 28]), null);
});

Deno.test("CA-R75 every position has only notes of its chord, with its root, and can be reached", () => {
    let count = 0;
    for (const root of ["C", "C#", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]) {
        for (const kind of ["", "m", "5", "7", "maj7", "m7", "6", "m6", "9", "add9", "sus2", "sus4", "7sus4", "dim", "dim7", "m7b5", "aug"]) {
            const shape = usualShape(root + kind, guitar);
            assert(shape && fitsName(root + kind, shape, guitar), `${root}${kind}: ${shape}`);
            const pressed = shape.filter((fret) => fret);
            assert(Math.max(...pressed as number[]) - Math.min(...pressed as number[]) <= 4, `${root}${kind}: ${shape}`);
            // The third tells major from minor
            const notes = new Set(shape.flatMap((fret, i) => fret === null ? [] : [(guitar[i] + fret) % 12]));
            assert(notes.size >= (kind === "5" ? 2 : 3), `${root}${kind}: ${shape}`);
            count++;
        }
    }
    for (const name of ["C/E", "C/G", "D/F#", "D/A", "G/B", "Am/G", "Am/E", "Dsus2/A"]) {
        assert(fitsName(name, usualShape(name, guitar)!, guitar), name);
    }
    assertEquals(count, 13 * 17);
});

Deno.test("CA-R75 the diagram that some files repeat does not fit the names", () => {
    const filler = [3, 1, 2, 2, 0, -1];
    assertEquals(["Am", "Fmaj7", "C", "G", "Am7"].filter((name) => fitsName(name, filler, guitar)), ["Am7"]);
});
