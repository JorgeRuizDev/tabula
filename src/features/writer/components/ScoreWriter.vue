<script setup lang="ts">
/**
 * Writing the Guitar Pro file of a song (F12–F17, phase 9), over the rehearsal view: the
 * bottom bar, the chords, the mixer and the synthesizer stay as they are while writing.
 * Apart from the project editor (/tab/:id/edit), which keeps sync, cues, pitch and strumming.
 *
 * The draft lives in this browser and is saved on every change (useDraft). The song keeps its
 * score file until the musician uses the draft as its score or saves it as a new arrangement.
 * This component holds the score, the cursor and the history, and runs the actions on them.
 */
import * as alphaTab from "@coderline/alphatab";
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import CommandPalette, { type Command } from "./CommandPalette.vue";
import ChordDialog from "./ChordDialog.vue";
import DraftConfirm from "./DraftConfirm.vue";
import FavoritesBar from "./FavoritesBar.vue";
import FretDiagram from "./FretDiagram.vue";
import PromptDialog from "./PromptDialog.vue";
import ScaleDialog from "./ScaleDialog.vue";
import WriterKeys from "./WriterKeys.vue";
import WriterHead from "./WriterHead.vue";
import WriterToolbar from "./WriterToolbar.vue";
import * as chords from "../chords.ts";
import { isTextField } from "../../player/shortcuts.ts";
import { type Action, actionById, actionForKey, ACTIONS, keyLabel, keyOf, keysOf } from "../actions.ts";
import { BEAT_CHANGES, HEARD, NOTE_CHANGES, NOTE_MARKS, ON_SELECTED_NOTES, onEveryNote, toggleOnNotes } from "../changes.ts";
import { emptyOverlay, overlayFor, renderedBeat } from "../cursor.ts";
import { describePlace, marksAtCursor, pressedButtons } from "../cursor-state.ts";
import { helpGroups } from "../help.ts";
import { History, type State } from "../history.ts";
import { type Question, questionFor } from "../questions.ts";
import * as ops from "../score-ops.ts";
import * as fx from "../score-effects.ts";
import * as form from "../score-form.ts";
import * as mk from "../score-marks.ts";
import type { Outcome, Place, Selection } from "../score-ops.ts";
import { type DraftDoc, useDraft } from "../composables/useDraft.ts";
import { useScorePointer } from "../composables/useScorePointer.ts";
import { useWriterTools } from "../composables/useWriterTools.ts";

type Score = alphaTab.model.Score;

const props = defineProps<{
    api: alphaTab.AlphaTabApi;
    /** The element around the drawn score, where the cursor is drawn */
    host: HTMLElement;
    songId: string;
    /** The track the view shows first */
    track: number;
    playing: boolean;
    /** Height of the page header over the score, when it is fixed there: the bar sticks under it */
    headerHeight: number;
}>();
const emit = defineEmits<{
    /** Draw this score in the view, in place of the one it has */
    render: [score: Score];
    /** Show this track */
    track: [index: number];
    rehearse: [];
}>();

const settings = new alphaTab.Settings();
const INVERT_KEY = "score-editor-invert-duration";
const HEAR_KEY = "score-editor-hear";
/** Editing, clicks and keys are the writer's; listening, they are rehearsal's (M switches) */
const MODE_KEY = "tabula:writer-mode";
/** Time to type the second digit of a fret, in ms (Q10) */
const SECOND_DIGIT = 1200;

// Not reactive: alphaTab owns these objects. `version` tells the page that they changed.
let score: Score | null = null;
let json = "";
const doc: DraftDoc = {
    get score() {
        return score;
    },
    set score(value) {
        score = value;
    },
    get json() {
        return json;
    },
    set json(value) {
        json = value;
    },
};
let clipboard: Map<string, unknown>[] = [];
let barClip: form.BarClip | null = null;
let lastClip: "beats" | "bars" | null = null;
/** The first digit of a fret, while a second one can still come */
let pendingDigit: { place: Place; value: number; time: number } | null = null;
const history = new History<Selection>();
const version = ref(0);

const selection = ref<Selection>({ place: { track: 0, staff: 0, voice: 0, bar: 0, beat: 0, string: 1 }, anchor: null });
const message = reactive({ text: "", error: false });
const invertDuration = ref(localStorage.getItem(INVERT_KEY) !== "false");
const hear = ref(localStorage.getItem(HEAR_KEY) !== "false");
const mode = ref<"edit" | "play">(localStorage.getItem(MODE_KEY) === "play" ? "play" : "edit");
const palette = ref<"search" | "context" | null>(null);
const pinned = ref(false);
const confirming = ref<"apply" | "applyCopy" | "discard" | null>(null);
const showHelp = ref(false);
const showProblems = ref(false);
const busy = ref(false);
const pendingText = ref("");
const prompt = ref<Question | null>(null);
const chordDialog = ref<{ name: string; diagram: boolean; place: Place } | null>(null);
const scaleDialog = ref<{ mark: chords.ScaleMark; place: Place } | null>(null);
const cellBox = ref<HTMLElement>();
const overlay = reactive(emptyOverlay());

function say(text: string, error = false) {
    message.text = text;
    message.error = error;
}

const draft = useDraft({ songId: props.songId, settings, doc, history, selection, track: () => props.track, version, busy, say, render, afterChange });
const { loading, loadError, base, otherDrafts, recovered, saveState, saveLabel, onOtherBase, save, download } = draft;
const tools = useWriterTools({ run: (id) => run(id), say, invertDuration });

// ---------------------------------------------------------------- What the page shows

const place = computed(() => selection.value.place);

const info = computed(() => {
    version.value;
    return score ? describePlace(score, place.value) : null;
});

const pressed = computed(() => {
    version.value;
    return pressedButtons(marksAtCursor(score, place.value));
});

const problems = computed(() => {
    version.value;
    return score ? ops.durationProblems(score, place.value.track, place.value.staff) : [];
});

const selectionSize = computed(() => {
    version.value;
    const sel = selection.value;
    if (!score) return 0;
    if (sel.picks?.length && !sel.anchor) return sel.picks.length;
    return sel.anchor ? ops.selectedBeats(score, sel).length : 0;
});

/** Open notes from the lowest string of the track of the cursor */
const tuning = computed(() => {
    version.value;
    return score ? [...ops.staffOf(score, place.value).tuning].reverse() : [];
});

/** What the actions of the palette act on */
const target = computed(() => {
    version.value;
    const sel = selection.value;
    if (sel.picks?.length && !sel.anchor) return `${selectionSize.value} picked notes`;
    if (sel.anchor) return `${selectionSize.value} selected beats`;
    if (!info.value) return "";
    return info.value.hasNote ? `the note on string ${info.value.line}` : `beat ${info.value.beat} of bar ${info.value.bar}`;
});

const help = computed(() => helpGroups(invertDuration.value));

// ---------------------------------------------------------------- The view

/**
 * The view draws the score of the draft. The new sound puts the player back at the start:
 * once it is ready, it goes back to where it was, and plays on if it was playing.
 */
function render() {
    if (!score) return;
    const api = props.api;
    const wasPlaying = props.playing;
    const tick = api.tickPosition;
    emit("render", score);
    let registering = true;
    const goOn = () => {
        if (registering) return;
        api.playerReady.off(goOn);
        // After the view's own handling of the new sound
        setTimeout(() => {
            if (wasPlaying) {
                api.tickPosition = tick;
                if (api.playerState !== alphaTab.synth.PlayerState.Playing) api.play();
            } else {
                // Stopped, it starts from the cursor, which may have moved with the change
                seekToCursor(tick);
            }
        }, 0);
    };
    api.playerReady.on(goOn);
    registering = false;
}

function drawCursor(scroll = false) {
    Object.assign(overlay, overlayFor(props.api, props.host, score, selection.value));
    if (scroll) nextTick(() => cellBox.value?.scrollIntoView({ block: "nearest", inline: "nearest" }));
}

function forgetDigit() {
    pendingDigit = null;
    pendingText.value = "";
}

const pointer = useScorePointer({
    api: props.api,
    host: props.host,
    doc,
    selection,
    writing: () => mode.value === "edit",
    hearing: () => hear.value,
    playing: () => props.playing,
    say,
    moved: forgetDigit,
    drawCursor,
    showTrack: (track) => emit("track", track),
});

/** The playback starts where the cursor is */
function seekToCursor(fallback?: number) {
    if (props.playing) return;
    const beat = renderedBeat(props.api, place.value);
    const cache = props.api.tickCache;
    try {
        if (beat && cache) props.api.tickPosition = cache.getBeatStart(beat);
        else if (fallback !== undefined) props.api.tickPosition = fallback;
    } catch {
        // The sound of the new score is still being made
        if (fallback !== undefined) props.api.tickPosition = fallback;
    }
}

/** Play the beat of the cursor as it is written (R27) */
function audition() {
    if (!hear.value || props.playing || !score) return;
    const beat = ops.beatOf(score, place.value);
    if (!beat || beat.isRest || !beat.notes.length) return;
    try {
        props.api.playBeat(beat);
    } catch {
        // The sound font is still loading
    }
}

// ---------------------------------------------------------------- Changes

function snapshot(): State<Selection> {
    return { json, selection: JSON.parse(JSON.stringify(selection.value)) };
}

/**
 * One operation as one step of the history. A failed one changes nothing and says why.
 * @param options.merge Join the step before, for the second digit of a fret
 * @param options.listen Play the beat once done
 */
function commit(label: string, change: (score: Score) => Outcome, options: { merge?: boolean; listen?: boolean } = {}): boolean {
    if (!score || busy.value) return false;
    const before = snapshot();
    let outcome: Outcome;
    try {
        outcome = change(score);
    } catch (e) {
        // Whatever it touched goes back
        score = alphaTab.model.JsonConverter.jsonToScore(json, settings);
        say(e instanceof Error ? e.message : String(e), true);
        render();
        return false;
    }
    if (outcome.error) {
        say(outcome.error, true);
        return false;
    }
    const settled = ops.settle(outcome.score ?? score, settings);
    score = settled.score;
    json = settled.json;
    history.record(before, label, options.merge);
    const next = ops.clampPlace(score, outcome.place ?? place.value);
    const kept = outcome.anchor === undefined;
    selection.value = { place: next, anchor: kept ? selection.value.anchor : outcome.anchor ?? null, picks: kept ? selection.value.picks : undefined };
    say(label);
    afterChange();
    if (next.track !== props.track) emit("track", next.track);
    if (options.listen) audition();
    return true;
}

function afterChange(save = true) {
    version.value++;
    render();
    if (save) draft.scheduleSave();
}

/** Undo or redo one step, by the history's name for it */
async function travel(back: boolean) {
    if (busy.value) return;
    busy.value = true;
    try {
        const label = back ? history.undoLabel : history.redoLabel;
        const state = await (back ? history.undo(snapshot()) : history.redo(snapshot()));
        if (!state) return say(back ? "Nothing to undo" : "Nothing to redo", true);
        restore(state);
        say(`${back ? "Undone" : "Redone"}: ${label}`);
    } finally {
        busy.value = false;
    }
}
const undo = () => travel(true);
const redo = () => travel(false);

function restore(state: State<Selection>) {
    json = state.json;
    score = alphaTab.model.JsonConverter.jsonToScore(json, settings);
    selection.value = { place: ops.clampPlace(score, state.selection.place), anchor: state.selection.anchor };
    forgetDigit();
    afterChange();
    if (place.value.track !== props.track) emit("track", place.value.track);
}

// ---------------------------------------------------------------- Moving and selecting

function moveTo(p: Partial<Place>, extend = false) {
    if (!score) return;
    const here = place.value;
    const anchor = extend ? selection.value.anchor ?? { bar: here.bar, beat: here.beat } : null;
    selection.value = { place: ops.clampPlace(score, { ...here, ...p }), anchor };
    forgetDigit();
    drawCursor(true);
    seekToCursor();
}

function moveBeat(offset: number, extend = false) {
    const here = place.value;
    const next = ops.step(ops.staffOf(score!, here), here.voice, here, offset);
    if (next) return moveTo(next, extend);
    // From the last beat of the score, a new bar is added
    if (offset > 0 && !extend && here.bar === score!.masterBars.length - 1) {
        commit("Bar added at the end", ops.appendBar);
        return moveTo({ bar: here.bar + 1, beat: 0 });
    }
    say(offset > 0 ? "This is the last beat" : "This is the first beat", true);
}

function moveBar(offset: number, extend = false) {
    const bar = place.value.bar + offset;
    if (bar < 0 || bar >= score!.masterBars.length) return say(offset > 0 ? "This is the last bar" : "This is the first bar", true);
    if (!extend) return moveTo({ bar, beat: 0 });
    // Selecting by bars: to the end of the next bar, or the start of the one before
    const beats = ops.voiceOf(score!, { ...place.value, bar })?.beats.length ?? 1;
    moveTo({ bar, beat: offset > 0 ? beats - 1 : 0 }, true);
}

function moveString(offset: number) {
    const string = place.value.string + offset;
    if (string >= 1 && string <= ops.stringCount(ops.staffOf(score!, place.value))) return moveTo({ string });
    say(offset > 0 ? "This is the highest string" : "This is the lowest string", true);
}

function selectAll() {
    const all = ops.positions(ops.staffOf(score!, place.value), place.value.voice);
    selection.value = { place: { ...place.value, ...all[all.length - 1] }, anchor: all[0] };
    drawCursor();
    say(`${all.length} beats selected`);
}

function switchVoice(voice: number) {
    if (!score) return;
    const there = { ...place.value, voice };
    const missing = ops.staffOf(score, there).bars.some((bar) => bar.voices.length <= voice);
    if (missing && !commit(`Voice ${voice + 1} added`, (s) => ops.ensureVoice(s, there, voice))) return;
    selection.value = { place: ops.clampPlace(score!, there), anchor: null };
    version.value++;
    drawCursor();
    say(`Voice ${voice + 1}`);
}

/** The view shows another track: the cursor goes there */
watch(() => props.track, (track) => {
    if (!score || track === place.value.track || !score.tracks[track]) return;
    selection.value = { place: ops.clampPlace(score, { ...place.value, track, staff: 0, voice: 0 }), anchor: null };
    version.value++;
});

// ---------------------------------------------------------------- Actions

/** Why an action cannot run now, null when it can */
function unavailable(item: Action): string | null {
    version.value;
    if (!score || !info.value) return "The score is loading";
    const { strings, hasNote } = info.value;
    const p = place.value;
    switch (item.id) {
        case "undo":
            return history.canUndo ? null : "Nothing to undo";
        case "redo":
            return history.canRedo ? null : "Nothing to redo";
        case "paste":
            return clipboard.length || barClip ? null : "Copy or cut beats or bars first";
        case "fillRests": {
            const short = problems.value.some((problem) => problem.bar === p.bar && problem.voice === p.voice && problem.actual < problem.expected);
            return short ? null : "Nothing is missing in this bar";
        }
        case "deleteBar":
            return score.masterBars.length > 1 ? null : "A score keeps at least one bar";
        case "deleteTrack":
            return score.tracks.length > 1 ? null : "A score keeps at least one track";
        case "trackSettings":
            return score.tracks[p.track].staves[0].isPercussion ? "Drum tracks keep their kit" : null;
        case "fret":
            return strings ? null : "This track has no strings";
        case "apply":
        case "applyCopy":
        case "discard":
            return draft.changed.value || onOtherBase.value ? null : "There are no changes";
    }
    if (item.scope !== "note") return null;
    if (!strings) return "This track has no strings";
    if (hasNote) return null;
    // A technique goes on the selected notes, wherever the cursor is
    const sel = selection.value;
    const picked = !!(sel.anchor || sel.picks?.length);
    const onSelected = (NOTE_MARKS[item.id] || ON_SELECTED_NOTES.has(item.id)) && picked && ops.selectedNotes(score, sel).some((at) => ops.noteOf(score!, at));
    return onSelected || (item.id === "deleteNote" && sel.picks?.length) ? null : "There is no note on this string";
}

const commands = computed<Command[]>(() => {
    version.value;
    const context = palette.value === "context";
    return ACTIONS.filter((item) => !context || item.context).map((item) => ({
        id: item.id,
        label: item.label,
        keys: keysOf(item, invertDuration.value).map((key) => keyLabel(key)),
        disabled: unavailable(item),
    }));
});

function setInvert(value: boolean) {
    invertDuration.value = value;
    localStorage.setItem(INVERT_KEY, String(value));
}

function setHear(value: boolean) {
    hear.value = value;
    localStorage.setItem(HEAR_KEY, String(value));
    say(value ? "The notes sound while writing" : "The notes are silent while writing");
}

/** A digit typed on the cursor: a fret, or the first digit of one from 10 up */
function typeDigit(digit: number) {
    const now = performance.now();
    const p = place.value;
    const highest = ops.maxFret(ops.staffOf(score!, p));
    const first = pendingDigit;
    const samePlace = first && (["track", "voice", "bar", "beat", "string"] as const).every((key) => first.place[key] === p[key]);
    const fret = first ? first.value * 10 + digit : NaN;
    if (samePlace && first.value > 0 && now - first.time < SECOND_DIGIT && fret <= highest) {
        forgetDigit();
        commit(`Fret ${fret}`, (s) => ops.setFret(s, p, fret), { merge: true, listen: true });
        return;
    }
    if (!commit(`Fret ${digit}`, (s) => ops.setFret(s, p, digit), { listen: true })) return;
    pendingDigit = digit > 0 && digit * 10 <= highest ? { place: { ...p }, value: digit, time: now } : null;
    pendingText.value = pendingDigit ? `${digit}… type another digit for ${digit}0–${Math.min(digit * 10 + 9, highest)}` : "";
}

/** The copied beats from the cursor; when the track ends first, bars are added for them */
function pasteHere(s: Score, p: Place, insert: boolean): Outcome {
    const outcome = ops.pasteBeats(s, p, clipboard, settings, insert);
    if (!outcome.needBars) return outcome;
    form.insertBars(s, s.masterBars.length, outcome.needBars);
    return { ...ops.pasteBeats(s, p, clipboard, settings, insert), structural: true };
}

/** The figures of the copied beats on the beats from the cursor, which keep their notes */
function pasteRhythm(s: Score, p: Place): Outcome {
    const staff = ops.staffOf(s, p);
    const beats = ops.positions(staff, p.voice).filter((at) => ops.comparePositions(at, p) >= 0).slice(0, clipboard.length);
    beats.forEach((at, i) => {
        const beat = ops.beatOf(s, { ...p, ...at })!;
        const copied = clipboard[i];
        beat.duration = copied.get("duration") as number;
        beat.dots = copied.get("dots") as number;
        beat.tupletNumerator = (copied.get("tupletnumerator") as number) ?? -1;
        beat.tupletDenominator = (copied.get("tupletdenominator") as number) ?? -1;
    });
    return {};
}

/** "bar 3" or "bars 3–5", for the names of the changes */
function barsName(from: number, to: number, capital = false) {
    const name = from === to ? `bar ${from + 1}` : `bars ${from + 1}–${to + 1}`;
    return capital ? name[0].toUpperCase() + name.slice(1) : name;
}

const pluralBars = (count: number) => `${count} bar${count > 1 ? "s" : ""}`;

function run(idOf: string) {
    if (!score) return;
    const item = actionById.get(idOf);
    const why = item && unavailable(item);
    if (why && idOf !== "fret") return say(why, true);
    const p = place.value;
    const sel = selection.value;
    if (!idOf.startsWith("fret")) forgetDigit();
    const tuplet = /^tuplet(\d)$/.exec(idOf)?.[1];
    if (tuplet) return commit(`Group of ${tuplet}`, (s) => ops.toggleTuplet(s, p, Number(tuplet)));
    const figure = /^duration(\d+)$/.exec(idOf)?.[1];
    if (figure) return commit(`Figure 1/${figure}`, (s) => ops.setDuration(s, sel, Number(figure)));
    const voice = /^voice(\d)$/.exec(idOf)?.[1];
    if (voice) return switchVoice(Number(voice) - 1);
    if (NOTE_CHANGES[idOf]) {
        const [label, change] = NOTE_CHANGES[idOf];
        const onNote = (s: Score, at: Place) => change(s, at, settings);
        const has = NOTE_MARKS[idOf];
        const listen = HEARD.has(idOf);
        // A technique goes on every selected note; the other changes act on the cursor
        if (has && ops.selectedNotes(score, sel).length > 1) return commit(label, (s) => toggleOnNotes(s, sel, has, onNote), { listen });
        return commit(label, (s) => onNote(s, p), { listen });
    }
    if (BEAT_CHANGES[idOf]) {
        const [label, change] = BEAT_CHANGES[idOf];
        return commit(label, (s) => change(s, sel, settings));
    }
    const dynamic = /^dynamic-(\w+)$/.exec(idOf)?.[1];
    if (dynamic) return commit(`Dynamics ${dynamic}`, (s) => fx.setDynamics(s, sel, dynamic as fx.Dynamic));
    const ottava = /^ottava(\w+)$/.exec(idOf)?.[1];
    if (ottava) return commit(ottava, (s) => mk.toggleOttava(s, sel, ottava as mk.OttavaName));
    const question = questionFor(idOf, score, p, sel, settings);
    if (question) return void (prompt.value = question);
    const [fromBar, toBar] = form.selectedBars(sel);
    switch (idOf) {
        case "previousBeat":
            return moveBeat(-1);
        case "nextBeat":
            return moveBeat(1);
        case "stringUp":
            return moveString(1);
        case "stringDown":
            return moveString(-1);
        case "previousBar":
            return moveBar(-1);
        case "nextBar":
            return moveBar(1);
        case "firstBeat":
            return moveTo({ beat: 0 });
        case "lastBeat":
            return moveTo({ beat: info.value!.beats - 1 });
        case "selectLeft":
            return moveBeat(-1, true);
        case "selectRight":
            return moveBeat(1, true);
        case "selectBarLeft":
            return moveBar(-1, true);
        case "selectBarRight":
            return moveBar(1, true);
        case "selectAll":
            return selectAll();
        case "undo":
            return undo();
        case "redo":
            return redo();
        case "deleteNote":
            if (sel.picks?.length && !sel.anchor) {
                return commit("Notes deleted", (s) => {
                    const outcome = onEveryNote(s, sel, (on, at) => ops.deleteNote(on, at));
                    return outcome.error ? outcome : { anchor: null };
                });
            }
            if (sel.anchor) return commit("Notes deleted", (s) => ops.makeRests(s, sel));
            return commit("Note deleted", (s) => ops.deleteNote(s, p));
        case "deleteNoteBack":
            if (commit("Note deleted", (s) => ops.deleteNote(s, p))) moveBeat(-1);
            return;
        case "deleteBeat":
            return commit(sel.anchor ? "Beats deleted" : "Beat deleted", (s) => ops.deleteBeats(s, sel));
        case "copy":
            clipboard = ops.copyBeats(score, sel);
            lastClip = "beats";
            return say(`${clipboard.length} beat${clipboard.length > 1 ? "s" : ""} copied`);
        case "cut": {
            const copied = ops.copyBeats(score, sel);
            if (commit("Cut", (s) => ops.makeRests(s, sel))) [clipboard, lastClip] = [copied, "beats"];
            return;
        }
        case "copyBars":
            barClip = form.copyBars(score, fromBar, toBar);
            lastClip = "bars";
            return say(`${barsName(fromBar, toBar, true)} copied, in every track`);
        case "cutBars": {
            const copied = form.copyBars(score, fromBar, toBar);
            if (commit(`${barsName(fromBar, toBar, true)} cut`, (s) => form.deleteBars(s, fromBar, toBar))) [barClip, lastClip] = [copied, "bars"];
            return;
        }
        case "paste":
        case "pasteInsert": {
            const insert = idOf === "pasteInsert";
            if (lastClip === "bars" && barClip) {
                const clip = barClip;
                return commit(`${pluralBars(clip.bars.length)} ${insert ? "inserted" : "pasted"}`, (s) => form.pasteBars(s, p.bar, clip, settings, insert));
            }
            if (!clipboard.length) return say("Copy or cut beats or bars first", true);
            return commit(insert ? "Pasted making room" : "Pasted", (s) => pasteHere(s, p, insert));
        }
        case "pasteRhythm":
            if (!clipboard.length) return say("Copy beats first: their rhythm is pasted", true);
            return commit("Rhythm pasted", (s) => pasteRhythm(s, p));
        case "duplicateBars":
            return commit(`${barsName(fromBar, toBar, true)} duplicated`, (s) => ({
                ...form.duplicateBars(s, fromBar, toBar, settings),
                place: { ...p, bar: toBar + 1, beat: 0 },
                anchor: null,
            }));
        case "insertBarBefore":
            return commit("Bar inserted before", (s) => ({ ...form.insertBars(s, p.bar), place: { ...p, beat: 0 }, anchor: null }));
        case "insertBarAfter":
            return commit("Bar inserted after", (s) => ({ ...form.insertBars(s, p.bar + 1), place: { ...p, bar: p.bar + 1, beat: 0 }, anchor: null }));
        case "deleteBar":
            return commit(`${barsName(fromBar, toBar, true)} deleted`, (s) => ({ ...form.deleteBars(s, fromBar, toBar), place: { ...p, bar: fromBar, beat: 0 }, anchor: null }));
        case "appendBar":
            return commit("Bar added at the end", ops.appendBar);
        case "anacrusis":
            return commit(score.masterBars[0].isAnacrusis ? "The first bar is complete again" : "The first bar is a pickup", ops.toggleAnacrusis);
        case "doubleBar":
            return commit("Double bar line", (s) => form.toggleDoubleBar(s, p.bar));
        case "repeatStart":
            return commit("Start of repeat", (s) => form.toggleRepeatStart(s, p.bar));
        case "chord":
        case "fingerings": {
            const beat = ops.beatOf(score, p);
            const chord = beat?.chordId ? ops.staffOf(score, p).chords?.get(beat.chordId) : null;
            chordDialog.value = { name: fx.chordNameAt(score, p) ?? "", diagram: chord?.showDiagram ?? false, place: { ...p } };
            return;
        }
        case "detectChord":
            return commit("Chord named from the notes", (s) => fx.detectChordAt(s, sel.anchor ? sel : { place: p, anchor: null }));
        case "fingering":
        case "previousFingering": {
            let label = "";
            const moved = commit("Fingering", (s) => {
                const outcome = fx.nextFingering(s, p, idOf === "fingering" ? 1 : -1);
                label = outcome.label ?? "";
                return outcome;
            }, { listen: true });
            if (moved) say(label);
            return;
        }
        case "scale": {
            const written = chords.readScale(ops.beatOf(score, p)?.text);
            const lowest = tuning.value[0] ?? 40;
            scaleDialog.value = { mark: written ?? { root: lowest % 12, scale: "minorPentatonic", position: 5 }, place: { ...p } };
            return;
        }
        case "duplicateTrack":
            return commit("Track duplicated", (s) => form.duplicateTrack(s, p.track, settings));
        case "deleteTrack":
            if (!confirm(`Delete the track ${info.value!.track} and all its notes? Undo brings it back.`)) return;
            return commit(`Track ${info.value!.track} deleted`, (s) => form.deleteTrack(s, p.track));
        case "hearNotes":
            return setHear(!hear.value);
        case "tenuto":
            return commit("Tenuto", (s) => mk.toggleTenuto(s, sel));
        case "stringNumber":
            return commit("String number", (s) => mk.toggleStringNumber(s, sel));
        case "stemsUp":
            return commit("Stems up", (s) => mk.setStems(s, sel, "up"));
        case "stemsDown":
            return commit("Stems down", (s) => mk.setStems(s, sel, "down"));
        case "stemsAuto":
            return commit("Stems as laid out", (s) => mk.setStems(s, sel, null));
        case "simile":
            return commit("Repeat the bar before", (s) => mk.toggleSimile(s, p, false));
        case "simileDouble":
            return commit("Repeat the two bars before", (s) => mk.toggleSimile(s, p, true));
        case "rehearse":
            return emit("rehearse");
        case "mode":
            return setMode(mode.value === "edit" ? "play" : "edit");
        case "commands":
            return openPalette("search");
        case "contextBar":
            return openPalette("context");
        case "escape":
            if (tools.closeMenu()) return;
            if (palette.value) return closePalette();
            if (sel.anchor || sel.picks?.length) {
                selection.value = { place: p, anchor: null };
                drawCursor();
                return say("Selection cleared");
            }
            return;
        case "download":
            return download();
        case "apply":
        case "applyCopy":
        case "discard":
            confirming.value = idOf;
            return;
    }
}

// ---------------------------------------------------------------- Dialogs

/** The answer of a question: its change, its complaint, or the action it leads to */
function answer(values: Record<string, string>) {
    const question = prompt.value;
    prompt.value = null;
    if (!question) return;
    // A failed change says why and leaves the question closed: the values are in the message
    const result = question.answer(values);
    if ("run" in result) run(result.run);
    else if ("error" in result) say(result.error, true);
    else commit(result.label, result.change, { listen: result.listen });
}

function runFromPrompt(id: string) {
    prompt.value = null;
    run(id);
}

function nameChord(name: string, diagram: boolean) {
    const dialog = chordDialog.value;
    chordDialog.value = null;
    if (dialog) commit(name ? `Chord ${name}` : "Chord taken out", (s) => fx.editChord(s, dialog.place, name, diagram));
}

function playChord(name: string, frets: number[]) {
    const dialog = chordDialog.value;
    chordDialog.value = null;
    const played = frets.map((fret) => fret < 0 ? "x" : fret).join(" ");
    if (dialog) commit(`${name}, played ${played}`, (s) => fx.applyFingering(s, dialog.place, name, frets), { listen: true });
}

const chordOfBeat = () => score && chordDialog.value ? fx.chordNameAt(score, chordDialog.value.place) : null;

function saveScale(mark: chords.ScaleMark | null) {
    const dialog = scaleDialog.value;
    scaleDialog.value = null;
    if (!dialog) return;
    const label = mark ? `Scale ${chords.NOTE_NAMES[mark.root]} ${chords.SCALES[mark.scale].label}` : "Scale diagram taken out";
    commit(label, (s) => fx.setScale(s, dialog.place, mark));
}

function closeConfirm(then?: () => void) {
    confirming.value = null;
    then?.();
}

function openPalette(kind: "search" | "context") {
    palette.value = palette.value === kind && kind === "search" ? null : kind;
}

function closePalette() {
    palette.value = pinned.value && palette.value === "context" ? "context" : null;
}

function runFromPalette(idOf: string) {
    if (!(palette.value === "context" && pinned.value)) palette.value = null;
    (document.activeElement as HTMLElement | null)?.blur?.();
    run(idOf);
}

function setPinned(value: boolean) {
    pinned.value = value;
    if (!value) closePalette();
}

// ---------------------------------------------------------------- Keys and modes

/**
 * The keys of the writer, before those of rehearsal (N04). A focused field or a dialog keeps
 * them. Space is left to rehearsal: it plays from the cursor with its count-in and speed.
 * @returns whether the writer took the key
 */
function handleKey(e: KeyboardEvent): boolean {
    if (loading.value || loadError.value || !score) return false;
    const dialogOpen = confirming.value || showHelp.value || prompt.value || chordDialog.value || scaleDialog.value;
    const element = e.target as HTMLElement | null;
    if (e.defaultPrevented || isTextField(e.target) || dialogOpen || element?.closest?.(".palette")) return false;
    const key = keyOf(e);
    // Buttons and links keep their own keys
    if ((key === "Space" || key === "Enter") && element?.closest?.("button, a, select, summary")) return false;
    const item = actionForKey(key, invertDuration.value);
    if (!item || item.id === "play") return false;
    // Listening, only the keys that switch the mode or leave are the writer's
    if (mode.value === "play" && item.id !== "mode" && item.id !== "rehearse") return false;
    // Escape with nothing to close here goes on to rehearsal
    if (item.id === "escape" && !palette.value && !selection.value.anchor && !selection.value.picks?.length) return false;
    e.preventDefault();
    const repeats = /Arrow/.test(key) || ["Backspace", "Delete", "+", "-"].includes(key);
    if (e.repeat && !repeats) return true;
    if (item.id === "fret") typeDigit(Number(key));
    else run(item.id);
    return true;
}

/** Whether the score takes clicks and drags as in rehearsal, as the page had it */
let userInteraction = true;
/** Whether the view draws the score in parts as they come into view, as the page had it */
let lazyLoading = true;

/**
 * Listening, the score is clicked, dragged and looped as in rehearsal. Back to writing, the
 * cursor goes to the beat where the player is, so a click while listening also moves it.
 */
function setMode(next: "edit" | "play") {
    if (mode.value === next) return;
    mode.value = next;
    localStorage.setItem(MODE_KEY, next);
    props.api.settings.player.enableUserInteraction = next === "play" && userInteraction;
    if (next === "play") {
        seekToCursor();
        say("Listening: click, drag and loop as in rehearsal. M goes back to writing");
    } else {
        const beat = playerBeat();
        if (beat && score) {
            const { bar } = beat.voice;
            const at = { track: bar.staff.track.index, staff: bar.staff.index, bar: bar.index, voice: beat.voice.index, beat: beat.index, string: place.value.string };
            selection.value = { place: ops.clampPlace(score, at), anchor: null };
        }
        say("Writing");
    }
    nextTick(() => drawCursor(next === "edit"));
}

/** The beat of the draft under the player cursor */
function playerBeat(): alphaTab.model.Beat | null {
    const api = props.api;
    if (!score || api.score !== score) return null;
    try {
        return api.tickCache?.findBeat(new Set([place.value.track]), api.tickPosition)?.beat ?? null;
    } catch {
        return null;
    }
}

const redraw = () => drawCursor();
const onRendered = () => drawCursor(false);

/** The listeners of the writer on the page and on the score: added on mount, taken off on leaving */
function listen(on: boolean) {
    const method = on ? "addEventListener" : "removeEventListener";
    window[method]("beforeunload", draft.beforeUnload);
    window[method]("resize", redraw);
    pointer.listen(on);
    if (on) props.api.postRenderFinished.on(onRendered);
    else props.api.postRenderFinished.off(onRendered);
}

onMounted(() => {
    // The cursor is drawn in the coordinates of the score
    if (getComputedStyle(props.host).position === "static") props.host.style.position = "relative";
    listen(true);
    const { player, core } = props.api.settings;
    // Clicks and drags on the score are the writer's: the loop of rehearsal is not made with them
    userInteraction = player.enableUserInteraction;
    player.enableUserInteraction = mode.value === "play" && userInteraction;
    // Drawn in parts as they come into view, each change would leave the score blank for a moment
    lazyLoading = core.enableLazyLoading;
    core.enableLazyLoading = false;
    draft.load();
});

onBeforeUnmount(() => {
    listen(false);
    props.api.settings.player.enableUserInteraction = userInteraction;
    props.api.settings.core.enableLazyLoading = lazyLoading;
    draft.close();
});

defineExpose({ handleKey, confirmLeave: draft.confirmLeave });

/** The tests reach the writer here */
(window as unknown as { scoreEditor?: unknown }).scoreEditor = {
    get score() {
        return score;
    },
    get json() {
        return json;
    },
    get selection() {
        return selection.value;
    },
    get api() {
        return props.api;
    },
    run,
    typeDigit,
};
</script>

<template>
    <div class="score-writer" :class="{ 'has-context': palette === 'context', playing: mode === 'play' }" :style="{ '--writer-top': `${headerHeight}px` }">
        <div class="writer-top">
            <WriterHead :listening="mode === 'play'" :save-state="saveState" :save-label="saveLabel" :info="info" :selection-size="selectionSize" :pending-text="pendingText"
                :message="message" :ready="!loading && !loadError" :busy="busy" :undo-label="history.canUndo ? history.undoLabel : null"
                :redo-label="history.canRedo ? history.redoLabel : null" :unavailable="unavailable" @mode="setMode($event ? 'play' : 'edit')" @save="save()" @download="download()"
                @undo="undo()" @redo="redo()" @keys="showHelp = true" @run="run" />
            <!-- Under the head and apart from the player: what the cursor has, and the usual changes -->
            <WriterToolbar v-if="!loading && !loadError" :tools="tools" :listening="mode === 'play'" :pressed="pressed" :unavailable="unavailable" :voice="place.voice"
                :meter="info?.meter ?? ''" :hear="hear" :invert-duration="invertDuration" @voice="switchVoice" @hear="setHear" @invert="setInvert" @run="run" />
        </div>

        <FavoritesBar v-if="!loading && !loadError" :tools="tools" :listening="mode === 'play'" :pressed="pressed" :unavailable="unavailable" />

        <div v-if="loading" class="banner">Opening the draft…</div>
        <div v-else-if="loadError" class="banner warn">{{ loadError }}</div>
        <template v-else>
            <div v-if="recovered" class="banner">{{ recovered }} <button type="button" class="btn-close btn-sm" aria-label="Hide" @click="recovered = ''"></button></div>
            <div v-for="other in otherDrafts" :key="other.key" class="banner warn">
                <span>There is a draft made on an earlier score file, <strong>{{ other.baseFilename }}</strong>, saved {{ new Date(other.savedAt).toLocaleString() }}. It was kept as it was.</span>
                <span class="buttons">
                    <button type="button" class="btn btn-sm btn-outline-secondary" @click="draft.openOther(other)">Open it apart</button>
                    <button type="button" class="btn btn-sm btn-outline-secondary" @click="draft.downloadOther(other)">Download as .gp</button>
                    <button type="button" class="btn btn-sm btn-outline-danger" @click="draft.discardOther(other)">Discard…</button>
                </span>
            </div>
            <div v-if="info && !info.strings" class="banner warn">This track has no strings. It can be heard and its bars changed here; its notes are written in a later version of the editor.</div>
            <div class="problems" v-if="problems.length">
                <button type="button" class="link" :aria-expanded="showProblems" @click="showProblems = !showProblems">
                    {{ problems.length }} bar{{ problems.length > 1 ? "s do" : " does" }} not fill the meter
                    <font-awesome-icon :icon="showProblems ? 'chevron-up' : 'chevron-down'" />
                </button>
                <template v-if="showProblems">
                    <ul>
                        <li v-for="problem in problems.slice(0, 12)" :key="`${problem.bar}-${problem.voice}`">
                            <button type="button" class="link" @click="moveTo({ bar: problem.bar, beat: 0, voice: problem.voice })">{{ ops.describeProblem(problem) }}</button>
                            <button v-if="problem.actual < problem.expected" type="button" class="btn btn-sm btn-outline-secondary"
                                @click="moveTo({ bar: problem.bar, beat: 0, voice: problem.voice }); run('fillRests')">Complete with rests</button>
                        </li>
                        <li v-if="problems.length > 12">And {{ problems.length - 12 }} more</li>
                    </ul>
                    <p class="hint">The draft is saved as it is. A first bar shorter on purpose is a pickup: Alt+Shift+A.</p>
                </template>
            </div>
        </template>

        <Teleport :to="host">
            <div v-show="mode === 'edit'" class="writer-overlay" aria-hidden="true">
                <div v-for="(rect, i) in overlay.selected" :key="i" class="selected" :style="{ left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.w}px`, height: `${rect.h}px` }"></div>
                <div v-for="(item, i) in overlay.scales" :key="`scale${i}`" class="scale" :style="{ left: `${item.x}px`, top: `${item.y}px` }">
                    <FretDiagram :strings="tuning.length" :dots="chords.scaleDots(item.mark, tuning)" :from="item.mark.position" :label="item.label" />
                </div>
                <div v-if="overlay.cell" ref="cellBox" class="cell"
                    :style="{ left: `${overlay.cell.x}px`, top: `${overlay.cell.y}px`, width: `${overlay.cell.w}px`, height: `${overlay.cell.h}px` }"></div>
            </div>
        </Teleport>

        <CommandPalette v-if="palette" :commands="commands" :mode="palette" :target="target" :pinned="pinned" @run="runFromPalette" @close="closePalette" @pin="setPinned" />
        <PromptDialog v-if="prompt" :question="prompt" @close="prompt = null" @answer="answer" @run="runFromPrompt" />
        <ChordDialog v-if="chordDialog" v-bind="chordDialog" :tuning="tuning" :detect="chordOfBeat" @close="chordDialog = null" @name="nameChord" @fingering="playChord"
            @problem="say($event, true)" />
        <ScaleDialog v-if="scaleDialog" :mark="scaleDialog.mark" :tuning="tuning" @close="scaleDialog = null" @save="saveScale" />
        <DraftConfirm v-if="confirming" :action="confirming" :earlier-file="onOtherBase ? base.filename : ''" @close="closeConfirm()" @discard="closeConfirm(draft.discard)"
            @apply="(copy) => closeConfirm(() => draft.apply(copy))" @download-original="draft.downloadOriginal()" />
        <WriterKeys v-if="showHelp" :groups="help" @close="showHelp = false" />
    </div>
</template>

<style scoped lang="scss" src="./score-writer.scss"></style>
