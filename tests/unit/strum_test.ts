// Strumming guide: what it reads from a score, what it guesses and what the musician assigns.
import { assertEquals, assertThrows } from "jsr:@std/assert@^1.0.17";
import { assign, countOf, divisionsFor, guess, guideFor, newPattern, parseBars, parsePattern, patternFor, patternText, removePattern, type StrumBook } from "../../src/features/strum/strum.ts";

// With this class alphaTab takes Deno for a browser and fails while loading.
delete (globalThis as { Window?: unknown }).Window;
const { exporter, importer, model, Settings } = await import("@coderline/alphatab");
const { readTextChords } = await import("../../src/features/player/chord-marks.ts");
const { readAttacks, readFingering } = await import("../../src/features/strum/strum-score.ts");

const four = { numerator: 4, denominator: 4 };
const ARROWS = { down: "↓", up: "↑", none: "·", muted: "×" };
const show = (bar: ReturnType<typeof guess>) => bar.steps.map(({ stroke }) => ARROWS[stroke]).join(" ");

/** Through Guitar Pro, as an imported file */
function track(bars: string) {
    const settings = new Settings();
    const score = importer.ScoreLoader.loadAlphaTex(`\\track "Guitarra" {instrument 25} \\staff{tabs} \\tuning (e4 b3 g3 d3 a2 e2) ${bars}`, settings);
    return importer.ScoreLoader.loadScoreFromBytes(new exporter.Gp7Exporter().export(score, settings), settings).tracks[0];
}

Deno.test("CA-R69 beats: each bar starts down and the hand keeps moving", () => {
    const eighths = Array(8).fill("3.3.8").join(" ");
    const sixteenths = Array(16).fill("3.3.16").join(" ");
    const guitar = track(`\\ts 4 4 3.3.2 3.3.4 3.3.4 | ${eighths} | ${sixteenths} | (3.3 2.4).4 r.4 -.4 3.3.4`);
    assertEquals(show(guess(readAttacks(guitar, 0), four)), "↓ · ↓ ↑");
    assertEquals(show(guess(readAttacks(guitar, 1), four)), "↓ ↑ ↓ ↑ ↓ ↑ ↓ ↑");
    assertEquals(show(guess(readAttacks(guitar, 2), four)), Array(8).fill("↓ ↑").join(" "));
    assertEquals(readAttacks(guitar, 3).map(({ tick }) => tick), [0, 2880]);
});

Deno.test("CA-R69 Guitar Pro: what is written goes first and does not change the rest", () => {
    const guitar = track("\\ts 4 4 3.3.4{su} 3.3.4 3.3.4 3.3.4 | 3.3.4 3.3.4 3.3.4 3.3.4 | (3.3 2.4).4{bd} (3.3 2.4).4{bd} (3.3 2.4).4{bu} (3.3 2.4).4{bd}");
    const first = guess(readAttacks(guitar, 0), four);
    assertEquals(show(first), "↑ ↑ ↓ ↑");
    assertEquals(first.steps.map(({ from }) => from), ["score", "guess", "guess", "guess"]);
    assertEquals(show(guess(readAttacks(guitar, 1), four)), "↓ ↑ ↓ ↑");
    assertEquals(show(guess(readAttacks(guitar, 2), four)), "↓ ↓ ↑ ↓");
});

Deno.test("CA-R69 the count follows the meter and the division", () => {
    const count = (division: number, steps: number, meter = four) => Array.from({ length: steps }, (_, i) => countOf(i, division, meter)).join(" ");
    assertEquals(count(8, 8), "1 & 2 & 3 & 4 &");
    assertEquals(count(16, 8), "1 e & a 2 e & a");
    assertEquals(count(12, 6), "1 & a 2 & a");
    assertEquals(count(8, 6, { numerator: 6, denominator: 8 }), "1 2 3 4 5 6");
    assertEquals(divisionsFor({ numerator: 3, denominator: 4 }), [4, 8, 12, 16, 24, 32, 48, 64]);
    const guitar = track("\\ts 4 4 3.3.8{tu 3} 3.3.8{tu 3} 3.3.8{tu 3} 3.3.4 3.3.2");
    assertEquals(guess(readAttacks(guitar, 0), four).division, 12);
});

Deno.test("CA-R69 the fingering is the written one, or the one of the tab, and is never made up", () => {
    const guitar = track('\\chord ("Am" 0 1 2 2 0 x) \\ts 4 4 (0.1 1.2 2.3).2{ch "Am"} (0.1 1.2 0.3 2.4 3.5).2 | 5.3.1 | r.2{ch "Bm7"} r.2');
    assertEquals(readFingering(guitar, 0, 0), { name: "Am", origin: "diagram", frets: [0, 1, 2, 2, 0, null], fingers: Array(6).fill(null) });
    // The second half is another chord without a name
    assertEquals(readFingering(guitar, 0, 1920), { name: "", origin: "tab", frets: [0, 1, 0, 2, 3, null], fingers: Array(6).fill(null) });
    assertEquals(readFingering(guitar, 1, 0).name, "Am");
    const plain = track('\\ts 4 4 (0.1 1.2 0.3 2.4 3.5).1 | r.2{ch "Bm7"} r.2');
    assertEquals(readFingering(plain, 0, 100).frets, [0, 1, 0, 2, 3, null]);
    assertEquals([readFingering(plain, 0, 100).origin, readFingering(plain, 1, 0).origin, readFingering(plain, 1, 0).name], ["tab", "usual", "Bm7"]);
    // Two notes of an arpeggio are not the chord, and without a known name nothing is made up
    const arpeggio = track('\\ts 4 4 0.5.8{ch "Am"} 2.4.8 0.2.4 1.2.2 | 1.6.8{ch "Fmaj7"} 3.5.8 0.3.4 2.3.2 | r.1{ch "Raro"}');
    assertEquals([0, 1].map((bar) => readFingering(arpeggio, bar, 0).frets), [[0, 1, 2, 2, 0, null], [0, 1, 2, 3, null, null]]);
    assertEquals(readFingering(arpeggio, 2, 0).origin, "none");
});

Deno.test("CA-R75 the chords written as loose texts are chords too, and other texts are not", () => {
    const bars = '\\ts 4 4 3.5.4{ch "Am"} 5.4.4{txt "C"} 5.2.4{txt "Suave"} 3.6.4{txt "Am"}';
    const { score } = track(bars);
    readTextChords(score, model.Chord);
    const beats = score.tracks[0].staves[0].bars[0].voices[0].beats;
    assertEquals(beats.map(({ chord, text }) => [chord?.name, text || null]), [["Am", null], ["C", null], [undefined, "Suave"], ["Am", null]]);
    assertEquals(readFingering(score.tracks[0], 0, 960), { name: "C", origin: "usual", frets: [0, 1, 0, 2, 3, null], fingers: Array(6).fill(null) });
    // Without written chords it can be the name of anything
    const plain = track('\\ts 4 4 3.5.1{txt "A"}').score;
    readTextChords(plain, model.Chord);
    assertEquals(plain.tracks[0].staves[0].bars[0].voices[0].beats[0].text, "A");
});

Deno.test("CA-R75 the same diagram in every chord is not theirs", () => {
    const guitar = track('\\chord ("Am" 3 1 2 2 0 x) \\chord ("Fmaj7" 3 1 2 2 0 x) \\ts 4 4 0.5.2{ch "Am"} 0.3.2 | 1.6.2{ch "Fmaj7"} 0.3.2');
    assertEquals([0, 1].map((bar) => readFingering(guitar, bar, 0)).map(({ name, origin, frets }) => [name, origin, frets]), [
        ["Am", "usual", [0, 1, 2, 2, 0, null]],
        ["Fmaj7", "usual", [0, 1, 2, 3, null, null]],
    ]);
});

Deno.test("CA-R70 patterns: assigned to bars, shared, and taken away", () => {
    const simple = newPattern("Simple", four, 8, false);
    const alternating = newPattern("Alterno", four, 4, true);
    let book: StrumBook = { patterns: [simple, alternating], assignments: [] };
    book = assign(book, 0, [1, 2], simple.id);
    book = assign(book, 0, [2], alternating.id);
    assertEquals(patternFor(book, 0, 1, four)?.name, "Simple");
    assertEquals(patternFor(book, 0, 2, four)?.name, "Alterno");
    assertEquals(patternFor(book, 1, 1, four), undefined);
    assertEquals(patternFor(book, 0, 1, { numerator: 3, denominator: 4 }), undefined);
    // Its gaps are kept, and what the score says is not mixed in
    assertEquals(show(guideFor(book, 0, 1, four, [{ tick: 0, written: "up" }])), "· · · · · · · ·");
    book = assign(book, 0, [1]);
    assertEquals(show(guideFor(book, 0, 1, four, [{ tick: 0, written: "up" }])), "↑ · · ·");
    assertEquals(book.patterns.length, 2);
    assertEquals(removePattern(book, alternating.id).assignments, []);
});

Deno.test("CA-R70 bars are typed as numbers and ranges", () => {
    assertEquals(parseBars("5, 7-9 ,5", 10), [4, 6, 7, 8]);
    for (const text of ["", "0", "3-11", "a", "4-2"]) {
        assertThrows(() => parseBars(text, 10));
    }
});

Deno.test("Guitar Pro text strokes survive a GP export and are read by the guide", () => {
    const guitar = track('\\ts 4 4 3.3.4{txt "↑"} 3.3.4{txt "↓"} 3.3.4{txt "V"} 3.3.4{txt "⊓"}');
    assertEquals(show(guess(readAttacks(guitar, 0), four)), "↑ ↓ ↑ ↓");
});

Deno.test("A shared pattern keeps accents and muted strokes when trimmed or repeated", () => {
    const pattern = parsePattern("U>DxD-UD-", newPattern("Verse", four, 8, false));
    const book = assign({ patterns: [pattern], assignments: [] }, 0, [0, 1], pattern.id);
    assertEquals(patternText(pattern), "U>DxD-UD-");
    const short = guideFor(book, 0, 0, { numerator: 3, denominator: 4 }, []);
    const long = guideFor(book, 0, 1, { numerator: 5, denominator: 4 }, []);
    assertEquals(show(short), "↑ ↓ × ↓ · ↑");
    assertEquals(show(long), "↑ ↓ × ↓ · ↑ ↓ · ↑ ↓");
    assertEquals(long.steps.flatMap((step, i) => step.accent ? [i] : []), [1, 9]);
    assertThrows(() => parsePattern("U>-D", pattern));
});
