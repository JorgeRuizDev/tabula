import * as alphaTab from "@coderline/alphatab";

/** Major keys by their number of sharps (positive) or flats (negative), and their relative minors */
const MAJOR = ["Cb", "Gb", "Db", "Ab", "Eb", "Bb", "F", "C", "G", "D", "A", "E", "B", "F#", "C#"];
const MINOR = ["Abm", "Ebm", "Bbm", "Fm", "Cm", "Gm", "Dm", "Am", "Em", "Bm", "F#m", "C#m", "G#m", "D#m", "A#m"];

/** Key of a bar, such as "G (Major)" or "Em (Minor)" */
export function getKeySignature(bar: alphaTab.model.Bar): string {
    const isMinor = bar.keySignatureType === alphaTab.model.KeySignatureType.Minor;
    const name = (isMinor ? MINOR : MAJOR)[bar.keySignature + 7] ?? "?";
    return `${name} (${isMinor ? "Minor" : "Major"})`;
}
