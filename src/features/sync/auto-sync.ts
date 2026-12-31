/**
 * Puts the sync marks of a recording by listening to as little of it as possible.
 *
 * It listens to a piece of the start and to another near the end. If both have the same tempo, as in a song
 * recorded with a click, the rest is known. Otherwise it goes on by the widest unknown gap.
 */
import { clamp } from "@/shared/math.ts";
import type { SyncMark } from "./sync-map.ts";
import type { FoundBeat, Piece } from "../pitch/pitch.ts";
import type { TabBeat } from "./score-notes.ts";

const PIECE_S = 20;
/** Once the song is recognized in two places, the others need less */
const SHORT_PIECE_S = 10;
const MAX_PIECES = 16;
/** Tries without recognizing anything */
const MAX_LOST = 4;
/** The error that is not worth another recording */
const GOOD_ERROR_S = 0.05;
/** Beats from here on are used */
const SURE = 0.5;
/** Fewer in a piece can be luck */
const MIN_BEATS = 6;
/** Marks that move the others less than this are left out */
const MARK_ERROR_S = 0.015;
/** Beats at each side that place a mark together */
const AROUND = 4;

/** Something that can be heard by pieces */
export interface Listener {
    /** In seconds */
    readonly duration: number;
    listen(from: number, seconds: number): Promise<Piece>;
}

export interface SyncProgress {
    piece: number;
    /** Heard until now, in seconds */
    heard: number;
}

export interface AutoSync {
    marks: SyncMark[];
    /** Written bars, zero-based, whose place is a guess */
    doubtful: { from: number; to: number }[];
    /** In seconds */
    heard: number;
}

/** A piece where the tab was recognized */
interface Stretch {
    beats: { index: number; tab: number; time: number }[];
    /** Seconds of the recording per second of the tab */
    pace: number;
}

function fit(points: { tab: number; time: number }[]): { pace: number; at: (tab: number) => number } {
    const n = points.length;
    const tab = points.reduce((sum, p) => sum + p.tab, 0) / n;
    const time = points.reduce((sum, p) => sum + p.time, 0) / n;
    const spread = points.reduce((sum, p) => sum + (p.tab - tab) ** 2, 0);
    const pace = spread ? points.reduce((sum, p) => sum + (p.tab - tab) * (p.time - time), 0) / spread : 1;
    return { pace, at: (at) => time + (at - tab) * pace };
}

/** Null when the tab was not recognized in the piece */
function stretchOf(beats: TabBeat[], found: FoundBeat[], { time, pcm }: Piece, sampleRate: number, minimum = MIN_BEATS): Stretch | null {
    const inside = beats.flatMap((beat, index) => {
        const { time: at, confidence } = found[index];
        return confidence >= SURE && at >= time && at < time + pcm.length / sampleRate ? [{ index, tab: beat.time, time: at }] : [];
    });
    if (inside.length < minimum || inside.some((p, i) => i > 0 && p.time <= inside[i - 1].time)) return null;
    return { beats: inside, pace: fit(inside).pace };
}

/** What has been heard. With it, listening can go on later. */
export interface Heard {
    piece: Piece;
    stretch: Stretch | null;
}

interface Gap {
    from: number;
    to: number;
    /** What the time of a beat in the middle could be wrong, in seconds */
    error: number;
}

/** Parts of the recording that have not been heard, with the ends of the tab. */
function gapsOf(stretches: Stretch[], duration: number, tabEnd: number): Gap[] {
    const gaps: Gap[] = [];
    stretches.slice(1).forEach((after, i) => {
        const before = stretches[i];
        const a = before.beats.at(-1)!;
        const b = after.beats[0];
        const seconds = b.time - a.time;
        const pace = seconds / Math.max(0.1, b.tab - a.tab);
        // A tempo that changes from one to the other, and one that also went somewhere else in between
        const error = seconds * (Math.abs(before.pace - after.pace) / 8 + Math.abs(pace - (before.pace + after.pace) / 2) / 5);
        gaps.push({ from: a.time, to: b.time, error });
    });
    const paces = stretches.map(({ pace }) => pace);
    // A single piece says nothing of the tempo in the others
    const drift = stretches.length < 2 ? 0.02 : Math.max(0.001, Math.max(...paces) - Math.min(...paces));
    const first = stretches[0];
    const last = stretches.at(-1)!;
    const start = Math.max(0, first.beats[0].time - first.beats[0].tab * first.pace);
    const end = Math.min(duration, last.beats.at(-1)!.time + (tabEnd - last.beats.at(-1)!.tab) * last.pace);
    gaps.push({ from: start, to: first.beats[0].time, error: (first.beats[0].time - start) * drift / 2 });
    gaps.push({ from: last.beats.at(-1)!.time, to: end, error: (end - last.beats.at(-1)!.time) * drift / 2 });
    return gaps;
}

/** Where to listen next, null when it is enough. */
function nextPiece(stretches: Stretch[], pieces: Piece[], sampleRate: number, duration: number, tabEnd: number): { from: number; seconds: number } | null {
    const wanted = Math.min(duration, stretches.length < 2 ? PIECE_S : SHORT_PIECE_S);
    const last = duration - wanted;
    const at = (from: number | undefined) => from === undefined ? null : { from, seconds: wanted };
    const isNew = (from: number) => pieces.every(({ time, pcm }) => from + wanted * 0.75 <= time || from >= time + (pcm.length / sampleRate) * 0.75);
    if (!stretches.length) {
        if (pieces.length >= MAX_LOST) return null;
        return at([0, 0.5, 0.25, 0.75, 0.12, 0.62].map((part) => part * last).find(isNew));
    }
    const gaps = gapsOf(stretches, duration, tabEnd).filter(({ error }) => error > GOOD_ERROR_S).sort((a, b) => b.error - a.error);
    const [before, after] = [stretches[0].beats[0].time, stretches.at(-1)!.beats.at(-1)!.time];
    for (const { from, to } of gaps) {
        // Outside of what is known, the far end says the most
        const places = from >= after
            ? [to - wanted - 2, (from + to - wanted) / 2, from + (to - from) * 0.75 - wanted / 2, from + (to - from) * 0.25 - wanted / 2]
            : to <= before
            ? [from, (from + to - wanted) / 2]
            : [0.5, 0.25, 0.75].map((part) => from + (to - from) * part - wanted / 2);
        const place = places.map((from) => clamp(from, 0, last)).find(isNew);
        if (place !== undefined) return at(place);
    }
    return null;
}

/** Keep the best supported sequence of pieces. A repeated riff can match a
 * different passage. Overlapping recordings can share a few boundary beats. */
function ordered(stretches: Stretch[]): Stretch[] {
    const paths: { score: number; chain: Stretch[] }[] = [];
    for (const stretch of stretches) {
        let best = { score: stretch.beats.length, chain: [stretch] };
        for (const path of paths) {
            const last = path.chain.at(-1)!.beats.at(-1)!;
            const beats = stretch.beats.filter((b) => b.index > last.index && b.time > last.time);
            if (beats.length < Math.min(MIN_BEATS, stretch.beats.length) || path.score + beats.length <= best.score) continue;
            best = { score: path.score + beats.length, chain: [...path.chain, { beats, pace: fit(beats).pace }] };
        }
        paths.push(best);
    }
    return paths.sort((a, b) => b.score - a.score)[0]?.chain ?? [];
}

/** The fewest marks that tell the time of every known bar. */
export function marksOf(beats: TabBeat[], stretches: Stretch[], duration: number): SyncMark[] {
    return simplify(beats, ordered(stretches), duration);
}

function simplify(beats: TabBeat[], stretches: Stretch[], duration: number): SyncMark[] {
    const candidates = stretches.flatMap(({ beats: list }) =>
        list.flatMap(({ index, tab }, i) => {
            if (!beats[index].isFirst) return [];
            // Neighbors correct the error of a single beat
            const near = list.slice(Math.max(0, i - AROUND), i + AROUND + 1);
            return [{ index, tab, time: near.length > 3 ? fit(near).at(tab) : list[i].time }];
        })
    );
    const known: typeof candidates = [];
    for (const point of candidates) {
        if (point.time < 0 || point.time > duration || Math.round(point.time * 1000) <= Math.round((known.at(-1)?.time ?? -1) * 1000)) continue;
        known.push(point);
    }
    if (!known.length) return [];

    // The metronome has no clicks outside the marks: they go from end to end of the tab when the recording does
    const firstBar = beats[0];
    const lastIndex = beats.findLastIndex(({ isFirst }) => isFirst);
    const opening = fit(stretches[0].beats).at(firstBar.time);
    const closing = fit(stretches.at(-1)!.beats).at(beats[lastIndex].time);
    if (known[0].index > 0 && opening >= 0 && opening <= known[0].time - 0.001) known.unshift({ index: 0, tab: firstBar.time, time: opening });
    if (known.at(-1)!.index < lastIndex && closing <= duration && closing >= known.at(-1)!.time + 0.001) known.push({ index: lastIndex, tab: beats[lastIndex].time, time: closing });

    const kept = new Set([0, known.length - 1]);
    const split = (from: number, to: number) => {
        const [a, b] = [known[from], known[to]];
        let worst = { at: -1, error: MARK_ERROR_S };
        for (let i = from + 1; i < to; i++) {
            const time = a.time + ((known[i].tab - a.tab) * (b.time - a.time)) / (b.tab - a.tab);
            const error = Math.abs(known[i].time - time);
            if (error > worst.error) worst = { at: i, error };
        }
        if (worst.at < 0) return;
        kept.add(worst.at);
        split(from, worst.at);
        split(worst.at, to);
    };
    split(0, known.length - 1);
    return known.filter((_, i) => kept.has(i)).map(({ index, time }) => ({ bar: beats[index].bar.index, pass: beats[index].pass, ms: Math.max(0, Math.round(time * 1000)), position: 0 }));
}

function doubtfulBars(beats: TabBeat[], stretches: Stretch[], duration: number): AutoSync["doubtful"] {
    return gapsOf(stretches, duration, beats.at(-1)!.time).filter(({ error }) => error > GOOD_ERROR_S).flatMap(({ from, to }) => {
        const known = stretches.flatMap((stretch) => stretch.beats);
        const before = known.findLast(({ time }) => time <= from);
        const after = known.find(({ time }) => time >= to);
        // The recording can start after the tab, or end before it
        const opening = known[0].tab - (known[0].time - from) / stretches[0].pace;
        const closing = known.at(-1)!.tab + (to - known.at(-1)!.time) / stretches.at(-1)!.pace;
        const first = beats[before?.index ?? Math.max(0, beats.findIndex(({ time }) => time >= opening - 0.01))].bar.index;
        const last = beats[after?.index ?? Math.max(0, beats.findLastIndex(({ time }) => time <= closing + 0.01))].bar.index;
        return first <= last ? [{ from: first, to: last }] : [];
    }).sort((a, b) => a.from - b.from);
}

/**
 * @param find Finds the beats in some pieces, in order
 * @param heard Of another time, to go on. The new pieces are added to it.
 * @throws If the recording is not recognized, or what the listener throws
 */
export async function autoSync(
    beats: TabBeat[],
    listener: Listener,
    sampleRate: number,
    find: (pieces: Piece[]) => Promise<FoundBeat[]>,
    onProgress: (progress: SyncProgress) => void = () => {},
    heard: Heard[] = [],
): Promise<AutoSync> {
    const stretches = () => heard.flatMap(({ stretch }) => stretch ?? []);
    const seconds = () => heard.reduce((sum, { piece }) => sum + piece.pcm.length / sampleRate, 0);
    for (let i = 0; i < MAX_PIECES; i++) {
        const next = nextPiece(stretches(), heard.map(({ piece }) => piece), sampleRate, listener.duration, beats.at(-1)?.time ?? 0);
        if (!next) break;
        onProgress({ piece: heard.length + 1, heard: seconds() });
        const added: Heard = { piece: await listener.listen(next.from, next.seconds), stretch: null };
        const wasKnown = stretches().length > 1;
        heard.push(added);
        heard.sort((a, b) => a.piece.time - b.piece.time);
        // Once the place is known, the nearest ones are enough to find another
        const at = heard.indexOf(added);
        const known = (item: Heard) => !wasKnown || item === added || !!item.stretch;
        const before = heard.slice(0, at).filter(known);
        const after = heard.slice(at + 1).filter(known);
        const together = wasKnown ? [...before.slice(-1), added, ...after.slice(0, 1)] : heard;
        const found = await find(together.map(({ piece }) => piece));
        for (const item of wasKnown ? [added] : heard) {
            item.stretch = stretchOf(beats, found, item.piece, sampleRate);
        }
    }
    // A local search may have placed an earlier recording at a later repeat.
    // Reconcile conflicting positions with all the audio already captured.
    let matched = stretches();
    if (matched.some((s, i) => i > 0 && s.beats[0].index <= matched[i - 1].beats.at(-1)!.index)) {
        const found = await find(heard.map(({ piece }) => piece));
        const joint = heard.map(({ piece }) => stretchOf(beats, found, piece, sampleRate, AROUND));
        // A short run can extend a neighboring passage, but cannot anchor one
        // on its own. Check each beat against the neighbor's local clock.
        const supported = joint.flatMap((s, i) => {
            if (!s) return [];
            if (s.beats.length >= MIN_BEATS) return [s];
            const agrees = [joint[i - 1], joint[i + 1]].some((neighbor) => {
                if (!neighbor || neighbor.beats.length < MIN_BEATS) return false;
                const clock = fit(neighbor.beats);
                // Allow 2% drift across the gap, never more than a third of a beat.
                const beat = (s.beats.at(-1)!.time - s.beats[0].time) / (s.beats.at(-1)!.index - s.beats[0].index);
                return s.beats.every((b) => {
                    const gap = Math.max(0, neighbor.beats[0].time - b.time, b.time - neighbor.beats.at(-1)!.time);
                    return Math.abs(clock.at(b.tab) - b.time) < Math.min(beat / 3, GOOD_ERROR_S + 0.02 * gap);
                });
            });
            return agrees ? [s] : [];
        });
        if (supported.length >= 2) {
            matched = supported;
        }
    }
    const consistent = ordered(matched);
    const marks = simplify(beats, consistent, listener.duration);
    if (marks.length < 2) {
        throw new Error("The song was not recognized. Check that it is the same version as the tab, or place the marks by hand.");
    }
    return { marks, doubtful: doubtfulBars(beats, consistent, listener.duration), heard: seconds() };
}
