// CA-R78: the lyrics of Beginner mode as a karaoke, in the order the song is played.
import { assertEquals } from "jsr:@std/assert@^1.0.17";
import { readBarMap } from "../../src/features/player/bar-map.ts";
import { buildKaraoke, linesAround, sungAt } from "../../src/features/beginner/beginner-lyrics.ts";

// With this class alphaTab takes Deno for a browser and fails while loading.
delete (globalThis as { Window?: unknown }).Window;
const { importer, midi: midiModule, Settings } = await import("npm:@coderline/alphatab@1.8.4");

function load(voice: string, lyrics: string) {
    const settings = new Settings();
    const score = importer.ScoreLoader.loadAlphaTex(
        [
            '\\track "Guitarra" {instrument 25} \\staff{tabs} \\tuning (e4 b3 g3 d3 a2 e2)',
            voice.replace(/e4/g, "0.1"),
            `\\track "Voz" {instrument 53} \\staff{score} \\lyrics "${lyrics}"`,
            voice,
        ].join("\n"),
        settings,
    );
    const generator = new midiModule.MidiFileGenerator(score, settings, new midiModule.AlphaSynthMidiFileHandler(new midiModule.MidiFile()));
    generator.generate();
    return { tracks: score.tracks, map: readBarMap({ tickCache: generator.tickLookup as never }) };
}

const texts = (lines: ReturnType<typeof buildKaraoke>) => lines.map(({ syllables }) => syllables.map(({ text }) => text).join(""));

Deno.test("CA-R78 the words join their syllables, from whichever track sings", () => {
    const { tracks, map } = load("e4.4 e4.4 e4.4 e4.4 | e4.4 e4.4 e4.4 e4.4", "uno dos tres cua- tro cin- co seis");
    const lines = buildKaraoke(tracks, map);
    assertEquals(texts(lines), ["uno dos tres cuatro cinco seis"]);
    assertEquals(lines[0].syllables.map(({ tick, end }) => [tick, end]).slice(0, 2), [[0, 960], [960, 1920]]);
});

Deno.test("CA-R78 a silence starts another line, and the next one is told while it comes", () => {
    const { tracks, map } = load("e4.4 e4.4 r.2 | r.1 | e4.4 e4.4 r.2", "hola mundo otra vez");
    const lines = buildKaraoke(tracks, map);
    assertEquals(texts(lines), ["hola mundo", "otra vez"]);
    assertEquals(linesAround(lines, 0), { current: 0, next: 1 });
    // After the first line, the second one is sung
    assertEquals(linesAround(lines, 3 * 960 + 1).current, 1);
    assertEquals(linesAround(lines, 20000), { current: -1, next: -1 });
});

Deno.test("CA-R78 a repeat sings again", () => {
    const { tracks, map } = load("\\ro \\rc 2 e4.4 e4.4 r.2", "la la");
    assertEquals(texts(buildKaraoke(tracks, map)), ["la la", "la la"]);
});

Deno.test("CA-R78 how far the line is sung goes through each syllable", () => {
    const { tracks, map } = load("e4.4 e4.4 e4.4 e4.4", "a b c d");
    const [line] = buildKaraoke(tracks, map);
    assertEquals(sungAt(line, -1), 0);
    assertEquals(sungAt(line, 480), 0.5);
    assertEquals(sungAt(line, 960 * 2 + 480), 2.5);
    assertEquals(sungAt(line, 99999), 4);
});

Deno.test("CA-R78 no lyrics, no karaoke", () => {
    const { tracks, map } = load("e4.4 e4.4", "");
    assertEquals(buildKaraoke(tracks, map), []);
});
