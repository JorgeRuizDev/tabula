import { exporter, importer, type Settings } from "@coderline/alphatab";
import { noteName } from "@/shared/music/pitch.ts";
import { type Blank, blankTracks } from "./catalog.ts";

/** A Guitar Pro file with one bar of rests that fills the meter (R06). */
export function createBlank(blank: Blank, settings: Settings): Uint8Array {
    const { name, program, tuning } = blankTracks[blank.track];
    const score = importer.ScoreLoader.loadAlphaTex(
        [
            `\\track "${name}" {instrument ${program}} \\staff{${tuning.length ? "tabs" : "score"}}`,
            tuning.length ? `\\tuning (${tuning.map(noteName).join(" ")})` : "",
            `\\ts ${blank.numerator} ${blank.denominator} \\tempo ${blank.tempo}`,
            Array(blank.numerator).fill(`r.${blank.denominator}`).join(" "),
        ].join("\n"),
        settings,
    );
    score.title = blank.title;
    score.artist = blank.artist;
    if (blank.track === "drums") {
        const [track] = score.tracks;
        track.playbackInfo.primaryChannel = track.playbackInfo.secondaryChannel = 9;
        track.staves[0].isPercussion = true;
    }
    return new exporter.Gp7Exporter().export(score, settings);
}
