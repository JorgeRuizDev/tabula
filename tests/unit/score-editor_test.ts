// The score editor: notes, beats, durations and history (CA-R26, CA-R27, CA-R28, CA-R35, CA-N06).
import { assert, assertEquals } from "jsr:@std/assert@^1.0.17";

// With this class alphaTab takes Deno for a browser and fails while loading.
delete (globalThis as { Window?: unknown }).Window;
const { exporter, importer, model, Settings } = await import("@coderline/alphatab");
const ops = await import("../../src/features/writer/score-ops.ts");
const fx = await import("../../src/features/writer/score-effects.ts");
const form = await import("../../src/features/writer/score-form.ts");
const { History } = await import("../../src/features/writer/history.ts");
const { ACTIONS, actionForKey, keyOf } = await import("../../src/features/writer/actions.ts");
const chords = await import("../../src/features/writer/chords.ts");
const mk = await import("../../src/features/writer/score-marks.ts");
const { TOOL_ROWS } = await import("../../src/features/writer/toolbar.ts");
type Score = ReturnType<typeof importer.ScoreLoader.loadAlphaTex>;
type Place = import("../../src/features/writer/score-ops.ts").Place;

const settings = new Settings();

function guitar(bars = 1): Score {
    return importer.ScoreLoader.loadAlphaTex(
        [`\\track "Guitar" {instrument 25} \\staff{tabs}`, `\\tuning (E4 B3 G3 D3 A2 E2)`, `\\ts 4 4 \\tempo 120`, Array(bars).fill("r.4 r.4 r.4 r.4").join(" | ")].join("\n"),
        settings,
    );
}

const at = (bar: number, beat: number, string = 1): Place => ({ track: 0, staff: 0, voice: 0, bar, beat, string });

/** Run an operation the way the editor does: it must work, and the score is read again */
function apply(score: Score, run: (score: Score) => import("../../src/features/writer/score-ops.ts").Outcome): Score {
    const outcome = run(score);
    assertEquals(outcome.error, undefined);
    return ops.settle(outcome.score ?? score, settings).score;
}

function notes(score: Score, bar: number, beat: number) {
    return ops.beatOf(score, at(bar, beat))!.notes.map((note) => [note.string, note.fret]).sort();
}

Deno.test("CA-R26 a chord, moves that keep pitch or fret, a move that cannot be done and deleting one note", () => {
    let score = guitar();
    // 0 on the 6th string from the top, 12 on the 5th: the lowest strings are 1 and 2
    score = apply(score, (s) => ops.setFret(s, at(0, 0, 1), 0));
    score = apply(score, (s) => ops.setFret(s, at(0, 0, 2), 1));
    score = apply(score, (s) => ops.setFret(s, at(0, 0, 2), 12));
    assertEquals(notes(score, 0, 0), [[1, 0], [2, 12]]);
    const pitch = ops.noteOf(score, at(0, 0, 2))!.realValue;

    // Up one string keeping the pitch: A2 + 12 = D3 + 7
    score = apply(score, (s) => ops.moveToString(s, at(0, 0, 2), 1, "pitch"));
    assertEquals(notes(score, 0, 0), [[1, 0], [3, 7]]);
    assertEquals(ops.noteOf(score, at(0, 0, 3))!.realValue, pitch);
    // And the fret stays on the next one
    score = apply(score, (s) => ops.moveToString(s, at(0, 0, 3), 1, "fret"));
    assertEquals(notes(score, 0, 0), [[1, 0], [4, 7]]);

    // Past the last fret: the note is still there as it was
    const json = ops.settle(score, settings).json;
    assert(ops.shiftFret(score, at(0, 0, 4), 24).error);
    assert(ops.setFret(score, at(0, 0, 4), 25).error);
    assertEquals(ops.settle(score, settings).json, json);

    // In time: to the next beat
    score = apply(score, (s) => ops.moveInTime(s, at(0, 0, 4), 1));
    assertEquals(notes(score, 0, 1), [[4, 7]]);
    assertEquals(notes(score, 0, 0), [[1, 0]]);

    // Deleting one note leaves the other, and an empty beat is a rest of the same length
    score = apply(score, (s) => ops.deleteNote(s, at(0, 1, 4)));
    const beat = ops.beatOf(score, at(0, 1))!;
    assert(beat.isRest);
    assertEquals(beat.duration, 4);
    assertEquals(notes(score, 0, 0), [[1, 0]]);
});

Deno.test("CA-R27 cut and paste, clone, triplets, double dot and ties", () => {
    let score = guitar();
    for (let beat = 0; beat < 4; beat++) {
        score = apply(score, (s) => ops.setFret(s, at(0, beat), beat + 1));
    }
    const one = (beat: number) => ({ place: at(0, beat), anchor: null });

    // Cut the second one and paste it over the fourth
    const copied = ops.copyBeats(score, one(1));
    score = apply(score, (s) => ops.makeRests(s, one(1)));
    assert(ops.beatOf(score, at(0, 1))!.isRest);
    score = apply(score, (s) => ops.pasteBeats(s, at(0, 3), copied, settings));
    assertEquals(notes(score, 0, 3), [[1, 2]]);

    // Clone the first one to the end of the bar, then remove the one added at the end
    score = apply(score, (s) => ops.cloneToBarEnd(s, one(0), settings));
    assertEquals([0, 1, 2, 3].map((beat) => notes(score, 0, beat)), [[[1, 1]], [[1, 1]], [[1, 1]], [[1, 1]]]);
    score = apply(score, (s) => ops.deleteBeats(s, one(3)));
    assertEquals(ops.voiceOf(score, at(0, 0))!.beats.length, 3);
    score = apply(score, (s) => ops.insertBeat(s, at(0, 2), true));

    // Three triplet eighths take the time of a quarter
    score = apply(score, (s) => ops.toggleTuplet(s, at(0, 1), 3));
    const voice = ops.voiceOf(score, at(0, 0))!;
    assertEquals(voice.beats.length, 6);
    assertEquals(ops.voiceTicks(voice), ops.WHOLE);
    assertEquals(voice.beats.slice(1, 4).map((beat) => beat.playbackDuration).reduce((a, b) => a + b), ops.WHOLE / 4);

    // A quarter with a double dot is 7/16
    const dotted = guitar();
    const doubled = apply(dotted, (s) => ops.toggleDots(s, one(0), 2));
    assertEquals(ops.fraction(ops.beatTicks(ops.beatOf(doubled, at(0, 0))!)), "7/16");

    // A tie to the next beat gives a note without a new attack
    let tied = guitar();
    tied = apply(tied, (s) => ops.setFret(s, at(0, 0, 3), 5));
    tied = apply(tied, (s) => ops.toggleTie(s, at(0, 0, 3)));
    const target = ops.noteOf(tied, at(0, 1, 3))!;
    assert(target.isTieDestination);
    assertEquals(target.tieOrigin, ops.noteOf(tied, at(0, 0, 3)));
    // Another pitch cannot be tied
    tied = apply(tied, (s) => ops.setFret(s, at(0, 2, 3), 7));
    assert(ops.toggleTie(tied, at(0, 1, 3)).error);
});

Deno.test("CA-R27 figures go from 1/1 to 1/64", () => {
    let score = guitar();
    const one = { place: at(0, 0), anchor: null };
    score = apply(score, (s) => ops.stepDuration(s, one, false));
    assertEquals(ops.beatOf(score, at(0, 0))!.duration, 8);
    score = apply(score, (s) => ops.setDuration(s, one, 64));
    assert(ops.stepDuration(score, one, false).error);
    score = apply(score, (s) => ops.setDuration(s, one, 1));
    assert(ops.stepDuration(score, one, true).error);
});

Deno.test("CA-R28 deficit and excess per voice, completing with rests and a pickup bar", () => {
    let score = guitar(2);
    score = apply(score, (s) => ops.deleteBeats(s, { place: at(0, 3), anchor: null }));
    let [problem] = ops.durationProblems(score, 0);
    assertEquals(ops.describeProblem(problem), "Bar 1, voice 1: 1/4 missing");
    score = apply(score, (s) => ops.fillRests(s, at(0, 0)));
    assertEquals(ops.durationProblems(score, 0), []);
    assertEquals(ops.voiceOf(score, at(0, 0))!.beats.length, 4);

    score = apply(score, (s) => ops.insertBeat(s, at(0, 3), true));
    [problem] = ops.durationProblems(score, 0);
    assertEquals(ops.describeProblem(problem), "Bar 1, voice 1: 1/4 too many");

    // A pickup of one quarter is not filled up to 4/4
    let pickup = guitar(2);
    pickup = apply(pickup, (s) => ops.deleteBeats(s, { place: at(0, 3), anchor: { bar: 0, beat: 1 } }));
    assertEquals(ops.durationProblems(pickup, 0).length, 1);
    pickup = apply(pickup, (s) => ops.toggleAnacrusis(s));
    assertEquals(ops.durationProblems(pickup, 0), []);
    assert(ops.fillRests(pickup, at(0, 0)).error);
});

Deno.test("CA-N06 positions and durations survive saving as .gp and opening again", () => {
    let score = guitar(2);
    score = apply(score, (s) => ops.setFret(s, at(0, 0, 2), 3));
    score = apply(score, (s) => ops.toggleTuplet(s, at(0, 1), 3));
    score = apply(score, (s) => ops.setFret(s, at(1, 0, 2), 3));
    score = apply(score, (s) => ops.toggleTie(s, at(1, 0, 2)));
    const shape = (s: Score) =>
        s.tracks[0].staves[0].bars.map((bar) =>
            bar.voices[0].beats.map((beat) => [beat.playbackStart, beat.playbackDuration, beat.notes.map((note) => [note.string, note.fret, note.isTieDestination])])
        );
    const before = JSON.stringify(shape(score));
    let current = score;
    for (let i = 0; i < 20; i++) {
        current = importer.ScoreLoader.loadScoreFromBytes(new exporter.Gp7Exporter().export(current, settings), settings);
    }
    assertEquals(JSON.stringify(shape(current)), before);
});

Deno.test("a bar at the end for every track, and voices made when chosen", () => {
    let score = guitar();
    score = apply(score, ops.appendBar);
    assertEquals(score.masterBars.length, 2);
    assertEquals(ops.durationProblems(score, 0), []);
    score = apply(score, (s) => ops.ensureVoice(s, at(0, 0), 1));
    assertEquals(score.tracks[0].staves[0].bars.map((bar) => bar.voices.length), [2, 2]);
    // An empty voice is no problem, and one note in it asks for the rest of the bar
    assertEquals(ops.durationProblems(score, 0), []);
    score = apply(score, (s) => ops.setFret(s, { ...at(1, 0), voice: 1 }, 2));
    assertEquals(ops.describeProblem(ops.durationProblems(score, 0)[0]), "Bar 2, voice 2: 3/4 missing");
});

Deno.test("CA-R35 undo and redo give back the score and the selection of each step", async () => {
    const history = new History<{ beat: number }>();
    let score = guitar();
    let state = { json: ops.settle(score, settings).json, selection: { beat: 0 } };
    const first = state.json;
    for (let beat = 0; beat < 3; beat++) {
        history.record(state, `Fret on beat ${beat}`);
        score = apply(score, (s) => ops.setFret(s, at(0, beat), 5));
        state = { json: ops.settle(score, settings).json, selection: { beat: beat + 1 } };
    }
    // The second digit joins the first one
    history.record(state, "Fret 1");
    score = apply(score, (s) => ops.setFret(s, at(0, 3), 1));
    history.record({ json: ops.settle(score, settings).json, selection: { beat: 3 } }, "Fret 12", true);
    score = apply(score, (s) => ops.setFret(s, at(0, 3), 12));
    const last = { json: ops.settle(score, settings).json, selection: { beat: 3 } };

    let back = await history.undo(last);
    assertEquals(back, state);
    for (let i = 0; i < 3; i++) {
        back = await history.undo(back!);
    }
    assertEquals(back!.json, first);
    assertEquals(back!.selection, { beat: 0 });
    assertEquals(await history.undo(back!), null);
    for (let i = 0; i < 4; i++) {
        back = await history.redo(back!);
    }
    assertEquals(back, last);
    // A new change after undoing leaves nothing to redo
    back = await history.undo(back!);
    history.record(back!, "Other");
    assert(!history.canRedo);
});

Deno.test("keys: symbols as typed, letters and digits from the key, and +/− following the preference", () => {
    const press = (key: string, code: string, mods: Partial<Record<"ctrlKey" | "altKey" | "shiftKey" | "metaKey", boolean>> = {}) =>
        keyOf({ key, code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...mods });
    assertEquals(press("+", "BracketRight"), "+");
    assertEquals(press("*", "BracketRight", { shiftKey: true }), "*");
    assertEquals(press("/", "Digit7", { shiftKey: true }), "/");
    assertEquals(press("[", "BracketLeft", { ctrlKey: true, altKey: true }), "[");
    assertEquals(press("†", "KeyT", { altKey: true }), "Alt+T");
    assertEquals(press("#", "Digit3", { ctrlKey: true, altKey: true, shiftKey: true }), "Ctrl+Alt+Shift+3");
    assertEquals(press("z", "KeyZ", { metaKey: true }), "Ctrl+Z");
    assertEquals(press("ArrowRight", "ArrowRight", { ctrlKey: true, shiftKey: true }), "Ctrl+Shift+ArrowRight");
    assertEquals(press("7", "Numpad7"), "7");
    assertEquals(actionForKey("+", true)!.id, "shorter");
    assertEquals(actionForKey("+", false)!.id, "longer");
    assertEquals(actionForKey("-", false)!.id, "shorter");
    assertEquals(actionForKey("5", true)!.id, "fret");
});

Deno.test("CA-R32 bars of every track: insert, duplicate, copy over, delete; and the meter until the next change", () => {
    let score = guitar(2);
    score = apply(score, (s) => form.addTrack(s, form.TRACK_PRESETS.bass, settings));
    score = apply(score, (s) => ops.setFret(s, at(0, 0, 1), 3));
    score = apply(score, (s) => form.insertBars(s, 0));
    assertEquals(score.masterBars.length, 3);
    assertEquals(score.tracks.map((track) => track.staves[0].bars.length), [3, 3]);
    assertEquals(notes(score, 1, 0), [[1, 3]]);
    // An inserted bar is complete with rests in the tracks that have notes
    assertEquals(ops.durationProblems(score, 0).length, 0);

    score = apply(score, (s) => form.duplicateBars(s, 1, 1, settings));
    assertEquals(score.masterBars.length, 4);
    assertEquals(notes(score, 2, 0), [[1, 3]]);

    const clip = form.copyBars(score, 2, 2);
    score = apply(score, (s) => form.pasteBars(s, 0, clip, settings));
    assertEquals(notes(score, 0, 0), [[1, 3]]);
    assertEquals(score.masterBars.length, 4);

    score = apply(score, (s) => form.deleteBars(s, 0, 1));
    assertEquals(score.masterBars.length, 2);
    assert(form.deleteBars(score, 0, 1).error);

    score = apply(score, (s) => form.setTimeSignature(s, 1, 3, 4));
    assertEquals(score.masterBars.map((bar) => bar.timeSignatureNumerator), [4, 3]);
    assert(form.setTimeSignature(score, 0, 0, 4).error);
    assert(form.setTimeSignature(score, 0, 4, 3).error);
    // The bar of 3/4 has a whole bar of rests too many now
    assertEquals(ops.durationProblems(score, 0).map((problem) => problem.bar), [1]);
    score = apply(score, (s) => form.fixBarDuration(s, at(1, 0)));
    assertEquals(ops.durationProblems(score, 0).length, 0);
});

Deno.test("CA-R32 tempo, sections, repeats and endings survive the .gp file", () => {
    let score = guitar(3);
    score = apply(score, (s) => form.setTempo(s, 1, 90));
    score = apply(score, (s) => form.setSection(s, 0, "Verse"));
    score = apply(score, (s) => form.toggleRepeatStart(s, 0));
    score = apply(score, (s) => form.setRepeatEnd(s, 1, 3));
    score = apply(score, (s) => form.setAlternateEndings(s, 1, [1, 2]));
    assert(form.setRepeatEnd(score, 1, 1).error);
    assert(form.setTempo(score, 0, null).error);
    const back = importer.ScoreLoader.loadScoreFromBytes(new exporter.Gp7Exporter().export(score, settings), settings);
    assertEquals(back.masterBars[1].tempoAutomations[0].value, 90);
    assertEquals(back.masterBars[0].section?.text, "Verse");
    assertEquals(back.masterBars[0].isRepeatStart, true);
    assertEquals(back.masterBars[1].repeatCount, 3);
    assertEquals(back.masterBars[1].alternateEndings, 0b11);
});

Deno.test("CA-R30 techniques go on and off, and a slide needs a note after it", () => {
    let score = guitar();
    score = apply(score, (s) => ops.setFret(s, at(0, 0, 2), 5));
    const sel = { place: at(0, 0, 2), anchor: null };
    assert(fx.toggleSlideOut(score, at(0, 0, 2), "legato").error);
    score = apply(score, (s) => fx.toggleSlideOut(s, at(0, 0, 2), "outDown"));
    score = apply(score, (s) => fx.setBend(s, at(0, 0, 2), "bendRelease", 2));
    score = apply(score, (s) => fx.toggleHarmonic(s, at(0, 0, 2), "natural"));
    score = apply(score, (s) => fx.togglePickStroke(s, sel, true));
    score = apply(score, (s) => fx.toggleTremolo(s, sel, 2));
    score = apply(score, (s) => fx.setChord(s, at(0, 0), "Am7"));
    score = apply(score, (s) => fx.setText(s, at(0, 0), "let it ring"));
    const back = importer.ScoreLoader.loadScoreFromBytes(new exporter.Gp7Exporter().export(score, settings), settings);
    const beat = ops.beatOf(back, at(0, 0))!;
    const note = beat.notes[0];
    assertEquals(note.slideOutType, model.SlideOutType.OutDown);
    assert((note.bendPoints?.length ?? 0) > 1);
    assertEquals(note.harmonicType, model.HarmonicType.Natural);
    assertEquals(beat.pickStroke, model.PickStroke.Down);
    assertEquals(beat.tremoloPicking?.marks, 2);
    assertEquals(back.tracks[0].staves[0].chords?.get(beat.chordId!)?.name, "Am7");
    assertEquals(beat.text, "let it ring");

    // The same action takes each one away
    score = apply(score, (s) => fx.togglePickStroke(s, sel, true));
    score = apply(score, (s) => fx.toggleTremolo(s, sel, 2));
    score = apply(score, (s) => fx.setChord(s, at(0, 0), ""));
    const plain = ops.beatOf(score, at(0, 0))!;
    assertEquals([plain.pickStroke, plain.tremoloPicking?.marks ?? 0, plain.chordId], [model.PickStroke.None, 0, null]);
    // Rests take none
    assert(fx.togglePickStroke(score, { place: at(0, 1), anchor: null }, true).error);
});

Deno.test("R24 tracks: add, set strings and capo, duplicate and delete, keeping the notes", () => {
    let score = guitar(2);
    score = apply(score, (s) => ops.setFret(s, at(0, 0, 1), 3));
    score = apply(score, (s) => form.addTrack(s, form.TRACK_PRESETS.bass, settings));
    assertEquals(score.tracks.length, 2);
    assertEquals(score.tracks[1].staves[0].tuning, [43, 38, 33, 28]);
    assertEquals(ops.durationProblems(score, 1).length, 0);
    assertEquals(ops.beatOf(score, { ...at(0, 0), track: 1 })!.notes.length, 0);
    // Distinct sound channels, so both are heard
    assert(score.tracks[0].playbackInfo.primaryChannel !== score.tracks[1].playbackInfo.primaryChannel);

    score = apply(score, (s) => form.setupTrack(s, 0, { name: "Seven", program: 29, tuning: [64, 59, 55, 50, 45, 40, 35], capo: 2 }));
    assertEquals(score.tracks[0].staves[0].tuning.length, 7);
    assertEquals(score.tracks[0].staves[0].capo, 2);
    assertEquals(notes(score, 0, 0), [[1, 3]]);
    // A note on a string that would go stops the change
    score = apply(score, (s) => ops.setFret(s, at(0, 1, 4), 2));
    assert(form.setupTrack(score, 0, { name: "Bass", program: 33, tuning: [43, 38], capo: 0 }).error);

    score = apply(score, (s) => form.duplicateTrack(s, 0, settings));
    assertEquals(score.tracks.length, 3);
    assertEquals(score.tracks[1].name, "Seven (copy)");
    score = apply(score, (s) => form.deleteTrack(s, 2));
    assertEquals(score.tracks.map((track) => track.name), ["Seven", "Seven (copy)"]);
});

Deno.test("each key runs one action of the editor", () => {
    const owners = new Map<string, string>();
    for (const item of ACTIONS) {
        for (const key of item.keys) {
            assertEquals(owners.get(key), undefined, `${key}: ${owners.get(key)} and ${item.id}`);
            owners.set(key, item.id);
        }
    }
});

Deno.test("chords: names from notes, fingerings on the strings and scale diagrams", () => {
    // A minor with its open strings, C over E, a power chord, a dominant seventh without fifth
    assertEquals(chords.detectChord([45, 52, 57, 60, 64]), "Am");
    assertEquals(chords.detectChord([40, 48, 55, 60]), "C/E");
    assertEquals(chords.detectChord([40, 47]), "E5");
    assertEquals(chords.detectChord([43, 53, 59]), "G7");
    assertEquals(chords.detectChord([60]), null);
    assertEquals(chords.parseChord("F#m7")?.tones.sort((a, b) => a - b), [1, 4, 6, 9]);
    assertEquals(chords.parseChord("Xyz"), null);

    // Standard tuning from the lowest string: the usual open shapes come first
    const tuning = [40, 45, 50, 55, 59, 64];
    assertEquals(chords.fingerings("Am", tuning)[0], [-1, 0, 2, 2, 1, 0]);
    assertEquals(chords.fingerings("E", tuning)[0], [0, 2, 2, 1, 0, 0]);
    assert(chords.fingerings("Am", tuning, 15, 200).some((frets) => frets.join() === "5,7,7,5,5,5"));

    const mark = { root: 9, scale: "minorPentatonic", position: 5 };
    assertEquals(chords.readScale(chords.scaleText(mark)), mark);
    assertEquals(chords.scaleDots(mark, tuning).filter((dot) => dot.root).length, 3);
});

Deno.test("chords in the score: name, detect, go through fingerings, scale and lyrics", () => {
    let score = guitar(2);
    // A minor on beat 1, written by hand
    for (const [string, fret] of [[2, 0], [3, 2], [4, 2], [5, 1], [6, 0]]) {
        score = apply(score, (s) => ops.setFret(s, at(0, 0, string), fret));
    }
    score = apply(score, (s) => fx.detectChordAt(s, { place: at(0, 0), anchor: null }));
    const chordOf = (s: Score) => s.tracks[0].staves[0].chords?.get(ops.beatOf(s, at(0, 0))!.chordId!);
    assertEquals(chordOf(score)?.name, "Am");
    assert(fx.detectChordAt(score, { place: at(0, 1), anchor: null }).error);

    score = apply(score, (s) => fx.nextFingering(s, at(0, 0)));
    assertEquals(chordOf(score)?.name, "Am");
    assertEquals(chordOf(score)?.showDiagram, true);
    const second = fx.beatFrets(score, at(0, 0));
    assert(second.join() !== "-1,0,2,2,1,0");
    score = apply(score, (s) => fx.nextFingering(s, at(0, 0), -1));
    assertEquals(fx.beatFrets(score, at(0, 0)), [-1, 0, 2, 2, 1, 0]);
    // The diagrams of the fingerings left behind go
    assertEquals(score.tracks[0].staves[0].chords?.size, 1);

    score = apply(score, (s) => fx.editChord(s, at(0, 1), "Dm", false));
    assertEquals(ops.beatOf(score, at(0, 1))!.chordId !== null, true);

    score = apply(score, (s) => fx.setScale(s, at(1, 0), { root: 9, scale: "minorPentatonic", position: 5 }));
    assertEquals(ops.beatOf(score, at(1, 0))!.text, "Scale: A minor pentatonic @5");

    score = apply(score, (s) => ops.setFret(s, at(1, 1, 1), 3));
    score = apply(score, (s) => fx.setLyrics(s, 0, "hel-lo world", 0));
    assertEquals(ops.beatOf(score, at(0, 0))!.lyrics?.[0], "hel-");
    // Two beats with notes: the last word waits for a note
    assertEquals(fx.readLyrics(score, 0).text, "hel-lo");
    const back = importer.ScoreLoader.loadScoreFromBytes(new exporter.Gp7Exporter().export(score, settings), settings);
    assertEquals(back.tracks[0].staves[0].chords?.get(ops.beatOf(back, at(0, 0))!.chordId!)?.name, "Am");
});

Deno.test("CA-R26 notes picked one by one and the beats of a range are what a change acts on", () => {
    let score = guitar();
    score = apply(score, (s) => ops.setFret(s, at(0, 0, 1), 3));
    score = apply(score, (s) => ops.setFret(s, at(0, 0, 2), 5));
    score = apply(score, (s) => ops.setFret(s, at(0, 2, 1), 7));
    score = apply(score, (s) => ops.setFret(s, at(0, 3, 3), 2));

    // Nothing selected: the note of the cursor
    assertEquals(ops.selectedNotes(score, { place: at(0, 0, 2), anchor: null }), [at(0, 0, 2)]);

    // A range: every note of its beats, on every string
    const range = ops.selectedNotes(score, { place: at(0, 2, 6), anchor: { bar: 0, beat: 0 } });
    assertEquals(range.map((p) => [p.beat, p.string]), [[0, 2], [0, 1], [2, 1]]);

    // Picks: only those notes, and only their beats, wherever the cursor is
    let selection: import("../../src/features/writer/score-ops.ts").Selection = { place: at(0, 1, 6), anchor: null, picks: [] };
    selection.picks = ops.togglePick(selection, { bar: 0, beat: 3, string: 3 });
    selection.picks = ops.togglePick(selection, { bar: 0, beat: 0, string: 1 });
    selection.picks = ops.togglePick(selection, { bar: 0, beat: 2, string: 1 });
    selection.picks = ops.togglePick(selection, { bar: 0, beat: 2, string: 1 });
    assertEquals(ops.selectedNotes(score, selection).map((p) => [p.beat, p.string]), [[0, 1], [3, 3]]);
    assertEquals(ops.selectedBeats(score, selection).map((beat) => beat.index), [0, 3]);
    selection = { ...selection, place: at(0, 0, 1) };
    score = apply(score, (s) => ops.setDuration(s, selection, 8));
    assertEquals([0, 1, 2, 3].map((beat) => ops.beatOf(score, at(0, beat))!.duration), [8, 4, 4, 8]);
});

Deno.test("CA-R31 chord names are read in any case and written as usual", () => {
    for (
        const [typed, written] of [["am7", "Am7"], ["AM7", "Amaj7"], ["Am7", "Am7"], ["cmaj7", "Cmaj7"], ["bb", "Bb"], ["d/f#", "D/F#"], ["e", "E"], ["F#m", "F#m"], ["gsus4", "Gsus4"], ["AM", "A"]]
    ) {
        assertEquals(chords.chordName(typed), written, typed);
        assert(chords.fingerings(typed, [40, 45, 50, 55, 59, 64]).length > 0, typed);
    }
    assertEquals(chords.parseChord("am")!.tones, chords.parseChord("Am")!.tones);
    assertEquals(chords.chordName("Hm7"), null);
});

Deno.test("CA-R27 pasting goes by time: over the next bar, making room, and adding bars at the end", () => {
    const tex = (bars: string[]) =>
        importer.ScoreLoader.loadAlphaTex([`\\track "Guitar" {instrument 25} \\staff{tabs}`, `\\tuning (E4 B3 G3 D3 A2 E2)`, `\\ts 4 4 \\tempo 120`, bars.join(" | ")].join("\n"), settings);
    const figures = (score: Score, bar: number) =>
        ops.staffOf(score, at(bar, 0)).bars[bar].voices[0].beats.map((beat) => `${beat.duration}${beat.isRest ? "r" : `:${beat.notes.map((note) => note.fret).join("+")}`}`).join(" ");
    const full = (score: Score) => assertEquals(ops.durationProblems(score, 0, 0), []);
    let score = tex(["1.6.8 2.6.8 3.6.8 4.6.8 5.6.8 6.6.8 7.6.8 8.6.8", "r.1", "r.1"]);
    const clip = ops.copyBeats(score, { place: at(0, 3), anchor: { bar: 0, beat: 0 } });

    // Two beats are left in the bar: the other two go on into the next one, the rest of it is rests
    score = apply(score, (s) => ops.pasteBeats(s, at(0, 6), clip, settings));
    assertEquals(figures(score, 0), "8:1 8:2 8:3 8:4 8:5 8:6 8:1 8:2");
    assertEquals(figures(score, 1), "8:3 8:4 4r 2r");
    full(score);

    // Over a longer beat, what is left of it stays as rests and the beats after keep their time
    score = tex(["1.6.2 2.6.4 3.6.4", "r.1"]);
    score = apply(score, (s) => ops.pasteBeats(s, at(0, 0), ops.copyBeats(tex(["5.6.8 6.6.8 r.2 r.4"]), { place: at(0, 0), anchor: null }), settings));
    assertEquals(figures(score, 0), "8:5 8r 4r 4:2 4:3");
    full(score);

    // Making room: what came after moves later, into the next bars
    score = tex(["1.6.4 2.6.4 3.6.4 4.6.4", "5.6.4 6.6.4 7.6.4 8.6.4"]);
    const two = ops.copyBeats(score, { place: at(0, 1), anchor: { bar: 0, beat: 0 } });
    let outcome = ops.pasteBeats(score, at(0, 2), two, settings, true);
    assertEquals(outcome.needBars! > 0, true);
    form.insertBars(score, score.masterBars.length, outcome.needBars!);
    score = apply(score, (s) => ops.pasteBeats(s, at(0, 2), two, settings, true));
    assertEquals(figures(score, 0), "4:1 4:2 4:1 4:2");
    assertEquals(figures(score, 1), "4:3 4:4 4:5 4:6");
    assertEquals(figures(score, 2), "4:7 4:8 2r");
    full(score);

    // At the end of the track, bars are asked for
    outcome = ops.pasteBeats(score, at(score.masterBars.length - 1, 2), two, settings);
    assertEquals(outcome.error === undefined, false);
});

Deno.test("CA-R30 every button of the writing bar is an action, and the marks of the rows survive a save", () => {
    const ids = new Set(ACTIONS.map((item) => item.id));
    for (const row of TOOL_ROWS) {
        for (const button of row.buttons) {
            assert(ids.has(button.action), `${row.id}: ${button.action}`);
        }
    }

    let score = guitar(4);
    score = apply(score, (s) => ops.setFret(s, at(0, 0, 1), 3));
    score = apply(score, (s) => ops.setFret(s, at(0, 0, 2), 5));
    const both = { place: at(0, 0, 1), anchor: { bar: 0, beat: 0 } };
    score = apply(score, (s) => mk.toggleTenuto(s, both));
    score = apply(score, (s) => mk.setFinger(s, both, "left", 2));
    score = apply(score, (s) => mk.toggleStringNumber(s, { place: at(0, 0, 2), anchor: null }));
    score = apply(score, (s) => mk.toggleOttava(s, both, "8va"));
    score = apply(score, (s) => mk.setStems(s, both, "down"));
    score = apply(score, (s) => fx.setDynamics(s, both, "pp"));
    score = apply(score, (s) => mk.setKeySignature(s, 1, -3, true));
    score = apply(score, (s) => mk.setTripletFeel(s, 2, model.TripletFeel.Triplet8th));
    score = apply(score, (s) => mk.toggleSimile(s, at(3, 0), false));
    score = apply(score, (s) => mk.toggleDirection(s, 2, model.Direction.TargetSegno));

    // Written to Guitar Pro and read again
    const saved = importer.ScoreLoader.loadScoreFromBytes(new exporter.Gp7Exporter().export(score, settings), settings);
    const beat = ops.beatOf(saved, at(0, 0))!;
    assertEquals(beat.notes.map((note) => note.accentuated), [model.AccentuationType.Tenuto, model.AccentuationType.Tenuto]);
    assertEquals(beat.notes.map((note) => note.leftHandFinger), [2, 2]);
    assertEquals(beat.notes.map((note) => note.showStringNumber).sort(), [false, true]);
    assertEquals(beat.ottava, model.Ottavia._8va);
    assertEquals(beat.preferredBeamDirection, 1);
    assertEquals(beat.dynamics, model.DynamicValue.PP);
    const bars = saved.tracks[0].staves[0].bars;
    assertEquals(bars.map((bar) => bar.keySignature), [0, -3, -3, -3]);
    assertEquals(bars[1].keySignatureType, model.KeySignatureType.Minor);
    assertEquals(saved.masterBars.map((bar) => bar.tripletFeel), [0, 0, 2, 2]);
    assertEquals(bars[3].simileMark, model.SimileMark.Simple);
    assert(saved.masterBars[2].directions?.has(model.Direction.TargetSegno));

    // The same again takes them out
    score = apply(score, (s) => mk.toggleTenuto(s, both));
    score = apply(score, (s) => mk.toggleOttava(s, both, "8va"));
    score = apply(score, (s) => mk.toggleDirection(s, 2, model.Direction.TargetSegno));
    assertEquals(ops.beatOf(score, at(0, 0))!.notes.map((note) => note.accentuated), [0, 0]);
    assertEquals(ops.beatOf(score, at(0, 0))!.ottava, model.Ottavia.Regular);
    assert(!score.masterBars[2].directions?.size);
    // A simile needs a bar before it, and the clef stays until the next change
    assertEquals(mk.toggleSimile(score, at(0, 0), false).error, "The first bar has no bar before to repeat");
    score = apply(score, (s) => mk.setClef(s, at(2, 0), model.Clef.F4));
    assertEquals(score.tracks[0].staves[0].bars.map((bar) => bar.clef), [model.Clef.G2, model.Clef.G2, model.Clef.F4, model.Clef.F4]);
});
