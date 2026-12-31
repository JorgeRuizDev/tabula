/**
 * Spanish text as the phonemes that Piper voices were trained with (R63).
 * The rules of @piper-plus/g2p do the main part. This spells numbers, joins diphthongs and tells z from s.
 */
import { SpanishG2P } from "@piper-plus/g2p/es";

const UNITS =
    "cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciséis diecisiete dieciocho diecinueve veinte veintiuno veintidós veintitrés veinticuatro veinticinco veintiséis veintisiete veintiocho veintinueve"
        .split(" ");
const TENS = ["", "", "", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];
const HUNDREDS = ["", "ciento", "doscientos", "trescientos", "cuatrocientos", "quinientos", "seiscientos", "setecientos", "ochocientos", "novecientos"];

export function spellNumber(value: number): string {
    if (value < 30) {
        return UNITS[value];
    }
    if (value < 100) {
        return TENS[Math.floor(value / 10)] + (value % 10 ? ` y ${UNITS[value % 10]}` : "");
    }
    if (value < 1000) {
        return value === 100 ? "cien" : HUNDREDS[Math.floor(value / 100)] + (value % 100 ? ` ${spellNumber(value % 100)}` : "");
    }
    const thousands = Math.floor(value / 1000);
    // "veintiún mil", "treinta y un mil"
    const head = thousands === 1 ? "" : spellNumber(thousands).replace(/veintiuno$/, "veintiún").replace(/uno$/, "un") + " ";
    return `${head}mil${value % 1000 ? ` ${spellNumber(value % 1000)}` : ""}`;
}

/** Numbers of up to six digits as words. Longer ones, digit by digit. */
export function spellNumbers(text: string): string {
    return text.replace(/\d+/g, (digits) => digits.length > 6 ? [...digits].map((digit) => UNITS[Number(digit)]).join(" ") : spellNumber(Number(digits)))
        .replace(/%/g, " por ciento").replace(/&/g, " y ");
}

let g2p: SpanishG2P | undefined;

/** Private characters of the library for sounds of two letters */
const JOINED: Record<string, string[]> = { "\uE01D": ["r"], rr: ["r"], "\uE054": ["t", "ʃ"] };
/** Letters that sound as s, or as θ in Spain */
const SIBILANTS = /sc(?=[eiéí])|xc(?=[eiéí])|x|z|c(?=[eiéí])|s/gi;

function withTheta(sounds: string, word: string): string {
    const letters = [...word.matchAll(SIBILANTS)].map(([letters]) => letters.toLowerCase());
    if (letters.length !== [...sounds].filter((sound) => sound === "s").length) {
        return sounds;
    }
    let i = 0;
    return sounds.replaceAll("s", () => /^(z|c|xc|sc)$/.test(letters[i++]) ? "θ" : "s");
}

/** Weak vowels next to another one are part of its syllable, unless they are written with an accent. */
function withDiphthongs(sounds: string, word: string): string {
    if (/[íú]/i.test(word)) {
        return sounds;
    }
    return sounds
        .replace(/ˈ([iu])(?=[aeoiu])/g, (match, weak, at) => sounds[at + 2] === weak ? match : `${weak === "i" ? "j" : "w"}ˈ`)
        .replace(/i(?=ˈ?[aeou])/g, "j").replace(/u(?=ˈ?[aeoi])/g, "w")
        .replace(/([aeo])i/g, "$1ɪ").replace(/([aeo])u/g, "$1ʊ");
}

/** @param language "es_ES" or "es_MX" */
export function phonemize(text: string, language: string): string[] {
    g2p ??= new SpanishG2P();
    const spoken = spellNumbers(text).normalize("NFC");
    // Its published types leave out the options that the code takes
    // Its own types give phonemize one argument: the language goes in the second all the same
    const { tokens }: { tokens: string[] } = (g2p.phonemize as (text: string, options: { language: string }) => { tokens: string[] })(spoken, { language: "es" });
    const sounds = tokens.flatMap((token) => JOINED[token] ?? [...token]).join("");
    const words = spoken.match(/[\p{L}\p{M}]+/gu) ?? [];
    const spans = [...sounds.matchAll(/[^\s,.;:!?¡¿"'()-]+/g)];
    if (words.length !== spans.length) {
        return [...sounds];
    }
    let i = 0;
    return [...sounds.replace(/[^\s,.;:!?¡¿"'()-]+/g, (span) => {
        const word = words[i++];
        const joined = withDiphthongs(span, word);
        return language === "es_ES" ? withTheta(joined, word) : joined;
    })];
}

/** Input of the model: start, each phoneme followed by a blank, and end. Sounds it does not know are left out. */
export function phonemeIds(phonemes: string[], map: Record<string, number[]>): number[] {
    return [...map["^"], 0, ...phonemes.filter((phoneme) => map[phoneme]).flatMap((phoneme) => [...map[phoneme], 0]), ...map["$"]];
}
