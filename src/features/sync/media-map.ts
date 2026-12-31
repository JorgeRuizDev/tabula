/** Times of a recording or video for the positions of the score between the first and last mark (R39, R54). */
import { resolveMarks, type SyncMark, type SyncPoint } from "./sync-map.ts";
import { type BarMap, type PlayedBar, routeOf, TICKS_PER_QUARTER } from "../player/bar-map.ts";
import { beatTicks, metronomeClicks, type MetronomeStyle, PLAIN_STYLE } from "../../audio/metronome.ts";

export { beatTicks };

export interface MediaBeat {
    tick: number;
    /** Time in the recording */
    ms: number;
    accent: boolean;
    /** Between two beats */
    soft: boolean;
}

/** Written time of each tick, in milliseconds at normal speed. */
export function writtenClock(map: BarMap): (tick: number) => number {
    const changes = [{ tick: 0, ms: 0, bpm: map.tempoAt(0) }];
    for (const { tick, bpm } of map.bars.flatMap((bar) => bar.tempos)) {
        const last = changes[changes.length - 1];
        if (bpm > 0 && bpm !== last.bpm && tick > last.tick) {
            changes.push({ tick, bpm, ms: last.ms + ((tick - last.tick) * 60000) / (last.bpm * TICKS_PER_QUARTER) });
        }
    }
    return (tick) => {
        const last = changes.findLast((change) => change.tick <= tick) ?? changes[0];
        return last.ms + ((tick - last.tick) * 60000) / (last.bpm * TICKS_PER_QUARTER);
    };
}

export class MediaMap {
    /** Every click of the metronome with a known time, in listening order */
    readonly beats: MediaBeat[] = [];
    private clock: (tick: number) => number;

    /** @param points In listening order, with increasing times. At least two. */
    constructor(private points: SyncPoint[], map: BarMap, style: MetronomeStyle = PLAIN_STYLE) {
        this.clock = writtenClock(map);
        for (const click of metronomeClicks(map.bars, style)) {
            const ms = this.msAt(click.tick);
            if (ms !== null) {
                this.beats.push({ ...click, ms });
            }
        }
    }

    get startTick(): number {
        return this.points[0].tick;
    }

    get endTick(): number {
        return this.points[this.points.length - 1].tick;
    }

    covers(ms: number): boolean {
        return ms >= this.points[0].ms && ms <= this.points[this.points.length - 1].ms;
    }

    /** Null outside the marks. Between two of them the written tempo changes are kept. */
    msAt(tick: number): number | null {
        const next = this.points.findIndex((point) => point.tick >= tick);
        if (next < 0 || (next === 0 && this.points[0].tick > tick)) {
            return null;
        }
        const to = this.points[next];
        if (to.tick === tick) {
            return to.ms;
        }
        const from = this.points[next - 1];
        const start = this.clock(from.tick);
        return from.ms + ((to.ms - from.ms) * (this.clock(tick) - start)) / (this.clock(to.tick) - start);
    }

    /** Cues can use the written tempo beyond the last known video position. */
    cueTimeAt(tick: number): number {
        const time = this.msAt(tick);
        if (time !== null) return time;
        const edge = tick < this.startTick ? this.points[0] : this.points.at(-1)!;
        return edge.ms + this.clock(tick) - this.clock(edge.tick);
    }
}

/** A simple video offset or a single mark is enough to place cues on the video clock. */
export function videoCueTimeline(map: BarMap, sync: MediaMap | null, anchor: SyncPoint) {
    if (sync) return { msAt: (tick: number) => sync.cueTimeAt(tick) };
    const clock = writtenClock(map);
    const offset = anchor.ms - clock(anchor.tick);
    return { msAt: (tick: number) => offset + clock(tick) };
}

/** The played bar of a mark, undefined if the score does not have it. */
export function barOfMark(map: BarMap, { bar, pass }: Pick<SyncMark, "bar" | "pass">): PlayedBar | undefined {
    return map.bars.filter(({ index }) => index === bar)[pass];
}

/** Audition a mark with one played bar of context, even before a second mark exists. */
export function markWindow(map: BarMap, marks: SyncMark[], mark: SyncMark) {
    const bar = barOfMark(map, mark);
    if (!bar) return;
    const index = map.bars.indexOf(bar);
    const previous = map.bars[Math.max(0, index - 1)];
    const start = previous.start;
    const end = bar.end;
    const tick = bar.start + mark.position * (end - bar.start);
    const resolved = resolveMarks(marks, routeOf(map));
    const clock = writtenClock(map);
    // Older editors inserted a zero mark at the beginning. Avoid replaying a long
    // introduction as if it were the preceding bar, without changing saved marks.
    const lead = clock(tick) - clock(start);
    const zeroIntro = resolved.points[0]?.tick === 0 && resolved.points[0].ms === 0 && mark.ms > 2 * lead &&
        resolved.points[1]?.tick === tick;
    const valid = !zeroIntro && !resolved.problems.length && resolved.points.length >= 2;
    const media = valid ? new MediaMap(resolved.points, map) : null;
    const timeAt = (at: number) => media?.msAt(at) ?? mark.ms + clock(at) - clock(tick);
    const ms = Math.max(0, timeAt(start));
    const endMs = Math.max(mark.ms + 500, timeAt(end));
    const points = valid ? [...resolved.points] : [{ tick, ms: mark.ms }];
    const anchors = valid ? [...resolved.marks] : [mark];
    if (start < points[0].tick) {
        points.unshift({ tick: start, ms: timeAt(start) });
        const pass = map.bars.filter((item) => item.index === previous.index && item.start < start).length;
        anchors.unshift({ bar: previous.index, pass, position: 0, ms: timeAt(start) });
    }
    if (end > points.at(-1)!.tick) points.push({ tick: end, ms: timeAt(end) });
    return { start, ms, endMs, points, marks: anchors };
}
