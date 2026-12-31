/// <reference lib="dom" />
/**
 * The bar over the note that sounds (R74). It goes on from a note to the next one.
 *
 * alphaTab stretches a line of one pixel, which cannot have a border. This
 * handler gives the element its real size and only takes the positions from it.
 */
import { clamp } from "@/shared/math.ts";
import type * as alphaTab from "@coderline/alphatab";

type BeatBounds = alphaTab.rendering.BeatBounds;
type Container = alphaTab.platform.IContainer;

/** A fret number and some room, in pixels at 100 % */
const WIDTH = 24;
/** Room over and under the strings, for the numbers of the outer ones */
const MARGIN = 9;
/** Value of alphaTab: the cursor is on its way to the next note, not to the end of this one */
const TO_NEXT_BEAT = 1;

/**
 * Where the bar goes and how long it takes. It aims past the next note, at the
 * same pace, so that a late update does not stop it, but never out of the system.
 */
export function aim(from: number, next: number, duration: number, limit: number, isPassing: boolean): { x: number; duration: number } {
    const distance = Math.max(0, next - from);
    const x = clamp(from + distance * (isPassing ? 2 : 1), from, limit);
    return { x, duration: distance ? (duration * (x - from)) / distance : 0 };
}

/** From the first line to the last one, without the texts and the chords over them */
const linesOf = (beat: BeatBounds) => beat.barBounds.masterBarBounds.lineAlignedBounds;

export function setupBeatCursor(api: alphaTab.AlphaTabApi): void {
    const width = () => WIDTH * api.settings.display.scale;
    const elementOf = (cursor: Container) => (cursor as unknown as { element: HTMLElement }).element;

    const move = (element: HTMLElement, x: number, y: number, duration: number) => {
        element.style.transition = duration > 0 ? `transform ${duration}ms linear` : "none";
        element.style.transform = `translate(${x - width() / 2}px, ${y - MARGIN}px)`;
    };

    api.customCursorHandler = {
        onAttach() {},
        onDetach() {},
        placeBarCursor(cursor: Container, beat: BeatBounds) {
            const { x, y, w, h } = beat.barBounds.masterBarBounds.visualBounds;
            cursor.setBounds(x, y, w, h);
        },
        placeBeatCursor(cursor: Container, beat: BeatBounds, x: number) {
            const { y, h } = linesOf(beat);
            const element = elementOf(cursor);
            element.style.width = `${width()}px`;
            element.style.height = `${h + MARGIN * 2}px`;
            move(element, x, y, 0);
            // The next move has to start from here
            void element.offsetWidth;
        },
        transitionBeatCursor(cursor: Container, beat: BeatBounds, from: number, next: number, duration: number, mode: number) {
            const system = beat.barBounds.masterBarBounds.staffSystemBounds!.visualBounds;
            const target = aim(from, next, duration, system.x + system.w, mode === TO_NEXT_BEAT);
            move(elementOf(cursor), target.x, linesOf(beat).y, target.duration);
        },
    } as unknown as typeof api.customCursorHandler;
}
