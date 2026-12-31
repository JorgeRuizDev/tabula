// The lyrics of the voice over the track that is read.
import { assertEquals } from "jsr:@std/assert@^1.0.17";
import { placeLyrics, spread } from "../../src/features/player/lyrics.ts";

// With this class alphaTab takes Deno for a browser and fails while loading.
delete (globalThis as { Window?: unknown }).Window;
const { importer, Settings } = await import("@coderline/alphatab");

const { tracks } = importer.ScoreLoader.loadAlphaTex(
    [
        '\\track "Guitarra" {instrument 25} \\staff{tabs} \\tuning (e4 b3 g3 d3 a2 e2)',
        "3.3.4 3.3.4 3.3.2 | 3.3.1",
        '\\track "Voz" {instrument 53} \\staff{score} \\lyrics "uno dos tres cua- tro cin- co seis"',
        "e4.4 e4.4 e4.4 e4.4 | e4.4 e4.4 e4.4 e4.4",
    ].join("\n"),
    new Settings(),
);
const read = (shown: number[]) =>
    [...placeLyrics(shown.map((i) => tracks[i]), tracks)].map((
        [beat, syllables],
    ) => [beat.voice.bar.staff.track.index, beat.voice.bar.index, beat.index, ...syllables.map(({ text, at }) => `${text}@${at}`)]);

Deno.test("each syllable goes over the note that sounds when it is sung", () => {
    assertEquals(read([0]), [
        [0, 0, 0, "uno@0"],
        [0, 0, 1, "dos@0"],
        [0, 0, 2, "tres@0", "cua-@0.5"],
        [0, 1, 0, "tro@0", "cin-@0.25", "co@0.5", "seis@0.75"],
    ]);
});

Deno.test("a track that has its own lyrics keeps them, and they are not repeated in the others", () => {
    assertEquals(read([1]).length, 8);
    assertEquals(read([0, 1]).map(([track]) => track), Array(8).fill(1));
    assertEquals([...placeLyrics([tracks[0]], [tracks[0]])], []);
});

Deno.test("syllables that would touch move only what they need", () => {
    const items = (middles: number[]) => middles.map((middle) => ({ middle, width: 20 }));
    assertEquals(spread(items([20, 100, 180]), 0, 200), [20, 100, 180]);
    // Two at almost the same time
    assertEquals(spread(items([50, 51, 150]), 0, 200), [50, 79, 150]);
    // At the end of the bar the ones before give way
    assertEquals(spread(items([20, 180, 185]), 0, 200), [20, 161, 190]);
    assertEquals(spread(items([5]), 0, 200), [10]);
});
