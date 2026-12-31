// The tiles over the bar: where each one goes, and where it can be dropped.
import { assert, assertEquals } from "jsr:@std/assert@^1.0.17";
import { closestSlot, defaultLayout, leftOf, loadLayout, place, readLayout, saveLayout, slots, type TileLayout } from "../../src/features/rehearsal/tile-layout.ts";

const video = { width: 356, height: 214 };
const strum = { width: 500, height: 140 };
const pitch = { width: 480, height: 300 };
const chord = { width: 160, height: 190 };

Deno.test("CA-R68 the video stands at the edge and the guide beside it, both on the bar", () => {
    const { tiles, corners } = place(defaultLayout("right"), { video, strum }, 1440);
    assertEquals(tiles.video, { side: "right", x: 0, y: 0, ...video });
    assertEquals(tiles.strum, { side: "right", x: 356, y: 0, ...strum });
    assertEquals(corners.right, { width: 856, height: 214 });
    assertEquals(corners.left, { width: 0, height: 0 });
    // The pitch line over the strumming guide, the chord beside them
    const all = place(defaultLayout("right"), { video, strum, pitch, chord }, 1440).tiles;
    assertEquals([all.pitch!.x, all.pitch!.y], [356, 140]);
    assertEquals([all.chord!.x, all.chord!.y], [856, 0]);
});

Deno.test("CA-R68 where the columns do not fit, the corner piles them, and then one corner takes all", () => {
    const narrow = place(defaultLayout("right"), { video, strum }, 390).tiles;
    assertEquals([narrow.video!.y, narrow.strum!.y, narrow.strum!.x], [0, 214, 0]);
    const both: TileLayout = { left: [["strum"]], right: [["video"]] };
    // Side by side in 1000 pixels, but not in 700
    assertEquals(place(both, { video, strum }, 1000).tiles.strum!.side, "left");
    const piled = place(both, { video, strum }, 700).tiles;
    assertEquals(piled.strum!.side, piled.video!.side);
    assertEquals(piled.strum!.y + piled.video!.y, 214);
});

Deno.test("hidden tiles keep their place and take no room", () => {
    const { tiles, corners } = place(defaultLayout("left"), { strum }, 1440);
    assertEquals(tiles.strum, { side: "left", x: 0, y: 0, ...strum });
    assertEquals(tiles.video, undefined);
    assertEquals(corners.left.width, 500);
});

Deno.test("notices go between the corners, or over the lower one", () => {
    const wide = place({ left: [["pitch"]], right: [["video"]] }, { video, pitch }, 1440);
    assertEquals(wide.notices, { left: 496, bottom: 16, side: "left" });
    assertEquals(wide.center, 20);
    const full = place({ left: [["pitch"]], right: [["video"], ["strum"]] }, { video, pitch, strum }, 1400);
    assertEquals(full.notices.bottom, 214 + 16);
    assert(full.center > 214);
});

Deno.test("a tile can be dropped in each column, over or under each tile, or in a column of its own", () => {
    const layout: TileLayout = { left: [], right: [["video"], ["strum"]] };
    const all = slots(layout, "strum");
    // Left: a column. Right: a column before or after the video, or over or under it.
    assertEquals(all.length, 1 + 2 + 2);
    assert(all.some((one) => JSON.stringify(one) === JSON.stringify({ left: [["strum"]], right: [["video"]] })));
    assert(all.some((one) => JSON.stringify(one) === JSON.stringify({ left: [], right: [["video", "strum"]] })));
    for (const one of all) {
        assertEquals(one.left.flat().length + one.right.flat().length, 2);
    }
});

Deno.test("dragging a tile to a corner lands it there, the box where it would go", () => {
    const layout = defaultLayout("right");
    const sizes = { video, strum };
    // To the lower left corner
    const left = closestSlot(layout, "strum", sizes, 1440, { x: 200, y: 60 })!;
    assertEquals(left.layout.left, [["strum"]]);
    assertEquals(leftOf(left.placed, 1440), 0);
    // Over the video
    const over = closestSlot(layout, "strum", sizes, 1440, { x: 1200, y: 290 })!;
    assertEquals(over.layout.right[0], ["video", "strum"]);
    assertEquals(over.placed.y, 214);
});

Deno.test("a saved layout keeps each tile once, and the missing ones go where they usually do", () => {
    assertEquals(readLayout(null, "left"), defaultLayout("left"));
    const read = readLayout({ left: [["pitch", "pitch", "nothing"]], right: [["video"]] });
    assertEquals(read.left, [["pitch"]]);
    assertEquals(read.right, [["video"], ["strum"], ["chord"]]);
    const stored = new Map<string, string>();
    const storage = { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => void stored.set(key, value) };
    saveLayout(read, storage);
    assertEquals(loadLayout("right", storage), read);
    stored.set("tileLayout", "{");
    assertEquals(loadLayout("right", storage), defaultLayout("right"));
});
