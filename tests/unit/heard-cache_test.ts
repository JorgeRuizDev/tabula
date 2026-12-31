// What was heard of a video is kept, so that listening again does not play it.
import { assert, assertAlmostEquals, assertEquals } from "jsr:@std/assert@^1.0.17";
import { clearHeard, heardBytes, HeardStore } from "../../src/features/sync/heard-cache.ts";

const RATE = 1000;

Deno.test("a piece heard before is given again, also a part of it, and can be cleared", async () => {
    await clearHeard();
    const store = await HeardStore.open("youtube-abc", RATE);
    assertEquals(await store.get(10, 2), null);
    const left = Float32Array.from({ length: 4000 }, (_, i) => Math.sin(i / 10) * 0.5);
    const right = left.map((x) => x / 2);
    await store.put({ time: 10, pcm: left.map((x, i) => (x + right[i]) / 2), sides: [left, right] });

    // Another visit finds it
    const again = await HeardStore.open("youtube-abc", RATE);
    assertEquals(again.ranges, [{ from: 10, to: 14 }]);
    assert(again.has(11, 2));
    assert(!again.has(13, 2));
    const part = (await again.get(11, 2))!;
    assertEquals([part.time, part.pcm.length, part.sides.length], [11, 2000, 2]);
    assertAlmostEquals(part.sides[0][5], left[1005], 1e-4);
    assertAlmostEquals(part.pcm[5], (left[1005] + right[1005]) / 2, 1e-4);

    // Another video or another rate are apart
    assertEquals((await HeardStore.open("youtube-other", RATE)).ranges, []);
    assertEquals((await HeardStore.open("youtube-abc", 2000)).ranges, []);

    const bytes = await heardBytes();
    assert(bytes > 0 && bytes <= 4000 * 2 * 2);
    if (typeof CompressionStream !== "undefined" && typeof DecompressionStream !== "undefined") {
        assert(bytes < 4000 * 2 * 2);
    }
    await clearHeard();
    assertEquals(await heardBytes(), 0);
    assertEquals((await HeardStore.open("youtube-abc", RATE)).ranges, []);
});

Deno.test("the cache reads old PCM and preserves samples across full-scale jumps", async () => {
    await clearHeard();
    const cache = await caches.open("tabula-heard");
    const origin = typeof location === "undefined" ? "http://heard.local" : location.origin;
    await cache.put(`${origin}/heard/audio-old/1000/0-2-1`, new Response(new Int16Array([-32767, 32767])));
    const legacy = await HeardStore.open("audio-old", RATE);
    assertEquals((await legacy.get(0, 0.002))!.pcm, new Float32Array([-1, 1]));
    const pcm = Float32Array.from({ length: 1000 }, (_, i) => i % 2 ? 1 : -1);
    await legacy.put({ time: 1, pcm, sides: [] });
    assertEquals((await legacy.get(1, 1))!.pcm, pcm);
    await clearHeard();
});

Deno.test("a mono piece stays mono", async () => {
    await clearHeard();
    const store = await HeardStore.open("audio-1", RATE);
    const pcm = new Float32Array(500).fill(0.25);
    const saving = store.put({ time: 0, pcm, sides: [] });
    structuredClone(pcm, { transfer: [pcm.buffer] });
    await saving;
    const piece = (await store.get(0, 0.5))!;
    assertEquals(piece.sides, []);
    assertAlmostEquals(piece.pcm[0], 0.25, 1e-4);
    await clearHeard();
});
