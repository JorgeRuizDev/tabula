/**
 * Where the cursor and the selection of the writer are drawn over the score alphaTab drew, and
 * which beat and string are under the pointer. All in the coordinates of the element around it.
 */
import type * as alphaTab from "@coderline/alphatab";
import { clamp } from "@/shared/math.ts";
import * as chords from "./chords.ts";
import * as ops from "./score-ops.ts";
import type { Place, Selection } from "./score-ops.ts";

type Score = alphaTab.model.Score;
type Api = alphaTab.AlphaTabApi;

export interface Rect {
    x: number;
    y: number;
    w: number;
    h: number;
}

export interface Overlay {
    /** The string of the beat where the cursor is */
    cell: Rect | null;
    /** The picked notes, or the selected beats from top to bottom of their bar */
    selected: Rect[];
    /** Scale diagrams, over the beats that have one */
    scales: { x: number; y: number; mark: chords.ScaleMark; label: string }[];
}

export const emptyOverlay = (): Overlay => ({ cell: null, selected: [], scales: [] });

/** The beat as the view has it: the one of the draft, once the view drew the draft */
export function renderedBeat(api: Api, p: Place): alphaTab.model.Beat | undefined {
    return api.score?.tracks[p.track]?.staves[p.staff]?.bars[p.bar]?.voices[p.voice]?.beats[p.beat];
}

/** The drawn score, when it is the draft and its layout is done */
function drawnSurface(api: Api, host: HTMLElement, score: Score | null) {
    const lookup = api.boundsLookup;
    const surface = host.querySelector<HTMLElement>(".at-surface");
    if (!lookup?.isFinished || !surface || !score || api.score !== score) return null;
    return { lookup, surface };
}

/**
 * Where the strings of the tablature are, in the coordinates of the score. With score and
 * tablature the bar is drawn twice: the tablature is the lower one and its lines end at its bottom.
 */
function tabLines(api: Api, bounds: alphaTab.rendering.BeatBounds, strings: number): { top: number; gap: number } {
    const resources = api.settings.display.resources as unknown as { engravingSettings?: { tabLineSpacing?: number } };
    const gap = (resources.engravingSettings?.tabLineSpacing ?? 13) * api.settings.display.scale;
    const ofBar = bounds.barBounds.masterBarBounds.bars.filter((item) => item.bar === bounds.barBounds.bar);
    const lowest = ofBar.reduce((low, item) => item.realBounds.y > low.realBounds.y ? item : low, bounds.barBounds).realBounds;
    return { top: lowest.y + lowest.h - gap * (strings - 1), gap };
}

export function overlayFor(api: Api, host: HTMLElement, score: Score | null, selection: Selection): Overlay {
    const drawn = drawnSurface(api, host, score);
    if (!drawn) return emptyOverlay();
    const { lookup, surface } = drawn;
    const place = selection.place;
    const staff = ops.staffOf(score!, place);
    const hostBox = host.getBoundingClientRect();
    const surfaceBox = surface.getBoundingClientRect();
    const dx = surfaceBox.left - hostBox.left;
    const dy = surfaceBox.top - hostBox.top;
    const strings = Math.max(ops.stringCount(staff), 1);

    /** The box of a beat: one string of it, or the whole bar height */
    const box = (p: Place, oneString: boolean): Rect | null => {
        const beat = renderedBeat(api, p);
        const bounds = beat && lookup.findBeat(beat);
        if (!bounds) return null;
        const width = clamp(bounds.visualBounds.w + 6, 18, 34);
        const x = dx + bounds.onNotesX - width / 2;
        if (!oneString) {
            const bar = bounds.barBounds.realBounds;
            return { x, y: dy + bar.y - 4, w: width, h: bar.h + 8 };
        }
        const { top, gap } = tabLines(api, bounds, strings);
        const height = Math.min(gap, 16);
        return { x, y: dy + top + gap * (strings - p.string) - height / 2 - 2, w: width, h: height + 4 };
    };

    const overlay: Overlay = { cell: box(place, true), selected: [], scales: [] };
    for (const bar of staff.bars) {
        for (const beat of bar.voices[0]?.beats ?? []) {
            const mark = chords.readScale(beat.text);
            const drawnBeat = mark && renderedBeat(api, { ...place, bar: bar.index, voice: 0, beat: beat.index });
            const bounds = drawnBeat && lookup.findBeat(drawnBeat);
            if (!mark || !bounds) continue;
            overlay.scales.push({ x: dx + bounds.visualBounds.x + 4, y: dy + bounds.barBounds.realBounds.y - 72, mark, label: beat.text!.slice(chords.SCALE_PREFIX.length) });
        }
    }
    for (const pick of selection.picks ?? []) {
        const rect = box({ ...place, ...pick }, true);
        if (rect) overlay.selected.push(rect);
    }
    if (selection.anchor) {
        const [from, to] = ops.selectedRange(selection);
        for (const at of ops.positions(staff, place.voice)) {
            if (ops.comparePositions(at, from) < 0 || ops.comparePositions(at, to) > 0) continue;
            const rect = box({ ...place, ...at }, false);
            if (rect) overlay.selected.push(rect);
        }
    }
    return overlay;
}

/**
 * The beat and the string under the pointer, in the score of the draft. Away from the strings it
 * keeps `string`, the one of the cursor.
 */
export function placeAt(api: Api, host: HTMLElement, score: Score | null, e: MouseEvent, string: number): Place | null {
    const drawn = drawnSurface(api, host, score);
    if (!drawn || (e.target as HTMLElement).closest("button, a, input, select, .modal-shade")) return null;
    const rect = drawn.surface.getBoundingClientRect();
    const y = e.clientY - rect.top;
    const beat = drawn.lookup.getBeatAtPos(e.clientX - rect.left, y);
    if (!beat) return null;
    const { bar } = beat.voice;
    const at = { track: bar.staff.track.index, staff: bar.staff.index };
    const strings = ops.stringCount(ops.staffOf(score!, at));
    const bounds = drawn.lookup.findBeat(beat);
    if (bounds && strings > 1) {
        const { top, gap } = tabLines(api, bounds, strings);
        string = strings - clamp(Math.round((y - top) / gap), 0, strings - 1);
    }
    return ops.clampPlace(score!, { ...at, bar: bar.index, voice: beat.voice.index, beat: beat.index, string });
}
