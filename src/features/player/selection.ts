// The loop chosen on the score (R13): from a note to another one, both included.
//
// - Dragging over the score makes a loop. Once there is one it stays: dragging again does not replace it,
//   and a plain click only moves the cursor inside it.
// - Shift + click takes the loop to that note, or makes one from the cursor to it.
// - A handle on each end moves that end by notes, and the cross over the last bar takes the loop away.
import * as alphaTab from "@coderline/alphatab";
import { play as sound } from "@foleyjs/core";
import { type BarMap, type LoopRange, moveLoopEdgeToNote, type NoteSpan } from "./bar-map.ts";

type Api = alphaTab.AlphaTabApi;
type Beat = alphaTab.model.Beat;
type Edge = "from" | "to";

/**
 * Fields of alphaTab that are not in its public API: where a drag began and ended, the ticks of each bar
 * with its repeats, and the cursor. Its own example of selection handles reads the same ones.
 */
interface Internals {
    _selectionStart?: { beat: Beat };
    _selectionEnd?: { beat: Beat };
    _tickCache?: { getMasterBarStart(masterBar: unknown): number; getBeatStart(beat: Beat): number };
    _currentBeat?: null | Beat;
    _player?: { readonly state: alphaTab.synth.PlayerState };
    _cursorUpdateTick?(tick: number, stop: boolean, speed: number): void;
}

/** What the player may ask of the loop on the score */
export type SelectionController = {
    /** Undo everything this module did to the player */
    clear(): void;
    /** Select from a note or bar to another, both included. By default playback goes on if it is already inside. */
    setLoop(range: LoopRange, keepPosition?: boolean): void;
    /** Move an end to the next note of the displayed track (1) or to the previous one (-1). */
    stepNote(edge: Edge, delta: 1 | -1, keepPosition?: boolean): void;
    /** Remove the selection. Playback goes on from where it is. */
    clearLoop(): void;
    prepareTrackChange(): void;
    /** Whether the beat is inside the loop (every beat when there is none). */
    isWithinSelection: (beat: Beat) => boolean;
};

export interface SelectionEvents {
    /** The musician made or extended a loop on the score */
    onCreated(): void;
    /** The musician took it away on the score */
    onCleared(): void;
}

/** What a click outside the loop sounds like */
const REFUSED = "error";
/** On the page while a handle is held, for its cursor */
const MOVING = "is-moving-loop";

/** Pixels next to the edge between two notes that still belong to the other one */
const EDGE_PX = 12;
/** A handle held still trembles less than this */
const DRAG_START_PX = 6;

const sameLoop = (a: LoopRange, b: LoopRange) => a.from === b.from && a.to === b.to && a.start === b.start && a.end === b.end;

/** A point of the page in the coordinates of the score */
function pointOnScore(score: HTMLElement, event: MouseEvent): { x: number; y: number } {
    const box = score.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
}

export function setupSelection(score: HTMLElement, api: Api, getBarMap: () => BarMap, events: SelectionEvents): SelectionController {
    const hidden = api as unknown as Internals;
    const layer = document.createElement("div");
    layer.className = "loop-layer";
    const part = (name: string) => layer.appendChild(Object.assign(document.createElement("div"), { className: name }));
    // alphaTab draws nothing for a loop of one note: this covers it
    const lonelyNote = part("loop-single");
    const handles: Record<Edge, HTMLElement> = { from: part("loop-edge loop-edge-from"), to: part("loop-edge loop-edge-to") };
    const cross = part("loop-cross");
    score.appendChild(layer);

    const applyOfAlphaTab = api.applyPlaybackRangeFromHighlight;
    /** The loop that a drag over the score does not replace */
    let loop: LoopRange | null = null;
    /** A handle being moved, and what it would leave if it were let go now */
    let held: { edge: Edge; range: LoopRange; grabbed: { x: number; y: number } | null } | null = null;
    /** From the press to the release of the mouse over the score */
    let isOverScore = false;

    // --- Notes and their places ---

    /** Where a note plays inside its bar, as alphaTab plays it */
    function spanOf(beat: Beat): NoteSpan {
        const played = api.tickCache?.getRelativeBeatPlaybackRange(beat);
        const barLength = beat.voice.bar.masterBar.calculateDuration();
        const start = Math.max(0, played?.startTick ?? beat.playbackStart);
        const end = played?.endTick ?? beat.playbackStart + beat.playbackDuration;
        return { bar: beat.voice.bar.index, start, end: Math.min(barLength, Math.max(end, start + 1)), barLength };
    }

    /** The tick of a note with the repeats before it */
    function tickOf(beat: Beat): number {
        const masterBar = beat.voice?.bar?.masterBar;
        const ticks = hidden._tickCache;
        return ticks?.getMasterBarStart && masterBar ? ticks.getMasterBarStart(masterBar) + beat.playbackStart : beat.absolutePlaybackStart;
    }

    /** First and last note of a loop in the displayed track, which may have none right there */
    function endsOf(range: LoopRange): [Beat, Beat] | null {
        const bars = api.tracks[0]?.staves[0]?.bars;
        const first = bars?.[range.from]?.voices[0].beats;
        const last = bars?.[range.to]?.voices[0].beats;
        const a = range.start === undefined ? first?.[0] : first?.find((beat) => spanOf(beat).end > range.start!);
        const b = range.end === undefined ? last?.at(-1) : last?.findLast((beat) => spanOf(beat).start < range.end!);
        return a && b ? [a, b] : null;
    }

    /** The note that a handle takes in: the one under the pointer, unless it is on its far side */
    function noteUnder(edge: Edge, event: MouseEvent): Beat | undefined {
        const { x, y } = pointOnScore(score, event);
        const beat = api.boundsLookup?.getBeatAtPos(x, y);
        const bounds = beat && api.boundsLookup!.findBeat(beat);
        if (!beat || !bounds) return undefined;
        const { realBounds: real, visualBounds: drawn } = bounds;
        const bar = bounds.barBounds.masterBarBounds.realBounds;
        if (edge === "from") {
            const right = beat.index === beat.voice.beats.length - 1 ? bar.x + bar.w : real.x + real.w;
            return x > right - Math.min(EDGE_PX, (right - drawn.x - drawn.w) / 2) ? beat.nextBeat ?? beat : beat;
        }
        const left = beat.index === 0 ? bar.x : real.x;
        return x < left + Math.min(EDGE_PX, (drawn.x - left) / 2) ? beat.previousBeat ?? beat : beat;
    }

    /** From a note to another, in whichever order they come */
    function between(a: Beat, b: Beat): LoopRange | null {
        const [first, last] = tickOf(a) <= tickOf(b) ? [a, b] : [b, a];
        const from = moveLoopEdgeToNote({ from: spanOf(first).bar, to: spanOf(last).bar }, "from", spanOf(first));
        return from && moveLoopEdgeToNote(from, "to", spanOf(last));
    }

    /** With an end on a note, or on the last one it can take without crossing the other end */
    function withEnd(range: LoopRange, edge: Edge, beat: Beat): LoopRange {
        const moved = moveLoopEdgeToNote(range, edge, spanOf(beat));
        if (moved) return moved;
        const limit = endsOf(range)?.[edge === "from" ? 1 : 0];
        return (limit && moveLoopEdgeToNote(range, edge, spanOf(limit))) || range;
    }

    /** The note of the displayed track under the cursor */
    function noteAtCursor(): Beat | undefined {
        const bar = getBarMap().at(api.tickPosition);
        const beats = bar && api.tracks[0]?.staves[0]?.bars[bar.index]?.voices[0].beats;
        return beats?.find((beat) => spanOf(beat).end > api.tickPosition - bar!.start) ?? beats?.at(-1);
    }

    function isWithinSelection(beat: Beat): boolean {
        if (!loop) return true;
        const { bar, start, end } = spanOf(beat);
        if (bar < loop.from || bar > loop.to) return false;
        return (bar > loop.from || end > (loop.start ?? 0)) && (bar < loop.to || start < (loop.end ?? Infinity));
    }

    // --- Drawing ---

    function highlight(range: LoopRange) {
        const ends = endsOf(range);
        if (ends) api.highlightPlaybackRange(ends[0], ends[1]);
    }

    function show(element: HTMLElement, box: { x: number; y: number; w?: number; h?: number }) {
        element.classList.add("active");
        Object.assign(element.style, { left: `${box.x}px`, top: `${box.y}px` });
        if (box.w !== undefined) element.style.width = `${box.w}px`;
        if (box.h !== undefined) element.style.height = `${box.h}px`;
    }

    function hideAll() {
        for (const element of layer.children) element.classList.remove("active");
    }

    function drawHandles(range: LoopRange) {
        const firstBar = api.boundsLookup?.findMasterBarByIndex(range.from);
        const lastBar = api.boundsLookup?.findMasterBarByIndex(range.to);
        if (!firstBar || !lastBar) return hideAll();
        const ends = endsOf(range);
        const firstNote = range.start !== undefined && ends ? api.boundsLookup!.findBeat(ends[0]) : null;
        const lastNote = range.end !== undefined && ends ? api.boundsLookup!.findBeat(ends[1]) : null;
        const left = (firstNote ?? firstBar).realBounds.x;
        const right = (lastNote ?? lastBar).realBounds.x + (lastNote ?? lastBar).realBounds.w;
        show(handles.from, { x: left, y: firstBar.visualBounds.y, h: firstBar.visualBounds.h });
        show(handles.to, { x: right, y: lastBar.visualBounds.y, h: lastBar.visualBounds.h });
        show(cross, { x: right - 26, y: lastBar.visualBounds.y - 28 });
        if (ends && ends[0] === ends[1]) show(lonelyNote, { x: left, y: firstBar.visualBounds.y, w: right - left, h: firstBar.visualBounds.h });
        else lonelyNote.classList.remove("active");
    }

    function onHighlight(event: alphaTab.PlaybackHighlightChangeEventArgs) {
        if (held) return drawHandles(held.range);
        if (isOverScore) {
            if (!loop) return hideAll();
            // A drag over the score does not move the loop: what alphaTab highlighted goes back
            const ends = endsOf(loop);
            const isSame = !ends || ends[0] === ends[1] ? !event.startBeat : event.startBeat === ends[0] && event.endBeat === ends[1];
            if (!isSame) highlight(loop);
            return;
        }
        // A loop set from elsewhere, or a new drawing: the player knows the range
        loop = api.playbackRange ? getBarMap().loopOf(api.playbackRange) : null;
        if (loop) drawHandles(loop);
        else hideAll();
    }

    // --- Changing the loop ---

    function setLoop(range: LoopRange, keepPosition = true) {
        const ticks = getBarMap().ticksOf(range);
        if (!ticks) return;
        const position = api.tickPosition;
        isOverScore = false;
        // The player also goes to its start
        api.playbackRange = ticks;
        if (keepPosition && position > ticks.startTick && position < ticks.endTick) api.tickPosition = position;
        // After a redraw alphaTab only repeats a range that was highlighted on purpose
        highlight(range);
    }

    function clearLoop() {
        isOverScore = false;
        api.playbackRange = null;
        hidden._selectionStart = hidden._selectionEnd = undefined;
        api.clearPlaybackRangeHighlight();
    }

    function commit(range: LoopRange | null, keepPosition = true) {
        if (!range) return;
        setLoop(range, keepPosition);
        events.onCreated();
    }

    /** Before the loop the start goes to the note, anywhere else the end */
    function takeTo(beat: Beat) {
        if (!loop) {
            const here = noteAtCursor();
            return commit(here ? between(here, beat) : null);
        }
        const { bar, start } = spanOf(beat);
        const isBefore = bar < loop.from || (bar === loop.from && start < (loop.start ?? 0));
        commit(withEnd(loop, isBefore ? "from" : "to", beat));
    }

    function stepNote(edge: Edge, delta: 1 | -1, keepPosition = true) {
        const current = loop && endsOf(loop)?.[edge === "from" ? 0 : 1];
        const beat = delta > 0 ? current?.nextBeat : current?.previousBeat;
        if (loop && beat) setLoop(withEnd(loop, edge, beat), keepPosition);
    }

    /** What alphaTab does when a gesture over the score ends */
    function onGestureEnd() {
        const start = hidden._selectionStart?.beat;
        const end = hidden._selectionEnd?.beat;
        if (start && end && start !== end) {
            if (loop) highlight(loop);
            else commit(between(start, end), false);
            return;
        }
        if (start) {
            // A click outside the loop does not move the cursor out of it
            if (!isWithinSelection(start)) {
                sound(REFUSED);
                return highlight(loop!);
            }
            hidden._currentBeat = null;
            if (hidden._player?.state === alphaTab.synth.PlayerState.Paused && hidden._tickCache) {
                hidden._cursorUpdateTick?.(hidden._tickCache.getBeatStart(start), false, 1);
            }
            api.tickPosition = tickOf(start);
        }
        if (loop) highlight(loop);
    }

    // --- The mouse and the handles ---

    const pressed = () => (isOverScore = true);
    const released = () => (isOverScore = false);

    // Before alphaTab, which would take it for a click that moves the cursor
    function onShiftClick(event: MouseEvent) {
        // While the score is written, a click on it is for the writing
        if (!event.shiftKey || event.button !== 0 || layer.contains(event.target as Node) || !api.settings.player.enableUserInteraction) return;
        const { x, y } = pointOnScore(score, event);
        const beat = api.boundsLookup?.getBeatAtPos(x, y);
        if (!beat) return;
        event.preventDefault();
        event.stopPropagation();
        takeTo(beat);
    }

    function grab(edge: Edge, event: PointerEvent) {
        event.preventDefault();
        if (!loop) return;
        held = { edge, range: loop, grabbed: { x: event.clientX, y: event.clientY } };
        (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
        document.body.classList.add(MOVING);
    }

    function drag(event: PointerEvent) {
        if (!held) return;
        event.preventDefault();
        if (held.grabbed && Math.hypot(event.clientX - held.grabbed.x, event.clientY - held.grabbed.y) < DRAG_START_PX) return;
        held.grabbed = null;
        const beat = noteUnder(held.edge, event);
        const next = beat && withEnd(held.range, held.edge, beat);
        if (next && !sameLoop(next, held.range)) {
            held.range = next;
            highlight(next);
        }
    }

    function letGo(event: PointerEvent) {
        if (!held) return;
        event.preventDefault();
        const { range } = held;
        held = null;
        document.body.classList.remove(MOVING);
        if (!loop || !sameLoop(range, loop)) setLoop(range);
    }

    for (const edge of ["from", "to"] as const) {
        const handle = handles[edge];
        handle.addEventListener("pointerdown", (event) => grab(edge, event));
        handle.addEventListener("pointermove", drag);
        handle.addEventListener("pointerup", letGo);
        handle.addEventListener("pointercancel", letGo);
    }
    cross.addEventListener("pointerdown", (event) => event.preventDefault());
    cross.addEventListener("click", () => {
        clearLoop();
        events.onCleared();
    });

    api.playbackRangeHighlightChanged.on(onHighlight);
    api.beatMouseDown.on(pressed);
    api.beatMouseUp.on(released);
    api.applyPlaybackRangeFromHighlight = onGestureEnd;
    score.addEventListener("mousedown", onShiftClick, true);

    // A new drawing makes new note objects: the loop is highlighted again on them
    function highlightAgain() {
        api.postRenderFinished.off(highlightAgain);
        if (loop) highlight(loop);
    }

    return {
        isWithinSelection,
        setLoop,
        stepNote,
        clearLoop,
        prepareTrackChange() {
            if (!loop) return;
            hidden._selectionStart = hidden._selectionEnd = undefined;
            hideAll();
            api.postRenderFinished.off(highlightAgain);
            api.postRenderFinished.on(highlightAgain);
        },
        clear() {
            api.postRenderFinished.off(highlightAgain);
            api.playbackRangeHighlightChanged.off(onHighlight);
            api.beatMouseDown.off(pressed);
            api.beatMouseUp.off(released);
            api.applyPlaybackRangeFromHighlight = applyOfAlphaTab;
            document.body.classList.remove(MOVING);
            score.removeEventListener("mousedown", onShiftClick, true);
            layer.remove();
        },
    };
}
