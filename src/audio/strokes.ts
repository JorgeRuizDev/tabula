/**
 * Which way the pick moves in each note that the string models play. It is what
 * the strumming guide shows (R69, R70): the pattern given to the bar, then what
 * the score says, and otherwise down and up along the steps of the bar.
 */
import type { model } from "@coderline/alphatab";
import { type StringScore, stringScore, UP } from "./articulations.ts";
import { TICKS_PER_WHOLE } from "../features/cues/cues.ts";
import { readAttacks } from "../features/strum/strum-score.ts";
import { type GuideBar, guideFor, type StrumBook } from "../features/strum/strum.ts";

const NO_BOOK: StrumBook = { patterns: [], assignments: [] };

/** The strings of the last score with the direction of each note, and the notes that one movement strikes. */
export function pickedScore(book: StrumBook = NO_BOOK): StringScore {
    const { beats = [], ...score } = stringScore();
    const events = score.events.slice();
    const strokes: number[] = [];
    const guides = new Map<string, GuideBar>();

    const isUp = (beat: model.Beat): boolean => {
        const { bar } = beat.voice;
        const { index: track } = bar.staff.track;
        const { timeSignatureNumerator: numerator, timeSignatureDenominator: denominator } = bar.masterBar;
        const id = `${track}:${bar.staff.index}:${bar.index}`;
        let guide = guides.get(id);
        if (!guide) {
            // The guide reads the first staff of a track
            const staff = { staves: [bar.staff] } as unknown as model.Track;
            guide = guideFor(book, track, bar.index, { numerator, denominator }, readAttacks(staff, bar.index));
            guides.set(id, guide);
        }
        // Between two steps the hand is still in the movement of the first one
        const step = Math.floor(Math.round(beat.displayStart) * guide.division / TICKS_PER_WHOLE + 1e-6);
        const stroke = guide.steps[step]?.stroke;
        return stroke === "up" || (stroke !== "down" && step % 2 === 1);
    };

    let last: model.Beat | undefined;
    let up = false;
    let start = 0;
    let stroke = -1;
    const struck = new Set<number>();
    for (let i = 0; i * 7 < events.length; i++) {
        const beat = beats[i] as model.Beat;
        const tick = events[i * 7 + 1];
        const slot = events[i * 7 + 4];
        const isAgain = beat === last && struck.has(slot);
        if (beat !== last || isAgain) {
            // Tremolo picking alternates inside its beat. In a repeated bar the beat starts anew
            up = isAgain && tick > start && tick - start < beat.playbackDuration ? !up : isUp(beat);
            if (!isAgain || tick - start >= beat.playbackDuration) start = tick;
            struck.clear();
            stroke++;
            last = beat;
        }
        struck.add(slot);
        strokes.push(stroke);
        if (up) events[i * 7 + 6] |= UP;
    }
    return { ...score, events, strokes };
}
