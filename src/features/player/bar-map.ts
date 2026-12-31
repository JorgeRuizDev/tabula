/**
 * The bars of a score in the order they are played, with their tempo and meter.
 *
 * Ticks are alphaTab playback ticks (960 per quarter note), so a written repeat
 * takes one entry per pass. Everything here is plain data: no DOM, no player.
 */
import { clamp } from "@/shared/math.ts";
import type { RouteBar } from "../sync/sync-map.ts";

export const TICKS_PER_QUARTER = 960;

export interface PlayedBar {
    /** Zero-based index of the written bar */
    index: number;
    start: number;
    /** Exclusive */
    end: number;
    numerator: number;
    denominator: number;
    /** Tempo changes inside the bar, in quarter notes per minute */
    tempos: { tick: number; bpm: number }[];
    section?: string;
}

export interface TickRange {
    startTick: number;
    endTick: number;
}

/** First and last written bar, both included, zero-based. */
export interface BarRange {
    from: number;
    to: number;
}

/** A stretch between two notes. Without offsets it is made of whole bars. */
export interface LoopRange extends BarRange {
    /** Ticks from the start of the first bar, when it does not start with the bar */
    start?: number;
    /** Ticks from the start of the last bar, exclusive, when it ends before the bar does */
    end?: number;
}

/** Where a note is: its written bar, and its ticks inside it. */
export interface NoteSpan {
    bar: number;
    start: number;
    /** Exclusive */
    end: number;
    barLength: number;
}

/** A moment of the music that is still the same one when the ticks change, as with other repeats. */
export interface Place {
    /** Written bar, zero-based */
    bar: number;
    /** Which time that bar is played, zero-based */
    pass: number;
    /** Ticks from its start */
    offset: number;
}

const DEFAULT_BPM = 120;

export class BarMap {
    constructor(readonly bars: PlayedBar[]) {}

    get barCount(): number {
        return this.bars.reduce((max, bar) => Math.max(max, bar.index + 1), 0);
    }

    /** Position in playback order of the bar that contains the tick. */
    positionAt(tick: number): number {
        let position = 0;
        for (let i = 0; i < this.bars.length && this.bars[i].start <= tick; i++) {
            position = i;
        }
        return position;
    }

    at(tick: number): PlayedBar | undefined {
        return this.bars[this.positionAt(tick)];
    }

    /** First time a written bar is played. */
    first(index: number): PlayedBar | undefined {
        return this.bars.find((bar) => bar.index === index);
    }

    placeOf(tick: number): Place | null {
        const position = this.positionAt(tick);
        const bar = this.bars[position];
        return bar ? { bar: bar.index, pass: this.bars.slice(0, position).filter(({ index }) => index === bar.index).length, offset: Math.max(0, tick - bar.start) } : null;
    }

    /** Null when the score no longer has that place. Without that pass it is the first one. */
    tickOf({ bar, pass, offset }: Place): number | null {
        const passes = this.bars.filter(({ index }) => index === bar);
        const found = passes[pass] ?? passes[0];
        return found && offset >= 0 && found.start + offset < found.end ? found.start + offset : null;
    }

    /** Written tempo in force at the tick, also when it was set many bars before. */
    tempoAt(tick: number): number {
        let bpm = DEFAULT_BPM;
        for (const bar of this.bars) {
            if (bar.start > tick) {
                break;
            }
            for (const change of bar.tempos) {
                if (change.tick <= tick && change.bpm > 0) {
                    bpm = change.bpm;
                }
            }
        }
        return bpm;
    }

    /** Move by whole bars from the tick. */
    step(tick: number, bars: number): PlayedBar | undefined {
        const target = clamp(this.positionAt(tick) + bars, 0, this.bars.length - 1);
        return this.bars[target];
    }

    /** Written bars covered by a tick range, and where it starts and ends inside them. */
    loopOf(range: TickRange): LoopRange | null {
        const from = this.at(range.startTick);
        const to = this.at(Math.max(range.startTick, range.endTick - 1));
        if (!from || !to) {
            return null;
        }
        if (from.index > to.index) {
            return { from: to.index, to: from.index };
        }
        const loop: LoopRange = { from: from.index, to: to.index };
        if (range.startTick > from.start) {
            loop.start = range.startTick - from.start;
        }
        if (range.endTick + 1 < to.end) {
            loop.end = range.endTick + 1 - to.start;
        }
        return loop;
    }

    /**
     * Ticks of a loop. The end stays one tick short of the next note,
     * because alphaTab looks the last beat up by the end tick.
     */
    ticksOf(range: LoopRange): TickRange | null {
        const from = this.first(range.from);
        const to = this.first(range.to);
        if (!from || !to) {
            return null;
        }
        // An offset past its bar comes from another score
        const start = from.start + (range.start ?? 0);
        const end = Math.min(to.end, to.start + (range.end ?? Infinity));
        return start < from.end && end > start ? { startTick: start, endTick: end - 1 } : null;
    }

    sections(): { index: number; name: string }[] {
        const seen = new Set<number>();
        const result: { index: number; name: string }[] = [];
        for (const bar of this.bars) {
            if (bar.section && !seen.has(bar.index)) {
                seen.add(bar.index);
                result.push({ index: bar.index, name: bar.section });
            }
        }
        return result;
    }
}

/** Where a loop starts and ends, as bar.beat, with the last beat it plays: "9.3–12.4". */
export function loopLabel(map: BarMap, loop: LoopRange): string {
    const place = (index: number, ticks: number | undefined, isEnd: boolean) => {
        const bar = map.first(index);
        if (!bar) {
            return `${index + 1}`;
        }
        const beat = (bar.end - bar.start) / bar.numerator;
        const last = isEnd ? Math.ceil((ticks ?? Infinity) / beat - 0.001) : Math.floor((ticks ?? 0) / beat + 0.001) + 1;
        return `${index + 1}.${clamp(last, 1, bar.numerator)}`;
    };
    return `${place(loop.from, loop.start, false)}–${place(loop.to, loop.end, true)}`;
}

/** Put an end of the loop on a note, which stays inside. Null if nothing would be left. */
export function moveLoopEdgeToNote(range: LoopRange, edge: "from" | "to", note: NoteSpan): LoopRange | null {
    const { start, end, ...bars } = range;
    const next: LoopRange = edge === "from"
        ? { ...bars, from: note.bar, ...(note.start > 0 && { start: note.start }), ...(end !== undefined && { end }) }
        : { ...bars, to: note.bar, ...(start !== undefined && { start }), ...(note.end < note.barLength && { end: note.end }) };
    const isEmpty = next.from > next.to || (next.from === next.to && (next.start ?? 0) >= (next.end ?? Infinity));
    return isEmpty ? null : next;
}

/** The parts of the alphaTab API used to build the map. */
interface ScoreSource {
    tickCache: {
        masterBars: {
            start: number;
            end: number;
            tempoChanges: { tick: number; tempo: number }[];
            masterBar: {
                index: number;
                timeSignatureNumerator: number;
                timeSignatureDenominator: number;
                section?: { text?: string; marker?: string } | null;
            };
        }[];
    } | null;
}

export function readBarMap(api: ScoreSource): BarMap {
    return new BarMap(
        (api.tickCache?.masterBars ?? []).map((played) => ({
            index: played.masterBar.index,
            start: played.start,
            end: played.end,
            numerator: played.masterBar.timeSignatureNumerator,
            denominator: played.masterBar.timeSignatureDenominator,
            tempos: played.tempoChanges.map(({ tick, tempo }) => ({ tick, bpm: tempo })),
            section: played.masterBar.section?.text?.trim() || played.masterBar.section?.marker?.trim() || undefined,
        })),
    );
}

/** What a sync map depends on: bars added, removed, reordered or resized change it. */
export function routeOf(map: BarMap): RouteBar[] {
    return map.bars.map(({ index, start, end, numerator, denominator }) => ({ index, ticks: end - start, numerator, denominator }));
}
