// CA-R45 and CA-R49: what is asked of the musician, against the MIDI that alphaTab plays.
import { assertEquals } from "jsr:@std/assert@^1.0.17";
import type { model } from "npm:@coderline/alphatab@1.8.4";
import { readBarMap } from "../../src/features/player/bar-map.ts";
import { placeTargets, readSounds, readTargets } from "../../src/features/listen/listen-targets.ts";
import { MusicClock } from "../../src/audio/music-clock.ts";

// With this class alphaTab takes Deno for a browser and fails while loading.
delete (globalThis as { Window?: unknown }).Window;
const { importer, midi: midiModule, Settings } = await import("npm:@coderline/alphatab@1.8.4");

const GUITAR = "\\tuning (e4 b3 g3 d3 a2 e2)";

function play(tex: string) {
    const settings = new Settings();
    const score = importer.ScoreLoader.loadAlphaTex(tex, settings);
    const file = new midiModule.MidiFile();
    const generator = new midiModule.MidiFileGenerator(score, settings, new midiModule.AlphaSynthMidiFileHandler(file));
    generator.generate();
    const notes = file.events.flatMap((event) => event instanceof midiModule.NoteOnEvent ? [{ track: event.track, tick: event.tick, midi: event.noteKey }] : []);
    return { score, map: readBarMap({ tickCache: generator.tickLookup as never }), notes };
}

const track = (score: model.Score) => score.tracks[0];
const reasons = (tex: string, bar = 0) => readTargets(track(play(`\\track "T" \\staff{tabs} ${GUITAR} ${tex}`).score), bar).map(({ noRhythm, noPitch, midi }) => noRhythm ?? noPitch ?? midi);

Deno.test("CA-R45 an open string with a capo on 2 and one semitone more is three semitones up, in both passes", () => {
    const { score, map, notes } = play(`\\track "T" \\staff{tabs} ${GUITAR} \\capo 2 \\ro \\rc 2 0.1.4 0.6.4 3.5.4 r.4 | 5.2.1`);
    const targets = placeTargets(track(score), map, 1);
    // The open string is E4, 64
    assertEquals(targets.map(({ midi }) => midi), [67, 43, 51, 67, 43, 51, 67]);
    assertEquals(targets.map(({ bar, pass }) => [bar, pass]), [[0, 1], [0, 1], [0, 1], [0, 2], [0, 2], [0, 2], [1, 1]]);
    assertEquals(new Set(targets.map(({ key }) => key)).size, 7);
    assertEquals(targets.map(({ tick, midi }) => [tick, midi! - 1]), notes.map(({ tick, midi }) => [tick, midi]));
    // Only the view changes: it is not transposed again
    track(score).staves[0].displayTranspositionPitch = -12;
    assertEquals(placeTargets(track(score), map, 1).map(({ midi }) => midi), targets.map(({ midi }) => midi));
});

Deno.test("CA-R45 transposition of the score, swing and other tunings are the ones that sound", () => {
    for (
        const tex of [
            `\\track "T" \\staff{tabs} \\tuning (g2 d2 a1 e1) 0.4.4 2.4.4 3.3.4 0.1.4`,
            `\\track "T" \\staff{tabs} \\tuning (d4 a3 f3 c3 g2 c2) \\transpose 3 0.6.4 2.5.4 3.3.4 0.1.4`,
            ...["triplet-8th", "dotted-8th", "scottish-8th", "triplet-16th", "dotted-16th", "scottish-16th"].map((feel) =>
                `\\track "T" \\staff{tabs} ${GUITAR} \\tf ${feel} 0.6.8 2.5.8 3.3.8 0.1.8 0.6.16 0.1.16 0.6.16 0.1.16 r.8 0.1.8`
            ),
        ]
    ) {
        const { score, map, notes } = play(tex);
        assertEquals(placeTargets(track(score), map).map(({ tick, midi }) => [tick, midi]), notes.map(({ tick, midi }) => [tick, midi]), tex);
    }
});

Deno.test("CA-R49 what can be judged of each kind of note", () => {
    assertEquals(reasons("3.3.4 -.3.4 r.4 3.3.4"), [58, 58]);
    assertEquals(reasons("(0.1 1.2).4 x.3.4 (x.3 x.4).4 (0.1 x.2).4"), ["chord", "muted", "muted", "chord"]);
    assertEquals(reasons("5.3{h}.4 7.3.4 5.3{h}.4 3.3.4"), [60, "legato", 60, "legato"]);
    assertEquals(reasons("5.3{sl}.4 7.3.4 5.3{ss}.4 7.3.4"), ["technique", "legato", "technique", 62]);
    // The pitch of a bend is told by the analyzer, that of a vibrato as of any note
    assertEquals(reasons("5.3{b (0 4)}.4 12.3{nh}.4 5.3{v}.4 5.3{sou}.4"), ["technique", "technique", 60, "technique"]);
    assertEquals(reasons("3.3.8{gr} 5.3.4 5.3.4 5.3.2"), [60, 60, 60]);
    assertEquals(readTargets(track(play(`\\track "T" \\staff{tabs} ${GUITAR} 3.3.8{gr} 5.3.4 5.3.4 5.3.2`).score), 0).map(({ isLoose }) => !!isLoose), [true, false, false]);
});

Deno.test("CA-R49 a string that goes on sounding under another one is not a single note", () => {
    const { score } = play(`\\track "T" \\staff{tabs} ${GUITAR} \\voice 3.1.4 5.1.4 r.2 \\voice 0.6.4 r.4 0.6.2`);
    assertEquals(readTargets(track(score), 0).map(({ noPitch, midi }) => noPitch ?? midi), ["chord", 69, 40]);
    const held = play(`\\track "T" \\staff{tabs} ${GUITAR} \\voice 0.6.1 \\voice r.4 3.1.4 r.2`);
    assertEquals(readTargets(track(held.score), 0).map(({ noPitch, midi }) => noPitch ?? midi), [40, "chord"]);
});

Deno.test("CA-R49 the notes that the app may be playing", () => {
    const { score, map } = play(`\\track "T" \\staff{tabs} ${GUITAR} 0.1.4 r.4 r.2 \\track "B" \\staff{tabs} \\tuning (g2 d2 a1 e1) 0.4.2 3.4.2`);
    assertEquals(readSounds(score.tracks, map, 1), [{ from: 0, to: 960, midi: 65 }, { from: 0, to: 1920, midi: 29 }, { from: 1920, to: 3840, midi: 32 }]);
});

/** A clock moved by hand over music of four seconds. */
function music({ isLooping = false } = {}) {
    let now = 0;
    let ms: number | null = null;
    const log: string[] = [];
    const clock = new MusicClock({ now: () => now }, () => ms === null ? null : { ms, speed: 1 }, () => ({ startMs: 0, endMs: 4000 }));
    clock.isLooping = isLooping;
    clock.isSteady = true;
    clock.watch({ onStop: () => log.push("stop"), onMove: (isNew) => log.push(isNew ? "new" : "jump"), onLap: () => log.push("lap") });
    return { clock, log, at: (time: number, place: number | null) => (now = time, ms = place, clock.project(time)?.ms ?? null) };
}

Deno.test("R56 the count is before the music, and the projection holds until the player answers", () => {
    const { clock, log, at } = music();
    clock.starting(0, 2000, true);
    assertEquals(at(1000, null), -1000);
    assertEquals(clock.isCounting(1000), true);
    assertEquals(at(2100, null), 100);
    assertEquals(clock.isCounting(2100), false);
    // The sound came 80 ms late: the player knows better
    assertEquals(at(2300, 220), 220);
    assertEquals(at(2400, null), 320);
    assertEquals(log, []);
});

Deno.test("R56 going back to the start in a loop is a lap, and elsewhere it is a jump", () => {
    const { clock, log, at } = music({ isLooping: true });
    clock.starting(0, 0, true);
    at(3950, 3950);
    at(4050, 50);
    assertEquals([log, clock.lap], [["lap"], 2]);
    at(5000, 1000);
    at(5050, 3000);
    assertEquals([log.slice(1), clock.lap], [["stop", "jump"], 2]);
    clock.moved();
    assertEquals([log.slice(3), clock.lap], [["stop", "new"], 1]);
});

Deno.test("CA-R48 a single note is listened to once it rings: its length, bend and vibrato", () => {
    const [bend, vibrato, plain, prebent] = readTargets(track(play(`\\track "T" \\staff{tabs} ${GUITAR} 5.3{b (0 4)}.4 7.2{v}.2 5.3.8 5.3{b (4 4 0)}.8`).score), 0);
    // The bend goes up until the end of the note
    assertEquals(bend.technique, { bend: [0, 200, 200], line: [[0, 0], [960, 200]], ticks: 960, midi: 60 });
    assertEquals(vibrato.technique, { vibrato: true, ticks: 1920, midi: 66 });
    assertEquals(plain.technique, { ticks: 480, midi: 60 });
    assertEquals(prebent.technique?.bend, [200, 200, 0]);
    assertEquals([bend.midi, prebent.midi, vibrato.midi, plain.midi], [null, null, 66, 60]);
    // Chords and slides are not
    const [chord, slide] = readTargets(track(play(`\\track "T" \\staff{tabs} ${GUITAR} (5.3 5.2).4 5.3{sl}.4 7.3.2`).score), 0);
    assertEquals([chord.technique, slide.technique], [undefined, undefined]);
});
