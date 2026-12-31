// CA-R78: what comes along the neck of Beginner mode, against the score and what Listen judges.
import { assertEquals } from "jsr:@std/assert@^1.0.17";
import { readBarMap } from "../../src/features/player/bar-map.ts";
import { buildLane, chordsAround, type LaneChord, type LaneNote } from "../../src/features/beginner/beginner-lane.ts";
import { placeTargets } from "../../src/features/listen/listen-targets.ts";
import type { StrumBook } from "../../src/features/strum/strum.ts";

// With this class alphaTab takes Deno for a browser and fails while loading.
delete (globalThis as { Window?: unknown }).Window;
const { importer, midi: midiModule, Settings } = await import("npm:@coderline/alphatab@1.8.4");

const GUITAR = "\\tuning (e4 b3 g3 d3 a2 e2)";
const EMPTY: StrumBook = { patterns: [], assignments: [] };

function load(tex: string) {
    const settings = new Settings();
    const score = importer.ScoreLoader.loadAlphaTex(`\\track "T" \\staff{tabs} ${GUITAR} ${tex}`, settings);
    const generator = new midiModule.MidiFileGenerator(score, settings, new midiModule.AlphaSynthMidiFileHandler(new midiModule.MidiFile()));
    generator.generate();
    return { track: score.tracks[0], map: readBarMap({ tickCache: generator.tickLookup as never }) };
}

const notes = (lane: ReturnType<typeof buildLane>) => lane.events.filter((event): event is LaneNote => event.kind === "note");
const chords = (lane: ReturnType<typeof buildLane>) => lane.events.filter((event): event is LaneChord => event.kind === "chord");

Deno.test("CA-R78 single notes on their strings, from the highest one, with their frets", () => {
    const { track, map } = load("0.1.4 3.2.4 5.6.4 r.4");
    const lane = buildLane(track, map, EMPTY);
    assertEquals(lane.strings, 6);
    assertEquals(notes(lane).map(({ tick, string, fret, duration }) => [tick, string, fret, duration]), [[0, 0, 0, 960], [960, 1, 3, 960], [1920, 5, 5, 960]]);
});

Deno.test("CA-R78 a repeat comes twice, and the keys are those that Listen judges", () => {
    const { track, map } = load("\\ro \\rc 2 0.1.4 3.2.4 5.6.2 | 2.3.1");
    const lane = buildLane(track, map, EMPTY);
    assertEquals(notes(lane).length, 7);
    assertEquals(notes(lane).map(({ key }) => key), placeTargets(track, map).map(({ key }) => key));
});

Deno.test("CA-R78 hammer-on, pull-off and slide come from the previous note; a tie makes the note longer", () => {
    const { track, map } = load("5.3{h}.4 7.3{h}.4 5.3{sl}.4 7.3.4 | 3.2.2 -.2.2");
    const lane = buildLane(track, map, EMPTY);
    assertEquals(notes(lane).map(({ technique }) => technique), [null, "H", "P", "slide", null]);
    assertEquals(notes(lane).at(-1)!.duration, 3840);
});

Deno.test("CA-R78 strummed bars come as chords with their strokes, and the name only once", () => {
    const { track, map } = load(`(0.1 1.2 0.3 2.4 3.5).4{ch "C"} (0.1 1.2 0.3 2.4 3.5).8 (0.1 1.2 0.3 2.4 3.5).8 r.2 | 0.1.4 r.4 r.2`);
    const lane = buildLane(track, map, EMPTY);
    assertEquals(chords(lane).map(({ tick, stroke, isNew }) => [tick, stroke, isNew]), [[0, "down", true], [960, "down", false], [1440, "up", false]]);
    assertEquals(chords(lane)[0].fingering.name, "C");
    assertEquals(chords(lane).map(({ key }) => key), placeTargets(track, map).slice(0, 3).map(({ key }) => key));
    assertEquals(notes(lane).length, 1);
    assertEquals(chordsAround(lane, 1000).current?.fingering.name, "C");
    assertEquals(chordsAround(lane, 3840).current, null);
});

Deno.test("CA-R78 a bar with a pattern is strummed, with the strokes of the pattern", () => {
    const { track, map } = load("0.1.1");
    const book: StrumBook = {
        patterns: [{ id: "p", name: "P", numerator: 4, denominator: 4, division: 4, strokes: ["down", "none", "up", "muted"] }],
        assignments: [{ track: 0, bar: 0, pattern: "p", status: "ok" }],
    };
    const lane = buildLane(track, map, book);
    assertEquals(chords(lane).map(({ tick, stroke }) => [tick, stroke]), [[0, "down"], [1920, "up"], [2880, "muted"]]);
});

Deno.test("CA-R78 a drum track has no strings to show", () => {
    const { track, map } = load("0.1.4 0.1.4 0.1.2");
    track.staves[0].isPercussion = true;
    assertEquals(buildLane(track, map, EMPTY).strings, 0);
});
