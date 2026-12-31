/**
 * What happens to cues and strumming patterns when the score file is replaced (R52, R70).
 * Those that may have lost their place wait for the musician. They are never moved to another bar with the same number.
 * What was measured in a recording can be measured again: what may have lost its place is dropped.
 */
import type { model } from "@coderline/alphatab";
import { type Cue, withCuePlacements } from "../cues/cues.ts";
import type { TrackExpression } from "../pitch/expression.ts";
import { matchTracks, type MixerTrack } from "../../audio/mixer.ts";
import type { StrumBook } from "../strum/strum.ts";

export interface BarSignature {
    /** Meter, repeats and jumps */
    form: string;
    /** Notes and rhythm of every track */
    music: string;
}

export function barSignatures(score: model.Score): BarSignature[] {
    return score.masterBars.map((bar) => ({
        form: JSON.stringify([bar.timeSignatureNumerator, bar.timeSignatureDenominator, bar.isAnacrusis, bar.isRepeatStart, bar.repeatCount, bar.alternateEndings, [...bar.directions ?? []]]),
        music: JSON.stringify(
            score.tracks.map((track) =>
                track.staves.map((staff) =>
                    staff.bars[bar.index].voices.map((voice) =>
                        voice.beats.map((beat) => [beat.duration, beat.dots, beat.tupletNumerator, beat.notes.map((note) => [note.string, note.fret, note.realValue])])
                    )
                )
            ),
        ),
    }));
}

/** First bar that cannot be told to be the same one, null when all can. */
export function firstUnsureBar(before: BarSignature[], after: BarSignature[]): number | null {
    // The same bars with other notes: each one is still in its place
    if (before.length === after.length && before.every(({ form }, i) => form === after[i].form)) {
        return null;
    }
    const first = before.findIndex(({ form, music }, i) => form !== after[i]?.form || music !== after[i]?.music);
    return first < 0 ? before.length : first;
}

interface Anchored {
    cues: Cue[];
    practice: { strum?: StrumBook; expression?: TrackExpression[] };
}

/** @returns How many of them wait for a new place */
export function followScore(data: Anchored, tracks: { before: MixerTrack[]; after: MixerTrack[] }, bars: { before: BarSignature[]; after: BarSignature[] }): number {
    const newIndex = new Map([...matchTracks(tracks.after, tracks.before)].map(([after, before]) => [before.index, after.index]));
    const unsure = firstUnsureBar(bars.before, bars.after) ?? Infinity;
    let pending = 0;
    const place = <T extends { bar: number; track?: number; status: "ok" | "pending" }>(item: T): T => {
        if (item.status === "pending") {
            return item;
        }
        const track = item.track === undefined ? undefined : newIndex.get(item.track);
        if (item.bar >= unsure || (item.track !== undefined && track === undefined)) {
            pending++;
            return { ...item, track: track ?? item.track, status: "pending" };
        }
        return { ...item, track };
    };
    data.cues = data.cues.map((cue) => {
        if (!cue.placements) return place(cue);
        const placements = cue.placements.map((item) => {
            const { bar, status } = place({ ...item, track: cue.track });
            return { bar, status };
        });
        const track = cue.track === undefined ? undefined : newIndex.get(cue.track) ?? cue.track;
        return withCuePlacements({ ...cue, track }, placements);
    });
    if (data.practice.strum) {
        data.practice.strum = { ...data.practice.strum, assignments: data.practice.strum.assignments.map(place) };
    }
    data.practice.expression = data.practice.expression?.flatMap((item) => {
        const track = newIndex.get(item.track);
        const notes = item.notes.filter(({ bar }) => bar < unsure);
        return track === undefined || !notes.length ? [] : [{ ...item, track, notes }];
    });
    return pending;
}
