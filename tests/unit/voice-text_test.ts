// What the voice of the cues is asked to say.
import { assertEquals } from "jsr:@std/assert@^1.0.17";
import { phonemeIds, phonemize, spellNumbers } from "../../src/features/voice/voice-text.ts";

Deno.test("CA-R63 numbers are spoken", () => {
    assertEquals(spellNumbers("Compás 5, 21, 100 y 116 al 75%"), "Compás cinco, veintiuno, cien y ciento dieciséis al setenta y cinco por ciento");
    assertEquals(spellNumbers("1000 21000 2026"), "mil veintiún mil dos mil veintiséis");
});

Deno.test("CA-R63 diphthongs are one syllable, unless the accent parts them", () => {
    const say = (text: string, language = "es_ES") => phonemize(text, language).join("");
    assertEquals(say("atención"), "atenθjˈon");
    assertEquals(say("atención", "es_MX"), "atensjˈon");
    assertEquals(say("puente"), "pwˈente");
    assertEquals(say("ruido"), "rwˈiðo");
    assertEquals(say("ciudad"), "θjuðˈað");
    assertEquals(say("aire"), "ˈaɪɾe");
    assertEquals(say("país"), "paˈis");
    assertEquals(say("día"), "dˈia");
    assertEquals(say("tres y cuatro"), "tɾes i kwˈatɾo");
    assertEquals(say("Compás 5"), "kompˈas θˈinko");
    assertEquals(phonemeIds(["a", "§", "b"], { "^": [1], $: [2], a: [14], b: [15] }), [1, 0, 14, 0, 15, 0, 2]);
});
