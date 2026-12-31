/** What can be tapped to align a video: the beat, the drums or the notes of a track (R54). */
import type { model } from "@coderline/alphatab";
import type { BarMap } from "../player/bar-map.ts";
import { writtenClock } from "./media-map.ts";
import { readAttacks } from "../strum/strum-score.ts";
import { pulsesOf } from "./tap-sync.ts";

export interface TapSource {
    id: string;
    name: string;
}

const KICK = [35, 36];
const SNARE = [37, 38, 40];
/** Nobody taps faster: grace notes, flams and tremolos count as one */
const FASTEST_MS = 100;

const isDrums = (track: model.Track) => track.staves.some((staff) => staff.isPercussion);

function drumTicks(track: model.Track, bar: number, midi: number[] | null): number[] {
    return track.staves.flatMap((staff) =>
        staff.bars[bar]?.voices.flatMap((voice) =>
            voice.beats.filter((beat) =>
                !beat.graceType &&
                beat.notes.some((note) => !midi || midi.includes(track.percussionArticulations[note.percussionArticulation]?.outputMidiNumber ?? note.percussionArticulation))
            ).map((beat) => Math.round(beat.displayStart))
        ) ?? []
    );
}

function hasHits(track: model.Track, midi: number[]): boolean {
    return track.staves[0].bars.some((_, bar) => drumTicks(track, bar, midi).length > 0);
}

/** The beat goes first, then the drums, which are the easiest to hear. */
export function tapSources(tracks: model.Track[]): TapSource[] {
    const drums = tracks.filter(isDrums).flatMap((track) => {
        const found: TapSource[] = [];
        const [hasKick, hasSnare] = [hasHits(track, KICK), hasHits(track, SNARE)];
        if (hasSnare) found.push({ id: `snare:${track.index}`, name: `${track.name} · snare` });
        if (hasKick) found.push({ id: `kick:${track.index}`, name: `${track.name} · kick` });
        if (hasKick && hasSnare) found.push({ id: `kit:${track.index}`, name: `${track.name} · kick and snare` });
        if (!hasKick && !hasSnare) found.push({ id: `all:${track.index}`, name: `${track.name} · every hit` });
        return found;
    });
    const notes = tracks.filter((track) => !isDrums(track)).map((track) => ({ id: `notes:${track.index}`, name: `${track.name} · notes` }));
    return [{ id: "beat", name: "The beat" }, ...drums, ...notes];
}

/** Ticks of a source in listening order, with its repeats. */
export function ticksOf(source: string, tracks: model.Track[], map: BarMap): number[] {
    const [kind, index] = source.split(":");
    const track = tracks[Number(index)];
    if (kind === "beat" || !track) {
        return pulsesOf(map);
    }
    const midi = { snare: SNARE, kick: KICK, kit: [...KICK, ...SNARE] }[kind] ?? null;
    const written = new Map<number, number[]>();
    const inBar = (bar: number) => {
        if (!written.has(bar)) {
            const ticks = kind === "notes" ? readAttacks(track, bar).map(({ tick }) => tick) : drumTicks(track, bar, midi);
            written.set(bar, [...new Set(ticks)].sort((a, b) => a - b));
        }
        return written.get(bar)!;
    };
    const clock = writtenClock(map);
    let last = -Infinity;
    return map.bars.flatMap((bar) => inBar(bar.index).map((tick) => bar.start + tick).filter((tick) => tick < bar.end)).filter((tick) => {
        const ms = clock(tick);
        if (ms - last < FASTEST_MS) {
            return false;
        }
        last = ms;
        return true;
    });
}
