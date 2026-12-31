// What can be tapped to align a video, read from scores (R54).
import { assertEquals } from "jsr:@std/assert@^1.0.17";
import { BarMap } from "../../src/features/player/bar-map.ts";

// With this class alphaTab takes Deno for a browser and fails while loading.
delete (globalThis as { Window?: unknown }).Window;
const { exporter, importer, Settings } = await import("@coderline/alphatab");
const { tapSources, ticksOf } = await import("../../src/features/sync/tap-source.ts");
const { takeOf } = await import("../../src/features/sync/tap-sync.ts");

const settings = new Settings();
const written = importer.ScoreLoader.loadAlphaTex(
    `\\tempo 120
\\track "Riff" {instrument 30} \\staff{tabs} \\tuning (e4 b3 g3 d3 a2 e2)
r.8 3.3.8 5.3.4 -.3.4 3.3.8 5.3.8 | 3.3.32 5.3.32 3.3.16 5.3.8 r.4 r.2
\\track "Kit" {instrument percussion} \\staff{score} \\articulation defaults
(KickHit HiHatClosed).4 (SnareHit HiHatClosed).4 KickHit.8 KickHit.8 SnareHit.4 | HiHatClosed.4 SnareHit.4 r.2`,
    settings,
);
// Through Guitar Pro, as an imported file
const { tracks } = importer.ScoreLoader.loadScoreFromBytes(new exporter.Gp7Exporter().export(written, settings), settings);
/** Both bars, twice */
const map = new BarMap([0, 1, 0, 1].map((index, i) => ({ index, start: i * 3840, end: (i + 1) * 3840, numerator: 4, denominator: 4, tempos: [] })));

Deno.test("The beat, the parts of the drums and the notes of each track can be tapped", () => {
    assertEquals(tapSources(tracks).map(({ name }) => name), ["The beat", "Kit · snare", "Kit · kick", "Kit · kick and snare", "Riff · notes"]);
});

Deno.test("The snare and the kick are told apart, in each pass", () => {
    const snare = [960, 2880, 3840 + 960];
    assertEquals(ticksOf("snare:1", tracks, map), [...snare, ...snare.map((tick) => tick + 7680)]);
    assertEquals(ticksOf("kick:1", tracks, map).slice(0, 3), [0, 1920, 2400]);
    assertEquals(ticksOf("kit:1", tracks, map).slice(0, 5), [0, 960, 1920, 2400, 2880]);
});

Deno.test("A riff leaves out the tied notes and the ones nobody can tap", () => {
    // The second bar starts with 32nds
    assertEquals(ticksOf("notes:0", tracks, map).slice(0, 6), [480, 960, 2880, 3360, 3840, 3840 + 240]);
});

Deno.test("A song is aligned with its snare", () => {
    const ticks = ticksOf("snare:1", tracks, map);
    const [mark] = takeOf(map, ticks, 0, ticks.map((tick) => 3000 + tick / 1.92), 1).marks;
    assertEquals(mark, { bar: 0, pass: 0, position: 0.25, ms: 3500 });
});
