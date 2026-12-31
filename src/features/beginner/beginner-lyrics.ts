/**
 * Beginner mode (R78): the lyrics as a karaoke, in the order the song is played. Plain data: no DOM, no player.
 *
 * They come from the track that sings the most, whichever track is shown. A bar that is played again sings its
 * next verse when it has one, and its first one if not.
 */
import type { model } from "@coderline/alphatab";
import type { BarMap } from "../player/bar-map.ts";

export interface KaraokeSyllable {
    /** As it is shown, with the space after it when the word ends */
    text: string;
    /** Playback ticks */
    tick: number;
    end: number;
}

export interface KaraokeLine {
    start: number;
    end: number;
    syllables: KaraokeSyllable[];
}

/** A silence this long starts another line */
const BREAK_TICKS = 1920;
/** Letters a line can hold on a phone */
const LINE_LETTERS = 34;

const beatsOf = (track: model.Track) => track.staves.flatMap(({ bars }) => bars.flatMap(({ voices }) => voices.flatMap(({ beats }) => beats)));
const sungIn = (track: model.Track) => beatsOf(track).filter(({ lyrics }) => lyrics?.some((text) => text.trim())).length;

/** The beats of a written bar that are sung, in their order */
function sungBeats(track: model.Track, bar: number): model.Beat[] {
    return track.staves.flatMap((staff) => staff.bars[bar]?.voices ?? []).flatMap((voice) => voice.beats)
        .filter((beat) => !beat.graceType && beat.lyrics?.some((text) => text.trim()))
        .sort((a, b) => a.playbackStart - b.playbackStart);
}

/** The syllables of the song in playback order */
function syllablesOf(singer: model.Track, map: BarMap): KaraokeSyllable[] {
    const syllables: KaraokeSyllable[] = [];
    const passes = new Map<number, number>();
    for (const played of map.bars) {
        const pass = passes.get(played.index) ?? 0;
        passes.set(played.index, pass + 1);
        const beats = sungBeats(singer, played.index);
        const verse = beats.some((beat) => beat.lyrics?.[pass]?.trim()) ? pass : 0;
        for (const beat of beats) {
            const raw = beat.lyrics?.[verse]?.trim();
            if (!raw) continue;
            // A syllable that goes on in the same word ends with a dash
            const goesOn = raw.endsWith("-");
            const text = raw.replace(/-+$/, "").replaceAll("+", " ");
            const tick = played.start + beat.playbackStart;
            syllables.push({ text: goesOn ? text : text + " ", tick, end: tick + beat.playbackDuration });
        }
    }
    return syllables;
}

const lettersOf = (line: KaraokeSyllable[]) => line.reduce((sum, { text }) => sum + text.length, 0);

export function buildKaraoke(tracks: model.Track[], map: BarMap): KaraokeLine[] {
    const singer = tracks.reduce<model.Track | undefined>((most, track) => sungIn(track) > (most ? sungIn(most) : 0) ? track : most, undefined);
    if (!singer) return [];
    const lines: KaraokeSyllable[][] = [];
    let line: KaraokeSyllable[] = [];
    for (const syllable of syllablesOf(singer, map)) {
        const last = line.at(-1);
        // A long line is broken between words
        const isFull = !!last && last.text.endsWith(" ") && lettersOf(line) + syllable.text.length > LINE_LETTERS;
        if (last && (syllable.tick - last.end >= BREAK_TICKS || isFull)) {
            lines.push(line);
            line = [];
        }
        line.push(syllable);
    }
    if (line.length) lines.push(line);
    return lines.map((syllables) => {
        // A syllable lasts until the next one at most
        syllables.forEach((syllable, i) => syllable.end = Math.min(syllable.end, syllables[i + 1]?.tick ?? syllable.end));
        syllables.at(-1)!.text = syllables.at(-1)!.text.trimEnd();
        return { start: syllables[0].tick, end: syllables.at(-1)!.end, syllables };
    });
}

/** Time before a line is shown, and after it ends while no other comes */
const LEAD_TICKS = 7680;
const HOLD_TICKS = 960;

/** The line to sing at a tick, and the next one when it comes soon after. */
export function linesAround(lines: KaraokeLine[], tick: number): { current: number; next: number } {
    const current = lines.findIndex(({ end }) => end + HOLD_TICKS > tick);
    if (current < 0 || lines[current].start - LEAD_TICKS > tick) return { current: -1, next: -1 };
    const following = lines[current + 1];
    return { current, next: following && following.start - lines[current].end < LEAD_TICKS ? current + 1 : -1 };
}

/**
 * How far the line is sung at a tick, in syllables: 2.5 is halfway through the third one. The view softens the
 * edge, because the lyrics of a file are not always exactly in time.
 */
export function sungAt(line: KaraokeLine, tick: number): number {
    let sung = 0;
    for (const { tick: start, end } of line.syllables) {
        if (tick < start) break;
        sung += end > start ? Math.min(1, (tick - start) / (end - start)) : 1;
    }
    return sung;
}
