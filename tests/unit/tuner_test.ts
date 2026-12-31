// The tuner: which string is played, how far it is and what is saved.
import { assert, assertAlmostEquals, assertEquals } from "jsr:@std/assert@^1.0.17";
import { chooseAudioInput, readAudioInput, watchAudioInput } from "../../src/audio/audio-input.ts";
import { Steady } from "../../src/features/tuner/steady.ts";
import { hzOf } from "../../src/shared/music/pitch.ts";
import { centsFrom, closestString, readTunerSettings, saveTunerSettings, spell, targetHz, tuningOfSong, TUNINGS } from "../../src/features/tuner/tunings.ts";

const standard = TUNINGS.find(({ id }) => id === "standard")!;
const cents = (hz: number, by: number) => hz * 2 ** (by / 1200);

Deno.test("the strings of standard tuning sound E2 A2 D3 G3 B3 E4", () => {
    assertEquals(spell(standard), "E A D G B E");
    assertAlmostEquals(targetHz(standard.strings[0]), 82.41, 0.01);
    assertAlmostEquals(targetHz(standard.strings[1]), 110, 1e-9);
    assertAlmostEquals(targetHz(standard.strings[5]), 329.63, 0.01);
    // With another A4 every string moves with it
    assertAlmostEquals(targetHz(standard.strings[1], 432), 108, 1e-9);
});

Deno.test("every tuning goes from the lowest string to the highest, and the advanced ones say why", () => {
    for (const tuning of TUNINGS) {
        const notes = tuning.strings.map(({ midi, cents }) => midi + (cents ?? 0) / 100);
        assert(notes.every((note, i) => i === 0 || note > notes[i - 1]), tuning.id);
        assertEquals(tuning.isAdvanced === true, tuning.strings.some(({ cents }) => cents), tuning.id);
        assertEquals(!!tuning.about, !!tuning.isAdvanced, tuning.id);
    }
    assertEquals(new Set(TUNINGS.map(({ id }) => id)).size, TUNINGS.length);
});

Deno.test("a just major third is 14 cents lower than on the frets", () => {
    const openG = TUNINGS.find(({ id }) => id === "open-g-just")!;
    const g = targetHz(openG.strings[3]);
    const b = targetHz(openG.strings[4]);
    assertAlmostEquals(b / g, 5 / 4, 0.001);
});

Deno.test("the string played is the closest one, even out of tune", () => {
    assertEquals(closestString(cents(hzOf(45), 30), standard, 440, null), 1);
    assertEquals(closestString(cents(hzOf(55), -45), standard, 440, null), 3);
    // Between two strings the one that was chosen stays
    const between = hzOf(52.4);
    const first = closestString(between, standard, 440, null);
    assertEquals(closestString(between, standard, 440, first === 2 ? 3 : 2), first === 2 ? 3 : 2);
    // Far from it, it changes
    assertEquals(closestString(hzOf(64), standard, 440, 0), 5);
});

Deno.test("a score gives its tuning from the highest string, and a bass is told apart", () => {
    const song = tuningOfSong("This song", [64, 59, 55, 50, 45, 38]);
    assertEquals(spell(song), "D A D G B E");
    assertEquals(song.instrument, "guitar");
    assertEquals(tuningOfSong("Bass", [43, 38, 33, 28]).instrument, "bass");
});

Deno.test("the needle shows a note once two readings agree, and a glitch does not move it", () => {
    const steady = new Steady();
    assertEquals(steady.push(110), null);
    assertAlmostEquals(centsFrom(steady.push(110)!, 110), 0, 0.01);
    // One reading an octave away is not shown
    assertAlmostEquals(centsFrom(steady.push(220)!, 110), 0, 0.01);
    assertAlmostEquals(centsFrom(steady.push(110)!, 110), 0, 0.01);
    // A new note, read twice, is shown at once
    steady.push(cents(146.83, 0));
    assertAlmostEquals(centsFrom(steady.push(146.83)!, 146.83), 0, 0.01);
    // Silence keeps the last note until it is cleared
    assert(steady.push(null) !== null);
    steady.clear();
    assertEquals(steady.push(null), null);
});

Deno.test("the needle eases towards a string that is being tuned", () => {
    const steady = new Steady();
    steady.push(cents(110, -20));
    steady.push(cents(110, -20));
    let shown = 0;
    for (let i = 0; i < 20; i++) {
        shown = centsFrom(steady.push(cents(110, -5))!, 110);
    }
    assertAlmostEquals(shown, -5, 0.5);
});

Deno.test("the settings of the tuner are saved, and wrong ones are not kept", () => {
    const stored = new Map<string, string>();
    const storage = { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => void stored.set(key, value) };
    const settings = readTunerSettings(storage);
    assertEquals(settings.reference, 440);
    assertEquals(settings.tuningId, "standard");
    settings.reference = 432;
    settings.tuningId = "drop-d";
    settings.custom.push({ id: "custom-1", name: "Mine", instrument: "guitar", strings: [{ midi: 40, cents: -3 }], isCustom: true });
    saveTunerSettings(settings, storage);
    const again = readTunerSettings(storage);
    assertEquals(again.reference, 432);
    assertEquals(again.tuningId, "drop-d");
    assertEquals(again.custom[0].strings, [{ midi: 40, cents: -3 }]);
    assert(again.custom[0].isCustom);

    stored.set("tuner-settings", JSON.stringify({ reference: 1000, tolerance: -1, custom: [{ name: 3 }] }));
    const fixed = readTunerSettings(storage);
    assertEquals([fixed.reference, fixed.tolerance, fixed.custom.length], [440, 2, 0]);
    // The same input as Listen, which it does not keep as its own
    stored.set("listen-settings", JSON.stringify({ inputId: "interface", channel: 1 }));
    assertEquals([readTunerSettings(storage).inputId, readTunerSettings(storage).channel], ["interface", 1]);
    saveTunerSettings({ ...readTunerSettings(storage), inputId: "other" }, storage);
    assertEquals(JSON.parse(stored.get("tuner-settings")!).inputId, undefined);
});

Deno.test("CA-R44 the Tuner and Listen hear one input: a choice in one is followed by the other", () => {
    const stored = new Map<string, string>();
    const storage = { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => void stored.set(key, value) };
    assertEquals(readAudioInput(storage), { inputId: "", channel: 0 });
    // Before, each kept its own: the one of Listen, where the delay was measured, goes first
    stored.set("tuner-settings", JSON.stringify({ inputId: "mic", channel: 0 }));
    stored.set("listen-settings", JSON.stringify({ inputId: "interface", channel: 1 }));
    assertEquals(readAudioInput(storage), { inputId: "interface", channel: 1 });

    const heard: unknown[] = [];
    const stop = watchAudioInput((input) => heard.push(input));
    chooseAudioInput({ channel: 0 }, storage);
    chooseAudioInput({ channel: 0 }, storage);
    chooseAudioInput({ inputId: "mic" }, storage);
    assertEquals(heard, [{ inputId: "interface", channel: 0 }, { inputId: "mic", channel: 0 }]);
    assertEquals(readTunerSettings(storage).inputId, "mic");
    stop();
    chooseAudioInput({ inputId: "" }, storage);
    assertEquals(heard.length, 2);
});
