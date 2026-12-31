/// <reference lib="dom" />
/**
 * The lyrics over the track that is read, whichever it is (F05). Files keep them in
 * the track of the voice, and alphaTab only writes them there.
 */
import { clamp } from "@/shared/math.ts";
import type * as alphaTab from "@coderline/alphatab";

type Beat = alphaTab.model.Beat;
type Track = alphaTab.model.Track;

export interface Syllable {
    text: string;
    /** There can be several verses */
    line: number;
    /** From the start of its beat, 0, to its end, 1 */
    at: number;
}

/** What is used of the internal parts of alphaTab. If they change, the lyrics stay only in their track. */
interface Canvas {
    font: unknown;
    textAlign: number;
    fillText(text: string, x: number, y: number): void;
    measureText(text: string): { width: number; height: number };
}
interface Renderer {
    width: number;
    beatGlyphsStart: number;
    scoreRenderer: { canvas: Canvas };
    layoutingInfo: { addSpring(start: number, duration: number, grace: number, before: number, after: number): void };
    _registerLayoutingInfo(): void;
    getBeatContainer(beat: Beat): { x: number; onTimeX: number } | undefined;
}
interface Glyph {
    x: number;
    y: number;
    height: number;
    font: unknown;
    doLayout(): void;
    paint(cx: number, cy: number, canvas: Canvas): void;
}
interface Effect {
    notationElement: number;
    shouldCreateGlyph(settings: unknown, beat: Beat): boolean;
    createNewGlyph(renderer: Renderer, beat: { lyrics: string[] }): Glyph;
}

const CENTER = 1;
/** Free room between two syllables */
const GAP = 9;
const LINE_GAP = 4;
const patched = new WeakSet<Effect>();
let written = new WeakMap<Beat, Syllable[]>();

const beatsOf = (track: Track) => track.staves.flatMap(({ bars }) => bars.flatMap(({ voices }) => voices.flatMap(({ beats }) => beats)));
const countLyrics = (track: Track) => beatsOf(track).filter(({ lyrics }) => lyrics?.some(Boolean)).length;

/** The lyrics of a song, by the beats of the tracks that are shown. */
export function placeLyrics(tracks: Track[], all: Track[]): Map<Beat, Syllable[]> {
    const placed = new Map<Beat, Syllable[]>();
    const add = (beat: Beat, syllable: Syllable) => placed.set(beat, [...placed.get(beat) ?? [], syllable]);
    const own = tracks.filter(countLyrics);
    for (const beat of own.flatMap(beatsOf)) {
        beat.lyrics?.forEach((text, line) => text.trim() && add(beat, { text: text.trim(), line, at: 0 }));
    }
    const singer = all.reduce<Track | undefined>((most, track) => countLyrics(track) > (most ? countLyrics(most) : 0) ? track : most, undefined);
    if (own.length || !singer || !tracks[0]) {
        return placed;
    }
    const bars = tracks[0].staves[0].bars;
    for (const beat of beatsOf(singer)) {
        const beats = bars[beat.voice.bar.index]?.voices[0].beats.filter(({ graceType }) => !graceType) ?? [];
        // The note that sounds when it is sung
        const under = beats.findLast(({ displayStart }) => displayStart <= beat.displayStart) ?? beats[0];
        if (under) {
            const at = clamp((beat.displayStart - under.displayStart) / (under.displayDuration || 1), 0, 1);
            beat.lyrics?.forEach((text, line) => text.trim() && add(under, { text: text.trim(), line, at }));
        }
    }
    for (const syllables of placed.values()) {
        syllables.sort((a, b) => a.at - b.at);
    }
    return placed;
}

/** Before drawing the tracks. */
export function prepareLyrics(tracks: Track[], all: Track[]): void {
    written = new WeakMap(placeLyrics(tracks, all));
}

/**
 * Middle of each syllable of a bar. They stay at their moment, and those that would
 * touch move only what they need, without leaving the bar.
 */
export function spread(items: { middle: number; width: number }[], start: number, end: number): number[] {
    const middles: number[] = [];
    let free = start;
    for (const { middle, width } of items) {
        middles.push(Math.max(middle, free + width / 2));
        free = middles.at(-1)! + width / 2 + GAP;
    }
    free = end;
    for (let i = items.length - 1; i >= 0; i--) {
        const { width } = items[i];
        middles[i] = Math.min(middles[i], free - width / 2);
        free = middles[i] - width / 2 - GAP;
    }
    return middles;
}

export function setupLyrics(Environment: unknown, element: number): void {
    const { defaultRenderers = [] } = Environment as { defaultRenderers?: { staffId: string; effectBands: { effect: Effect }[] }[] };
    // alphaTab moves them to the staff of notes when there is no tablature
    const effect = defaultRenderers.find(({ staffId }) => staffId === "tab")?.effectBands.find(({ effect }) => effect.notationElement === element)?.effect;
    if (!effect || patched.has(effect)) {
        return;
    }
    patched.add(effect);
    const create = effect.createNewGlyph;
    effect.shouldCreateGlyph = (_settings, beat) => written.has(beat);
    effect.createNewGlyph = function (renderer, beat) {
        const glyph = create.call(this, renderer, { lyrics: [] });
        write(glyph, renderer, beat as unknown as Beat);
        return glyph;
    };
}

const lineCount = (syllables: Syllable[]) => Math.max(...syllables.map(({ line }) => line)) + 1;

function write(glyph: Glyph, renderer: Renderer, beat: Beat): void {
    const sung = beat.voice.beats.filter((other) => written.has(other));
    let lineHeight = 0;
    glyph.doLayout = () => {
        const { canvas } = renderer.scoreRenderer;
        canvas.font = glyph.font;
        lineHeight = canvas.measureText("Áy").height + LINE_GAP;
        glyph.height = lineHeight * lineCount(written.get(beat)!) - LINE_GAP;
        if (beat !== sung[0]) {
            return;
        }
        // The first one takes care of the whole bar, which only grows if its text does not fit
        const all = sung.flatMap((other) => written.get(other)!);
        const widths = Array.from({ length: lineCount(all) }, (_, line) => all.filter((item) => item.line === line).reduce((sum, { text }) => sum + canvas.measureText(text).width + GAP, 0));
        const beats = beat.voice.beats.filter(({ graceType }) => !graceType);
        // As alphaTab shares out the width: a note twice as long does not take twice as much
        const shortest = Math.min(...beats.map(({ displayDuration }) => displayDuration || 1));
        const shareOf = ({ displayDuration }: Beat) => 1 + 0.85 * Math.log2((displayDuration || 1) / shortest);
        const shares = beats.reduce((sum, other) => sum + shareOf(other), 0);
        // After the notes, because alphaTab keeps the order in which the first ones come
        const { _registerLayoutingInfo } = renderer;
        renderer._registerLayoutingInfo = function () {
            _registerLayoutingInfo.call(this);
            for (const other of beats) {
                this.layoutingInfo.addSpring(other.absoluteDisplayStart, other.displayDuration, 0, 0, (Math.max(...widths) * shareOf(other)) / shares);
            }
        };
    };
    glyph.paint = (cx, cy, canvas) => {
        if (beat !== sung[0]) {
            return;
        }
        const placeOf = (other: Beat | undefined) => {
            const place = other && renderer.getBeatContainer(other);
            return place ? renderer.beatGlyphsStart + place.x + place.onTimeX : renderer.width;
        };
        const { textAlign } = canvas;
        canvas.font = glyph.font;
        canvas.textAlign = CENTER;
        const all = sung.flatMap((other) => {
            const from = placeOf(other);
            const to = placeOf(other.voice.beats[other.index + 1]);
            return written.get(other)!.map(({ text, line, at }) => ({ text, line, middle: from + at * (to - from), width: canvas.measureText(text).width }));
        });
        for (let line = 0; line < lineCount(sung.flatMap((other) => written.get(other)!)); line++) {
            const row = all.filter((item) => item.line === line);
            spread(row, GAP / 2, renderer.width - GAP / 2).forEach((middle, i) => canvas.fillText(row[i].text, cx + middle, cy + glyph.y + line * lineHeight));
        }
        canvas.textAlign = textAlign;
    };
}
