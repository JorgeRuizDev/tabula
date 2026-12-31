import type { model } from "@coderline/alphatab";
import { checkScoreFile } from "../../../../src/features/library/formats.ts";
import { scoreWarnings, validateScore } from "../../../../src/features/library/score-view.ts";
import { readTextChords } from "../../../../src/features/player/chord-marks.ts";
import { readAttacks, readFingering } from "../../../../src/features/strum/strum-score.ts";
import { guideFor, type StrumBook } from "../../../../src/features/strum/strum.ts";
import { artist } from "./arrangement.ts";

delete (globalThis as { Window?: unknown }).Window;
export const at = await import("@coderline/alphatab");
const settings = new at.Settings();
settings.core.engine = "svg";
settings.core.enableLazyLoading = false;
export function check(value: unknown, why: string): asserts value {
    if (!value) throw Error(why);
}
const signatures: Record<string, number> = { "G major": 1, "A Mixolydian": 2, "D minor": -1, "C major": 0, "E Dorian": 2, "D major": 2, "A major": 3, "E minor": 1, "E Phrygian dominant": 0 };
export function encode(tex: string, key?: string) {
    const score = at.importer.ScoreLoader.loadAlphaTex(tex, settings);
    if (key) {
        check(key in signatures, key);
        for (const m of score.masterBars) {
            m.keySignature = signatures[key];
            m.keySignatureType = key.includes("minor") || key.includes("Dorian") ? 1 : 0;
        }
        // Keep space for the tune. A chord already excites several strings at once.
        score.tracks.forEach((track, i) => {
            track.playbackInfo.balance = [6, 9, 8, 8][i];
            track.playbackInfo.volume = [10, 14, 12, 10][i];
            for (const bar of track.staves[0].bars) {
                const forte = ["Chorus", "Engine", "Sea", "Crossing", "Crown", "Claps", "Escape", "Re-entry"].includes(bar.masterBar.section?.text ?? "");
                for (const b of bar.voices[0].beats) {
                    const base = [3, 4, 4, 3][i];
                    const accent = b.displayStart === 0 || forte;
                    b.dynamics = base + Number(accent);
                    for (const n of b.notes) n.dynamics = b.dynamics;
                }
            }
        });
    }
    return new at.exporter.Gp7Exporter().export(score, settings) as Uint8Array<ArrayBuffer>;
}
function render(score: model.Score, width: number) {
    const renderer = new at.rendering.ScoreRenderer(settings);
    renderer.width = width;
    let size = 0;
    let error: Error | undefined;
    renderer.error.on((e) => error = e);
    renderer.partialRenderFinished.on((part) => {
        const svg = String(part.renderResult);
        if (/NaN|Infinity/.test(svg)) error = Error("SVG with non-finite coordinates");
        size += svg.length;
    });
    renderer.renderScore(score, width === 390 ? [0] : score.tracks.map((t) => t.index));
    const last = renderer.boundsLookup?.findMasterBarByIndex(score.masterBars.length - 1);
    renderer.destroy();
    if (error) throw error;
    check(size > 500 && last, "Incomplete render at " + width);
}
export function inspect(bytes: Uint8Array, id: string) {
    checkScoreFile(bytes, "gp");
    const score = at.importer.ScoreLoader.loadScoreFromBytes(bytes, settings);
    const counts = validateScore(score);
    check(score.artist === artist && score.music === artist, "Missing credit");
    const warnings = scoreWarnings(score).filter((w) => w.includes("without destination"));
    check(!warnings.length, warnings.join());
    const bars = score.masterBars;
    for (const t of score.tracks) {
        for (const staff of t.staves) {
            for (const bar of staff.bars) {
                for (const v of bar.voices) {
                    check(v.isEmpty || v.calculateDuration() === bar.masterBar.calculateDuration(), t.name + " bar " + (bar.index + 1));
                }
            }
        }
    }
    const file = new at.midi.MidiFile();
    const gen = new at.midi.MidiFileGenerator(score, settings, new at.midi.AlphaSynthMidiFileHandler(file));
    gen.generate();
    const route = gen.tickLookup.masterBars.map((m) => m.masterBar.index + 1);
    const on = file.events.filter((e) => e.type === at.midi.MidiEventType.NoteOn);
    check(id === "L07-chords" ? counts[0] === 0 : counts.every((n, i) => n > 0 && on.some((e) => e.track === i)), "Empty track");
    if (id === "15-hourglass") check(route.join() === "1,2,3,1,2,4,5,6,7,8,9,10,11,12", "Wrong route");
    else check(route.length === bars.length, "Unexpected route");
    readTextChords(score, at.model.Chord);
    const t = score.tracks[0];
    const beats = t.staves[0].bars.flatMap((b) => b.voices[0].beats);
    const notes = beats.flatMap((b) => b.notes);
    if (id === "13-thread") check(t.staves[0].capo === 2 && t.staves[0].bars.every((b) => b.voices.length === 2), "Voices");
    if (id === "14-ink") check(beats.some((b) => b.lyrics?.length) && score.tracks[1].staves.length === 2, "Lyrics or piano");
    if (id === "L01-harmonics") check([1, 2, 3, 4, 5, 6].every((h) => notes.some((n) => n.harmonicType === h)), "Harmonics");
    if (id === "L02-expression") check(notes.filter((n) => n.hasBend).length === 4 && notes.some((n) => n.isTrill) && beats.some((b) => b.isTremolo), "Bends, trill or tremolo");
    if (id === "L03-hands") check(notes.some((n) => n.isGhost) && notes.some((n) => n.isTieDestination) && !readAttacks(t, 4).some((a) => !a.tick), "Articulations");
    if (id === "L04-fingering") {
        const origins = [[0, 0], [0, 1920], [1, 0], [2, 0]].map(([i, tick]) => readFingering(t, i, tick).origin);
        check(origins.join() === "diagram,tab,usual,none" && readFingering(t, 3, 0).name === "C", "Fingering " + origins);
    }
    if (id === "L05-guide") check([0, 1, 2, 3].map((i) => guide(score, i)).join() === "UDUD,UUDU,DUDU,x-D-", "Picking guide");
    if (id === "L06-grid") check([0, 1, 2, 3].map((i) => readAttacks(t, i).length).join() === "12,16,32,64", "Subdivisions");
    if (id === "L08-seven") check(t.staves[0].tuning.length === 7 && notes.some((n) => n.fret === 24), "Range");
    if (id === "L09-thumb") check(beats.some((b) => b.slap) && beats.some((b) => b.pop) && t.staves[0].tuning.length === 5, "Bass techniques");
    if (id === "L10-fingers") {
        check(notes.some((n) => n.leftHandFinger > 0) && notes.some((n) => n.rightHandFinger > 0), "Written fingers");
        check(beats.some((b) => b.tap) && beats.some((b) => b.whammyBarType) && beats.filter((b) => b.fade).length === 2, "Tapping, whammy and volume");
    }
    if (id === "L11-marathon") check(bars.length === 204 && score.tracks.length === 4, "Incomplete medley");
    if (id === "L07-chords") check(beats.filter((b) => b.chord).length === 7, "Missing chord symbols");
    render(score, 390);
    render(score, 1280);
    return score;
}

export function guide(score: model.Score, i: number, book: StrumBook = { patterns: [], assignments: [] }) {
    const bar = score.masterBars[i];
    const meter = { numerator: bar.timeSignatureNumerator, denominator: bar.timeSignatureDenominator };
    const row = guideFor(book, 0, i, meter, readAttacks(score.tracks[0], i));
    check(!row.offGrid, "Attacks off the grid");
    return row.steps.map((s) => (s.accent ? ">" : "") + ({ down: "D", up: "U", none: "-", muted: "x" })[s.stroke]).join("");
}
export function checkSong(score: model.Score, chords: string[], written: boolean, book?: StrumBook) {
    const track = score.tracks[0];
    check(score.tracks.length === 4 && score.masterBars.length === chords.length, "Missing tracks or bars");
    chords.forEach((chord, i) => {
        const fingering = readFingering(track, i, 0);
        check(fingering.name === chord && fingering.origin === "diagram", "Diagram " + chord + " bar " + (i + 1) + " " + fingering.origin);
        const attacks = readAttacks(track, i);
        check(attacks.every((a) => a.written === "muted" || !!a.written === written), "Picking bar " + (i + 1));
        if (book) {
            const row = guide(score, i, book);
            check(row.replace(/[->]/g, "").length === attacks.length, "Pattern bar " + (i + 1));
            const assigned = book.assignments.find((a) => a.bar === i);
            if (assigned) {
                const p = book.patterns.find((p) => p.id === assigned.pattern)!;
                const ticks = p.strokes.flatMap((s, k) => s === "none" ? [] : [k * 3840 / p.division]);
                check(ticks.join() === attacks.map((a) => a.tick).join(), "Pattern offset bar " + (i + 1));
            }
        }
    });
}
