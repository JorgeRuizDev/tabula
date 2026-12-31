import { assert, assertAlmostEquals, assertEquals } from "jsr:@std/assert@^1.0.17";
import { bentPitch, isDrawn, shakenPitch } from "../../src/audio/finger-pitch.ts";

Deno.test("A bend gets there soon and stays, however long the note is", () => {
    const bend = [{ at: 1000, length: 900, from: 0, to: 2 }];
    assertEquals(bentPitch(bend, 1000), 0);
    assertAlmostEquals(bentPitch(bend, 1260), 2, 0.01);
    assertEquals(bentPitch(bend, 1900), 2);
    // Without time for that, it takes what there is
    assertAlmostEquals(bentPitch([{ at: 0, length: 80, from: 0, to: 2 }], 80), 2);
    // A bend that was already there waits for its release
    const release = [{ at: 0, length: 400, from: 2, to: 2 }, { at: 400, length: 400, from: 2, to: 0 }];
    assertEquals([bentPitch(release, 300), bentPitch(release, 800)], [2, 0]);
});

Deno.test("A curve that goes the same way in several points is left as it is", () => {
    const part = { length: 50 };
    assert(isDrawn([{ ...part, at: 0, from: 0, to: 0.5 }, { ...part, at: 50, from: 0.5, to: 2 }]));
    assert(!isDrawn([{ ...part, at: 0, from: 0, to: 2 }, { ...part, at: 50, from: 2, to: 0 }]));
});

Deno.test("Vibrato lets the note sound first, and only pushes the string", () => {
    const shake = { base: 0, depth: 0.4, goesOn: false, seed: 3 };
    assertEquals(shakenPitch(shake, 50), 0);
    const pitches = Array.from({ length: 200 }, (_, i) => shakenPitch(shake, i * 10));
    assert(Math.min(...pitches) >= 0 && Math.max(...pitches) > 0.35 && Math.max(...pitches) < 0.5);
    assert(Math.max(...pitches.slice(0, 25)) < Math.max(...pitches.slice(60)) / 2);
    // From the top of a bend it falls
    assert(Math.min(...pitches.map((_, i) => shakenPitch({ ...shake, base: 2 }, i * 10))) < 1.7);
});
