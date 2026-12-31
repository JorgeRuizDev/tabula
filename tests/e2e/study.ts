import { exporter, importer, Settings } from "@coderline/alphatab";

export function study() {
    const bars = (line: string, triple: string) => Array.from({ length: 24 }, (_, i) => i >= 16 ? triple : line).join(" | ");
    const lead = [
        '\\ts 4 4 \\tempo 120 \\section "Entrada" \\ro (0.6 2.5).4{ch "Em" txt "Respira"} 2.4.8 0.3.8 2.3.4 r.4',
        "0.2.16 1.2.16 3.2.16 1.2.16 0.2.4 2.3.4 4.3.4",
        "\\ae 1 \\rc 2 0.1.2 -.1.4 r.4",
        "\\ae 2 3.2.4 2.3.4 0.3.2",
        ...Array(4).fill("0.6.4 2.5.4 2.4.4 0.3.4"),
        '\\tempo 100 \\section "Puente" 3.1.4 2.1.4 0.1.4 r.4',
        ...Array(7).fill("2.3.4 0.3.4 2.4.4 0.4.4"),
        '\\ts 3 4 \\tempo 90 \\section "Salida" 0.6.4 2.5.4 2.4.4',
        ...Array(7).fill("0.3.4 0.2.4 0.1.4"),
    ];
    const tex = [
        '\\title "Estudio multipista"',
        '\\track "Limpia" {instrument 27} \\staff{tabs} \\tuning (e4 b3 g3 d3 a2 e2)',
        lead.join(" | "),
        '\\track "Ritmo" {instrument 30} \\staff{tabs} \\tuning (e4 b3 g3 d3 a2 e2)',
        bars("(0.6 2.5).2 r.2", "(0.6 2.5).2 r.4"),
        '\\track "Bajo" {instrument 33} \\staff{tabs} \\tuning (g2 d2 a1 e1)',
        bars("0.4.4 2.4.4 3.4.4 2.4.4", "0.4.4 2.4.4 3.4.4"),
        '\\track "Batería" {instrument 0} \\staff{score}',
        bars("c4.4 d4.4 e4.4 f4.4", "c4.4 d4.4 e4.4"),
        '\\track "Piano" {instrument 0} \\staff{score} \\clef G2',
        bars("e4.4 g4.4 b4.4 g4.4", "e4.4 g4.4 b4.4"),
        "\\staff{score} \\clef F4",
        bars("e3.2 b2.2", "e3.2 b2.4"),
    ].join("\n");
    const settings = new Settings();
    const score = importer.ScoreLoader.loadAlphaTex(tex, settings);
    const drums = score.tracks[3];
    drums.playbackInfo.primaryChannel = drums.playbackInfo.secondaryChannel = 9;
    drums.staves[0].isPercussion = true;
    for (const bar of drums.staves[0].bars) {
        bar.voices[0].beats.forEach((beat, i) => {
            const note = beat.notes[0];
            note.octave = note.tone = -1;
            // GP7 stores an index into its default articulation table.
            note.percussionArticulation = [8, 0, 3, 5][i];
        });
    }
    const guitar = score.tracks[0].staves[0].bars;
    guitar[1].voices[0].beats[5].notes[0].isHammerPullOrigin = true;
    guitar[3].voices[0].beats[0].notes[0].isLetRing = true;
    return new exporter.Gp7Exporter().export(score, settings);
}

/** The guitar holds a note while the voice sings, and there are short sections. */
export function sungScore(): Uint8Array<ArrayBuffer> {
    const settings = new Settings();
    const score = importer.ScoreLoader.loadAlphaTex(
        [
            '\\title "Cantada"',
            '\\track "Guitarra" {instrument 25} \\staff{tabs} \\tuning (e4 b3 g3 d3 a2 e2)',
            Array.from({ length: 40 }, (_, i) => `${i % 3 ? "" : `\\section "Parte ${i / 3 + 1}" `}3.3.1`).join(" | "),
            '\\track "Voz" {instrument 53} \\staff{score} \\lyrics "Voy bus- can- do luz que se fue"',
            Array(40).fill("e4.8 g4.8 b4.8 g4.8 e4.8 g4.8 b4.8 g4.8").join(" | "),
        ].join("\n"),
        settings,
    );
    return new exporter.Gp7Exporter().export(score, settings) as Uint8Array<ArrayBuffer>;
}

/** Sections that start on muted notes and harmonics, whose texts go over the same beat. */
export function mutedScore(): Uint8Array<ArrayBuffer> {
    const settings = new Settings();
    const muted = Array(8).fill("3.6{pm}.8").join(" ");
    const score = importer.ScoreLoader.loadAlphaTex(
        [
            '\\title "Apagada"',
            '\\track "Guitarra" {instrument 30} \\staff{tabs} \\tuning (e4 b3 g3 d3 a2 e2)',
            Array.from({ length: 12 }, (_, i) => `${i % 4 ? "" : '\\section "Instrumental" '}${i % 4 === 2 ? "3.6{pm ph 12}.4 3.6.4 3.6.4 3.6.4" : muted}`).join(" | "),
        ].join("\n"),
        settings,
    );
    return new exporter.Gp7Exporter().export(score, settings) as Uint8Array<ArrayBuffer>;
}

/** Score A of specs/05: 4/4 at 120 and, from bar 5, 3/4 at 90. The guitar rests in bar 3. */
export function scoreA(): Uint8Array<ArrayBuffer> {
    const four = "3.3.4 3.3.4 3.3.4 3.3.4";
    const three = "3.3.4 3.3.4 3.3.4";
    const settings = new Settings();
    const score = importer.ScoreLoader.loadAlphaTex(
        [
            '\\title "Patio de sal"',
            '\\track "Guitarra" {instrument 25} \\staff{tabs} \\tuning (e4 b3 g3 d3 a2 e2)',
            `\\ts 4 4 \\tempo 120 \\section "Inicio" ${four} | ${four} | r.4 r.4 r.4 r.4 | ${four} | \\ts 3 4 \\tempo 90 \\section "Salida" 3.3.4{txt "Con fuerza"} 3.3.4 3.3.4 | ${three}`,
            '\\track "Bajo" {instrument 33} \\staff{tabs} \\tuning (g2 d2 a1 e1)',
            `${four} | ${four} | ${four} | ${four} | ${three} | ${three}`,
        ].join("\n"),
        settings,
    );
    return new exporter.Gp7Exporter().export(score, settings) as Uint8Array<ArrayBuffer>;
}

/** For the strumming guide: an up stroke written in bar 1, and the pattern of F28 with two chords in bar 3. */
export function strumScore(): Uint8Array<ArrayBuffer> {
    const settings = new Settings();
    const am = "(0.1 1.2 2.3 2.4 0.5)";
    const g = "(3.1 0.2 0.3 0.4 2.5 3.6)";
    const score = importer.ScoreLoader.loadAlphaTex(
        [
            '\\title "Rasgueos"',
            '\\track "Guitarra" {instrument 25} \\staff{tabs} \\tuning (e4 b3 g3 d3 a2 e2) \\chord ("Am" 0 1 2 2 0 x)',
            [
                "\\ts 4 4 \\tempo 120 3.3.4{su} 3.3.4 3.3.4 3.3.4",
                "3.3.4 3.3.4 3.3.4 3.3.4",
                `${am}.4{ch "Am"} ${am}.8 ${am}.4 ${g}.8 ${g}.8 ${g}.8`,
                "3.3.2 3.3.4 3.3.4",
                Array(8).fill("3.3.8").join(" "),
                Array(16).fill("3.3.16").join(" "),
            ].join(" | "),
            '\\track "Bajo" {instrument 33} \\staff{tabs} \\tuning (g2 d2 a1 e1)',
            Array(6).fill("3.3.2 3.3.2").join(" | "),
        ].join("\n"),
        settings,
    );
    return new exporter.Gp7Exporter().export(score, settings) as Uint8Array<ArrayBuffer>;
}

/** Three chords in bar 1: with a diagram, only with notes, and over a rest. */
export function chordScore(): Uint8Array<ArrayBuffer> {
    const settings = new Settings();
    const score = importer.ScoreLoader.loadAlphaTex(
        [
            '\\title "Acordes"',
            '\\track "Guitarra" {instrument 25} \\staff{tabs} \\tuning (e4 b3 g3 d3 a2 e2) \\chord ("Am" 0 1 2 2 0 x)',
            '\\ts 4 4 \\tempo 120 (0.1 1.2 2.3 2.4 0.5).4{ch "Am"} (0.6 2.5 2.4).4{ch "Em"} r.4{ch "G7#5b9"} 3.3.4 | ' + Array(7).fill("3.3.4 3.3.4 3.3.4 3.3.4").join(" | "),
        ].join("\n"),
        settings,
    );
    return new exporter.Gp7Exporter().export(score, settings) as Uint8Array<ArrayBuffer>;
}

/** MIDI of a quarter note after another at 120, for listening: neighbors are never the same. */
export const LISTEN_NOTES = Array.from({ length: 64 }, (_, i) => [55, 60, 64, 52, 57, 62, 67, 50][(i * 3 + (i >> 3)) % 8]);

/** @param techniques Of some notes, by their place: "b (0 2)", "v"… With ":2" it is a half note, over the next place. */
export function listenScore(techniques: Record<number, string> = {}): Uint8Array<ArrayBuffer> {
    // Strings from the first one, e4 b3 g3 d3 a2 e2
    const frets: Record<number, string> = { 50: "0.4", 52: "2.4", 55: "0.3", 57: "2.3", 60: "1.2", 62: "3.2", 64: "0.1", 67: "3.1" };
    const bars = Array.from({ length: 16 }, (_, bar) =>
        LISTEN_NOTES.slice(bar * 4, bar * 4 + 4).flatMap((midi, i) => {
            const [effect, length = "4"] = techniques[bar * 4 + i]?.split(":") ?? [];
            if (i && techniques[bar * 4 + i - 1]?.endsWith(":2")) return [];
            return [`${frets[midi]}${effect ? `{${effect}}` : ""}.${length}`];
        }).join(" "));
    const settings = new Settings();
    const score = importer.ScoreLoader.loadAlphaTex(
        ['\\title "Escucha"', '\\track "Guitarra" {instrument 25} \\staff{tabs} \\tuning (e4 b3 g3 d3 a2 e2)', `\\ts 4 4 \\tempo 120 ${bars.join(" | ")}`].join("\n"),
        settings,
    );
    return new exporter.Gp7Exporter().export(score, settings) as Uint8Array<ArrayBuffer>;
}
