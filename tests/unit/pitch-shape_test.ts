// A measured note drawn as a few points and a vibrato, and its curve made again from them.
import { assert, assertAlmostEquals, assertEquals } from "jsr:@std/assert@^1.0.17";
import { CURVE_MS, type MeasuredNote } from "../../src/features/pitch/expression.ts";
import { manifest } from "../../src/features/library/gpc.ts";
import {
    addKey,
    applyShape,
    cleanCurve,
    estimateShape,
    estimateVibrato,
    keysAt,
    moveKey,
    rejectedPoints,
    removeKey,
    renderShape,
    type Shape,
    shapeAt,
    shapeOf,
    tidyKeys,
    withVibrato,
} from "../../src/features/pitch/pitch-shape.ts";

function note(curve: (number | null)[], extra: Partial<MeasuredNote> = {}): MeasuredNote {
    return {
        bar: 3,
        tick: 960,
        string: 2,
        midi: 64,
        late: 12,
        pace: 0.8,
        curve,
        start: curve.find((v) => v !== null) ?? 0,
        peak: Math.max(...curve.filter((v): v is number => v !== null)),
        end: curve.findLast((v) => v !== null) ?? 0,
        confidence: 0.8,
        flags: [],
        durationMs: curve.length * CURVE_MS,
        ...extra,
    };
}

/** A full bend in 240 ms after 160 ms, held with a vibrato, then let go */
function bentCurve(): number[] {
    const shape: Shape = { keys: [[0, 0], [160, 0], [400, 200], [1200, 200], [1360, 0], [1600, 0]], vibrato: { from: 500, to: 1200, hz: 6, cents: 25 } };
    return renderShape(shape, 1600);
}

Deno.test("cleanCurve folds a wrong octave and drops a lonely spike", () => {
    const curve: (number | null)[] = [0, 2, 1, 1201, 3, 2, 0, 450, 1, 2, 0];
    const clean = cleanCurve(curve);
    assertEquals(clean[3], 1);
    assertEquals(clean[7] !== null && Math.abs(clean[7]) < 10, true);
    assertEquals(rejectedPoints(curve), [3, 7]);
});

Deno.test("cleanCurve fills short holes but not long silences", () => {
    const short = cleanCurve([0, 10, null, null, 40, 50]);
    assertEquals(short, [0, 10, 20, 30, 40, 50]);
    const long = cleanCurve([0, 0, null, null, null, null, null, null, null, 0]);
    assertEquals(long.slice(2, 9).every((v) => v === null), true);
    // Nothing before the first reading is made up
    assertEquals(cleanCurve([null, null, 5, 5])[0], null);
});

Deno.test("tidyKeys keeps the ends and the order", () => {
    assertEquals(tidyKeys([[500, 100], [30, 5], [40, 7]], 1000), [[0, 5], [500, 100], [1000, 100]]);
    assertEquals(tidyKeys([], 400), [[0, 0], [400, 0]]);
});

Deno.test("the line between keys has no corners and no jumps", () => {
    const keys = tidyKeys([[0, 0], [100, 0], [300, 200], [600, 200]], 600);
    assertEquals(keysAt(keys, 200), 100);
    const curve = renderShape({ keys, vibrato: { from: 300, to: 600, hz: 6, cents: 30 } }, 600);
    for (let i = 1; i < curve.length; i++) {
        assert(Math.abs(curve[i] - curve[i - 1]) <= 40, `jump at ${i}`);
    }
    // The vibrato fades in: no step where it starts
    assertAlmostEquals(shapeAt({ keys, vibrato: { from: 300, to: 600, hz: 6, cents: 30 } }, 300), 200, 0.01);
});

Deno.test("estimateVibrato finds its speed and width", () => {
    const curve = Array.from({ length: 60 }, (_, i) => Math.round(100 + 20 * Math.sin((i * CURVE_MS / 1000) * 5.5 * 2 * Math.PI)));
    const found = estimateVibrato(curve, () => 100, 0, 1200)!;
    assertAlmostEquals(found.hz, 5.5, 0.6);
    assertAlmostEquals(found.cents, 20, 3);
    assertEquals(estimateVibrato(curve.map(() => 100), () => 100, 0, 1200), null);
});

Deno.test("estimateShape finds the bend, the release and the vibrato through bad readings", () => {
    const curve: (number | null)[] = bentCurve();
    curve[30] = 1400;
    curve[31] = null;
    curve[45] = -500;
    const shape = estimateShape(note(curve, { vibrato: { from: 500, hz: 6, cents: 25 } }));
    const [bendFrom, bendTo] = [shape.keys[1][0], shape.keys[2][0]];
    assert(bendFrom >= 120 && bendFrom <= 260, `bend from ${bendFrom}`);
    assert(bendTo >= 300 && bendTo <= 460, `bend to ${bendTo}`);
    assertAlmostEquals(shape.keys[2][1], 200, 20);
    assertEquals(shape.keys.at(-1)![1] < 30, true);
    assertAlmostEquals(shape.vibrato!.hz, 6, 1);
    assertAlmostEquals(shape.vibrato!.cents, 25, 8);
    const made = renderShape(shape, 1600);
    for (let i = 1; i < made.length; i++) {
        assert(Math.abs(made[i] - made[i - 1]) <= 60, `jump at ${i}`);
    }
});

Deno.test("estimateShape of a steady note stays steady", () => {
    const curve = Array.from({ length: 40 }, (_, i) => (i % 2 ? 3 : -2));
    const shape = estimateShape(note(curve));
    assertEquals(shape.keys.length, 2);
    assertEquals(shape.vibrato, undefined);
});

Deno.test("shapeOf reads what was kept", () => {
    const shape = shapeOf(note(bentCurve(), { start: 0, peak: 200, end: 0, bend: [160, 400], release: [1200, 1360], vibrato: { from: 500, hz: 6, cents: 25 } }));
    assertEquals(shape.keys, [[0, 0], [160, 0], [400, 200], [1200, 200], [1360, 0], [1600, 0]]);
    assertEquals(shape.vibrato, { from: 500, to: 1200, hz: 6, cents: 25 });
});

Deno.test("applyShape keeps a note that the project accepts", () => {
    const measured = note(bentCurve(), { estimated: [[2, 4]], flags: ["uncertain"], tremolo: { hz: 8, db: 3 } });
    const shape: Shape = { keys: [[0, 0], [150, 0], [420, 190], [1100, 190], [1300, 0], [1600, 0]], vibrato: { from: 500, to: 1100, hz: 6.04, cents: 20.4 }, tremolo: { hz: 8, db: 3 } };
    const edited = applyShape(measured, shape);
    assertEquals([edited.start, edited.peak, edited.end], [0, 190, 0]);
    assertEquals(edited.bend, [150, 420]);
    assertEquals(edited.release, [1100, 1300]);
    assertEquals(edited.vibrato, { from: 500, to: 1100, hz: 6, cents: 20 });
    assertEquals(edited.tremolo, { hz: 8, db: 3 });
    assertEquals(edited.estimated, undefined);
    assertEquals(edited.flags, ["edited"]);
    assertEquals(edited.curve.length, 80);
    assert(edited.curve.every(Number.isInteger));
    // Read again, it is the same shape
    assertEquals(shapeOf(edited).keys, shape.keys);
});

Deno.test("keys move between their neighbours", () => {
    const shape: Shape = { keys: [[0, 0], [200, 0], [400, 200], [800, 200]] };
    assertEquals(moveKey(shape, 2, 100, 250, 800).keys[2], [220, 250]);
    assertEquals(moveKey(shape, 0, 300, 30, 800).keys[0], [0, 30]);
    const added = addKey(shape, 300);
    assertEquals(added.index, 2);
    assertEquals(added.shape.keys[2], [300, 100]);
    assertEquals(removeKey(added.shape, 2).keys, shape.keys);
    assertEquals(removeKey(shape, 0), shape);
});

Deno.test("withVibrato keeps it inside the note", () => {
    const shape: Shape = { keys: [[0, 0], [800, 0]] };
    const vibrato = withVibrato(shape, { hz: 40, cents: 500 }, 800).vibrato!;
    assertEquals([vibrato.hz, vibrato.cents, vibrato.to], [12, 200, 800]);
    assertEquals(withVibrato({ ...shape, vibrato }, null, 800).vibrato, undefined);
});

Deno.test("a cleaned note is saved in the project like a measured one", () => {
    const curve: (number | null)[] = bentCurve();
    curve[20] = 1500;
    curve[50] = null;
    const measured = note(curve, { estimated: [[49, 51]], vibrato: { from: 500, hz: 6, cents: 25 }, flags: ["uncertain", "unison"] });
    const cleaned = applyShape(measured, estimateShape(measured));
    const song = {
        version: 1,
        title: "Patio",
        artist: "",
        folder: ["Prueba"],
        score: { key: crypto.randomUUID(), filename: "a.gp", size: 5 },
        media: [],
        youtube: [],
        cues: [],
        practice: { expression: [{ track: 0, source: "youtube-M7lc1UVf-VE", notes: [cleaned] }] },
    };
    assertEquals(manifest.parse(song).practice.expression![0].notes[0], cleaned);
    assertEquals(cleaned.flags, ["unison", "edited"]);
});

Deno.test("a vibrato after the release goes on to the end", () => {
    const shape = shapeOf(note(bentCurve(), { bend: [160, 400], release: [600, 760], vibrato: { from: 900, hz: 6, cents: 20 } }));
    assertEquals([shape.vibrato!.from, shape.vibrato!.to], [900, 1600]);
});

Deno.test("points drawn by hand come back as they were", () => {
    const shape: Shape = { keys: [[0, 0], [100, 0], [300, 257], [500, 120], [700, 200], [1000, 30], [1600, 30]], vibrato: { from: 700, to: 1000, hz: 5, cents: 10 } };
    const edited = applyShape(note(bentCurve()), shape);
    assertEquals(shapeOf(edited), shape);
    assertEquals(edited.keys, shape.keys);
});
