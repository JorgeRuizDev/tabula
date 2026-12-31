/**
 * Clicks and drags on the drawn score while writing: a click places the cursor, Shift+click
 * selects up to there, Ctrl+click picks notes, a drag selects beats and a double click takes the
 * playback there. Listening, the score is rehearsal's and none of this happens.
 */
import type * as alphaTab from "@coderline/alphatab";
import type { Ref } from "vue";
import { placeAt, renderedBeat } from "../cursor.ts";
import * as ops from "../score-ops.ts";
import type { Place, Selection } from "../score-ops.ts";
import type { DraftDoc } from "./useDraft.ts";

export function useScorePointer(o: {
    api: alphaTab.AlphaTabApi;
    host: HTMLElement;
    doc: DraftDoc;
    selection: Ref<Selection>;
    writing: () => boolean;
    /** Whether a clicked note sounds */
    hearing: () => boolean;
    playing: () => boolean;
    say: (text: string) => void;
    /** The cursor moved: a digit typed before is not the start of a fret any more */
    moved: () => void;
    drawCursor: () => void;
    showTrack: (track: number) => void;
}) {
    /** Where a drag started, and whether it went on to another beat */
    let dragFrom: Place | null = null;
    let dragged = false;

    const pointed = (e: MouseEvent) => placeAt(o.api, o.host, o.doc.score, e, o.selection.value.place.string);

    function down(e: PointerEvent) {
        dragged = false;
        const plain = e.button === 0 && !e.shiftKey && !e.ctrlKey && !e.metaKey;
        dragFrom = o.writing() && plain ? pointed(e) : null;
    }

    /** A drag selects the beats it goes over, in the staff where it started */
    function move(e: PointerEvent) {
        if (!dragFrom || !(e.buttons & 1)) return;
        const over = pointed(e);
        if (!over || over.track !== dragFrom.track || over.staff !== dragFrom.staff) return;
        if (!dragged && over.bar === dragFrom.bar && over.beat === dragFrom.beat) return;
        dragged = true;
        window.getSelection()?.removeAllRanges();
        o.moved();
        o.selection.value = { place: { ...over, voice: dragFrom.voice }, anchor: { bar: dragFrom.bar, beat: dragFrom.beat } };
        o.drawCursor();
    }

    function up() {
        dragFrom = null;
    }

    function click(e: MouseEvent) {
        const score = o.doc.score;
        if (!o.writing() || !score) return;
        // The click that ends a drag leaves its selection
        if (dragged) return void (dragged = false);
        const clicked = pointed(e);
        if (!clicked) return;
        const sel = o.selection.value;
        const here = sel.place;
        const sameStaff = clicked.track === here.track && clicked.staff === here.staff;
        if (clicked.track !== here.track) o.showTrack(clicked.track);
        o.moved();
        if ((e.ctrlKey || e.metaKey) && sameStaff) {
            // The notes selected so far become picks, the one of the cursor too
            const before = sel.picks?.length && !sel.anchor ? sel.picks : ops.selectedNotes(score, sel).filter((at) => ops.noteOf(score, at)).map(({ bar, beat, string }) => ({ bar, beat, string }));
            const picks = ops.togglePick({ ...sel, picks: before }, { bar: clicked.bar, beat: clicked.beat, string: clicked.string });
            o.selection.value = { place: { ...clicked, voice: here.voice }, anchor: null, picks };
            o.say(picks.length ? `${picks.length} picked note${picks.length > 1 ? "s" : ""}` : "Selection cleared");
        } else if (e.shiftKey && sameStaff) {
            o.selection.value = { place: { ...clicked, voice: here.voice }, anchor: sel.anchor ?? { bar: here.bar, beat: here.beat } };
        } else {
            o.selection.value = { place: clicked, anchor: null };
            // The note clicked sounds, to hear what is written there
            const note = ops.noteOf(score, clicked);
            if (note && o.hearing() && !o.playing() && e.detail <= 1) {
                try {
                    o.api.playNote(note);
                } catch {
                    // The sound font is still loading
                }
            }
        }
        o.drawCursor();
    }

    /** The playback goes there, also while it plays; the cursor stays to write */
    function doubleClick(e: MouseEvent) {
        if (!o.writing()) return;
        const clicked = pointed(e);
        const beat = clicked && renderedBeat(o.api, clicked);
        const cache = o.api.tickCache;
        if (!beat || !cache) return;
        try {
            o.api.tickPosition = cache.getBeatStart(beat);
            o.say(`Playback from bar ${clicked.bar + 1}`);
        } catch {
            // The sound of the new score is still being made
        }
    }

    /** Listening to the score and to the page, or no longer */
    function listen(on: boolean) {
        const method = on ? "addEventListener" : "removeEventListener";
        window[method]("pointerup", up);
        o.host[method]("click", click as EventListener);
        o.host[method]("dblclick", doubleClick as EventListener);
        o.host[method]("pointerdown", down as EventListener);
        o.host[method]("pointermove", move as EventListener);
    }

    return { listen };
}
