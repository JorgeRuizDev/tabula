import { parsePattern, type StrumBook } from "../../../../src/features/strum/strum.ts";

export type Groove = [name: string, rhythm: string, bass: string, drums: string, custom?: string];
export type Section = [title: string, chords: string, melody: string, groove: Groove, tempo?: number];
export interface Song {
    id: string;
    title: string;
    genre: string;
    key: string;
    tempo: number;
    programs: [number, number, number];
    sections: Section[];
    check: string;
    drop?: boolean;
    meter?: string;
    five?: boolean;
}

const shapes: Record<string, string> = {
    Am: "x02210",
    Am7: "x02010",
    A: "x02220",
    A7: "x02020",
    Amaj7: "x02120",
    Asus4: "x02230",
    Bm: "x24432",
    Bm7: "x24232",
    B7: "x21202",
    Bb: "x13331",
    Bbmaj7: "x13231",
    C: "x32010",
    Cmaj7: "x32000",
    Cadd9: "x32033",
    C7: "x32310",
    "C/G": "332010",
    D: "xx0232",
    D7: "xx0212",
    Dm: "xx0231",
    Dm7: "xx0211",
    Dsus4: "xx0233",
    Dmaj7: "xx0222",
    "D/F#": "2x0232",
    E: "022100",
    E7: "020100",
    Em: "022000",
    Em7: "022030",
    E9: "x76777",
    Emaj7: "021100",
    F: "133211",
    Fmaj7: "xx3210",
    "F#m": "244222",
    "F#m7": "242222",
    "F#7": "242322",
    G: "320003",
    G7: "320001",
    Gmaj7: "320002",
    Gm: "355333",
    Gm7: "353333",
    G6: "320000",
    D5: "000xxx",
    F5: "333xxx",
    G5: "555xxx",
    A5: "777xxx",
    Bb5: "888xxx",
    C5: "aaaxxx",
};
function shape(chord: string) {
    if (!shapes[chord]) throw Error(chord);
    return [...shapes[chord]].map((x) => x === "x" ? -1 : parseInt(x, 16));
}
export function diagrams(chords: string[]) {
    return [...new Set(chords)].map((c) => '\\chord ("' + c + '" ' + shape(c).reverse().map((f) => f < 0 ? "x" : f).join(" ") + ")").join(" ");
}

const pitches: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
function pitch(name: string) {
    const base = name[0].toLowerCase();
    return pitches[base] + (name.includes("#") ? 1 : name.includes("b", 1) ? -1 : 0) + (base === name[0] ? 48 : 60);
}
function fret(midi: number, tuning: number[], pos: number) {
    const string = tuning.findIndex((n) => midi - n >= pos);
    if (string === -1) throw Error("Out of range: " + midi);
    return (midi - tuning[string]) + "." + (string + 1);
}

// Durations in grid units. Only single or dotted values are accepted.
function lengthOf(units: number, grid: number) {
    const duration = grid / units;
    if (Number.isInteger(Math.log2(duration))) return "." + duration;
    if (Number.isInteger(Math.log2(duration * 1.5))) return "." + (duration * 1.5) + "{d}";
    throw Error("No note value for duration: " + units + "/" + grid);
}
const effects: Record<string, string> = {
    v: "v",
    h: "h",
    s: "sl",
    p: "pm",
    l: "lr",
    b: "b (0 4)",
    q: "b (0 2)",
    w: "b (0 4 0)",
    g: "g",
    a: "ac",
    t: "tp 16",
    i: "sib",
    o: "sod",
    n: "nh",
    j: "ph 12",
    k: "ah 12",
    m: "th 12",
};
function melody(line: string, steps: number) {
    let sum = 0;
    const music = line.trim().split(/\s+/).map((item) => {
        const match = /^([a-gA-G][#b]?|r|@\d+\.[1-6])(\d*)(?:!(\w+))?$/.exec(item);
        if (!match) throw Error(item);
        const [, name, len, fx] = match;
        const units = Number(len || 1);
        sum += units;
        // An explicit string and fret uses @ followed by fret.string and duration in eighths.
        const note = name === "r" ? "r" : name.startsWith("@") ? name.slice(1) : fret(pitch(name), [64, 59, 55, 50, 45, 40], 4);
        if (fx && !effects[fx]) throw Error(fx);
        return note + (fx ? "{" + effects[fx] + "}" : "") + lengthOf(units, 8);
    });
    if (sum !== steps) throw Error(line + " adds up to " + sum + " instead of " + steps);
    return music.join(" ");
}

function beats(row: string, steps: number, emit: (symbol: string, index: number) => string) {
    const grid = row.length * 8 / steps;
    if (![8, 16].includes(grid)) throw Error("Wrong grid: " + row + " / " + steps);
    return [...row.matchAll(/([^-])-*/g)].map(([group, symbol], i) => {
        const value = emit(symbol, i);
        const [notes, fx] = value.split("|");
        return (notes + lengthOf(group.length, grid) + (fx ? "{" + fx + "}" : "")).replace("}{", " ");
    }).join(" ");
}
const kit: Record<string, string> = { K: "(Kick Hat)", S: "(Snare Hat)", C: "(Kick Crash)", k: "Kick", s: "Snare", h: "Hat", o: "Open", t: "Tom", r: "Rim", b: "(Kick Rim)", ".": "r" };
const kitHeader =
    '\\track "Drums" {instrument percussion} \\staff{score} \\articulation (Kick 36) \\articulation (Snare 38) \\articulation (Hat 42) \\articulation (Open 46) \\articulation (Crash 49) \\articulation (Tom 45) \\articulation (Rim 37)';

function low(chord: string, symbol: string, five: boolean) {
    if (symbol === ".") return "r";
    if (symbol === "x") return "x.3";
    const root = chord.split("/").at(-1)!.match(/^[A-G][b#]?/)![0];
    const bottom = five ? 23 : 28;
    const midi = bottom + (pitch(root) - bottom) % 12;
    const intervals: Record<string, number> = { R: 0, F: 7, O: 12, T: /^[A-G][#b]?m(?!aj)/.test(chord) ? 3 : 4, S: 10 };
    return fret(midi + intervals[symbol], [43, 38, 33, 28, 23].slice(0, five ? 5 : 4), 0);
}
function rhythm(chord: string, row: string, steps: number, written: boolean) {
    const frets = shape(chord);
    const notes = frets.flatMap((f, i) => f < 0 ? [] : [f + "." + (6 - i)]);
    return beats(row, steps, (s, i) => {
        const fx = i === 0 ? ['ch "' + chord + '"'] : [];
        if (s === ".") return "r|" + fx.join(" ");
        if (s === "x") return "(x.4 x.3 x.2)|" + fx.join(" ");
        const solo = s === "r" || s === "p" || Number(s) > 0;
        if (written) {
            const up = s.toLowerCase() === "u" && i % 2 === 1;
            fx.push(solo || i % 3 === 1 ? (up ? "su" : "sd") : (up ? "bu" : "bd"));
        }
        let sound: string;
        if (solo) {
            const note = Number(s) > 0 ? notes.at(-Number(s)) : notes[0];
            if (!note) throw Error(chord + " / " + s);
            sound = note + (s === "p" ? "{pm}" : "{lr}");
        } else {
            const attack = s === "D" || s === "U" ? "{ac}" : "";
            sound = "(" + notes.map((n) => n + attack).join(" ") + ")";
        }
        return sound + "|" + fx.join(" ");
    });
}

/** Who wrote the songbook. Each score carries it as artist and as composer. */
export const artist = "Tabula & GPT Astra 6.3";
/** Title, artist and composer, the header of every score */
export const header = (title: string) => '\\title "' + title + '" \\artist "' + artist + '" \\music "' + artist + '"';
export function arrange(song: Song, written: boolean) {
    const book: StrumBook = { patterns: [], assignments: [] };
    const sections: { bar: number; label: string }[] = [];
    const tracks: string[][] = [[], [], [], []];
    let lastMeter = "";
    const chords: string[] = [];
    for (const [label, harmony, theme, [name, row, bass, drums, custom], tempo] of song.sections) {
        const changes = harmony.split(" ");
        const lines = theme.split("|");
        if (changes.length !== lines.length) throw Error(label + " / " + harmony);
        const [numerator, denominator] = (song.meter ?? "4/4").split("/").map(Number);
        const steps = numerator * 8 / denominator;
        const meter = numerator + " " + denominator;
        const pos = chords.length;
        sections.push({ bar: pos, label });
        // Alternate picking for single notes, explicit directions and accents for chords.
        const pattern = [...row].map((s, i) => s === "-" || s === "." ? "-" : s === "x" ? "x" : s === "D" || s === "U" ? ">" + s : s === "u" ? "U" : s === "d" || s === "p" ? "D" : i % 2 ? "U" : "D")
            .join("");
        const prior = book.patterns.find((p) => p.name === name);
        const id = prior?.id ?? "rhythm-" + pos;
        const parsed = parsePattern(custom ?? pattern, { id, name, numerator, denominator, division: 8, strokes: [] });
        if (!prior) book.patterns.push(parsed);
        else if (JSON.stringify(prior) !== JSON.stringify(parsed)) throw Error("Two patterns named " + name);
        changes.forEach((c, j) => {
            const index = pos + j;
            const start = j === 0 ? [lastMeter !== meter ? "\\ts " + meter : "", '\\section "' + label + '"', tempo || !index ? "\\tempo " + (tempo ?? song.tempo) : ""].join(" ") + " " : "";
            lastMeter = meter;
            chords.push(c);
            if (name !== "End") book.assignments.push({ track: 0, bar: index, pattern: id, status: "ok" });
            tracks[0].push(start + rhythm(c, row, steps, written));
            tracks[1].push(melody(lines[j], steps));
            tracks[2].push(beats(bass, steps, (s) => low(c, s, !!song.five)));
            const fill = drums.endsWith("!") && j === changes.length - 1;
            const beat = drums.replace("!", "");
            tracks[3].push(beats(fill ? beat.slice(0, -2) + "st" : beat, steps, (s) => kit[s]));
        });
    }
    const names = ["Rhythm", "Melody", "Bass"];
    const headers = song.programs.map((program, i) => {
        const tuning = i === 2 ? "g2 d2 a1 e1" + (song.five ? " b0" : "") : "e4 b3 g3 d3 a2 " + (i === 0 && song.drop ? "d2" : "e2");
        return '\\track "' + names[i] + '" {instrument ' + program + "} \\staff{tabs score} \\tuning (" + tuning + ") " + (i === 0 ? diagrams(chords) : "");
    });
    headers.push(kitHeader);
    const title = song.title + " · " + (written ? "Picking GP" : "Automatic");
    const tex = [header(title), ...tracks.flatMap((bars, i) => [headers[i], bars.join(" | ")])].join("\n");
    return { tex, book, sections, chords, tracks };
}
