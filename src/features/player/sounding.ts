/** Which tracks have notes at a moment of the score (R18). */
import type { model } from "@coderline/alphatab";

/**
 * Indexes of the tracks with a note under way. Rests are not, and tied notes are.
 * @param bar Written bar, zero-based
 * @param offset Ticks from the start of that bar
 */
export function soundingTracks(tracks: model.Track[], bar: number, offset: number): number[] {
    const isUnderWay = (beat: model.Beat) => beat.notes.length > 0 && beat.playbackStart <= offset && offset < beat.playbackStart + beat.playbackDuration;
    return tracks.filter((track) => track.staves.some((staff) => staff.bars[bar]?.voices.some((voice) => voice.beats.some(isUnderWay)))).map((track) => track.index);
}
