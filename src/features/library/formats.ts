// The files that a song may have: its score, from Guitar Pro 3 on, and its recordings. Nothing here needs
// the schema of gpc.ts, so the pages that only show songs do not load it.
import type { FileEntry } from "@/data/types.ts";

export const SCORE_EXTENSIONS = ["gp", "gpx", "gp3", "gp4", "gp5"];
export const AUDIO_EXTENSIONS = ["mp3", "ogg", "flac", "m4a"];
/** A score never needs more, and a bigger one would hang the importer */
export const MAX_SCORE_BYTES = 16 * 1024 * 1024;
/** Once uncompressed, a .gp may not take more than this */
const MAX_EXPANDED_BYTES = 64 * 1024 * 1024;

/** ".gp, .gpx, …" for the forms */
export const listExtensions = (extensions: string[]) => extensions.map((extension) => "." + extension).join(", ");
export const scoreExtensionsText = listExtensions(SCORE_EXTENSIONS);
/** What the library imports: a score, or a GPC package with its recordings */
export const importFormats = scoreExtensionsText + ", .gpc";
export const audioExtensionsText = listExtensions(AUDIO_EXTENSIONS);

/** The extension of a file name, in lower case */
export const extensionOf = (filename: string) => filename.split(".").pop()!.toLowerCase();

const ZIP_END = 0x06054b50;
const ZIP_ENTRY = 0x02014b50;
/** The end record of a zip is 22 bytes and may carry a comment of up to 65 535 */
const ZIP_END_SIZE = 22;
const ZIP_COMMENT_MAX = 0xffff;

/**
 * Checks a .gp before alphaTab opens it: a zip whose directory is whole, that holds the score and that does
 * not grow past what can be read. Without reading the entries, only their directory.
 * @throws With what is wrong
 */
function checkGuitarPro7(data: Uint8Array): void {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    if (data.length < 4 || view.getUint32(0, true) !== 0x04034b50) throw new Error("Expected a Guitar Pro archive");
    const lowest = Math.max(0, data.length - ZIP_END_SIZE - ZIP_COMMENT_MAX);
    for (let end = data.length - ZIP_END_SIZE; end >= lowest; end--) {
        if (view.getUint32(end, true) !== ZIP_END || end + ZIP_END_SIZE + view.getUint16(end + 20, true) !== data.length) continue;
        const entries = view.getUint16(end + 10, true);
        if (entries === 0 || entries > 1024) throw new Error("Invalid archive entry count");
        let at = view.getUint32(end + 16, true);
        let expanded = 0;
        let hasScore = false;
        for (let entry = 0; entry < entries; entry++) {
            if (at + 46 > end || view.getUint32(at, true) !== ZIP_ENTRY) throw new Error("Damaged archive directory");
            const nameLength = view.getUint16(at + 28, true);
            hasScore ||= new TextDecoder().decode(data.subarray(at + 46, at + 46 + nameLength)) === "Content/score.gpif";
            expanded += view.getUint32(at + 24, true);
            if (expanded > MAX_EXPANDED_BYTES) throw new Error("Expanded score exceeds 64 MiB");
            at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
        }
        if (!hasScore || at !== end) throw new Error("Missing or damaged Guitar Pro score");
        return;
    }
    throw new Error("Incomplete Guitar Pro archive");
}

/**
 * Whether the bytes are a score of the kind that their extension says.
 * @throws With what is wrong, for the musician
 */
export function checkScoreFile(data: Uint8Array, extension: string): void {
    if (data.length === 0) throw new Error("Empty score");
    if (data.length > MAX_SCORE_BYTES) throw new Error("Score exceeds 16 MiB");
    if (extension === "gp") return checkGuitarPro7(data);
    const start = new TextDecoder().decode(data.subarray(0, 31));
    // Guitar Pro 6 is compressed (BCFZ) or not (BCFS)
    if (extension === "gpx" && (start.startsWith("BCFZ") || start.startsWith("BCFS"))) return;
    // Before it, a byte with the length and then the name of the version
    const version = /^gp([345])$/.exec(extension)?.[1];
    if (version && start.startsWith(`FICHIER GUITAR PRO v${version}.`, 1)) return;
    throw new Error("Unsupported Guitar Pro version or damaged file");
}

/** The 128 instruments of General MIDI, by program */
const GENERAL_MIDI = [
    "Acoustic Grand Piano",
    "Bright Acoustic Piano",
    "Electric Grand Piano",
    "Honky-tonk Piano",
    "Electric Piano 1",
    "Electric Piano 2",
    "Harpsichord",
    "Clavinet",
    "Celesta",
    "Glockenspiel",
    "Music Box",
    "Vibraphone",
    "Marimba",
    "Xylophone",
    "Tubular Bells",
    "Dulcimer",
    "Drawbar Organ",
    "Percussive Organ",
    "Rock Organ",
    "Church Organ",
    "Reed Organ",
    "Accordion",
    "Harmonica",
    "Tango Accordion",
    "Acoustic Guitar (nylon)",
    "Acoustic Guitar (steel)",
    "Electric Guitar (jazz)",
    "Electric Guitar (clean)",
    "Electric Guitar (muted)",
    "Overdriven Guitar",
    "Distortion Guitar",
    "Guitar Harmonics",
    "Acoustic Bass",
    "Electric Bass (finger)",
    "Electric Bass (pick)",
    "Fretless Bass",
    "Slap Bass 1",
    "Slap Bass 2",
    "Synth Bass 1",
    "Synth Bass 2",
    "Violin",
    "Viola",
    "Cello",
    "Contrabass",
    "Tremolo Strings",
    "Pizzicato Strings",
    "Orchestral Harp",
    "Timpani",
    "String Ensemble 1",
    "String Ensemble 2",
    "Synth Strings 1",
    "Synth Strings 2",
    "Choir Aahs",
    "Voice Oohs",
    "Synth Choir",
    "Orchestra Hit",
    "Trumpet",
    "Trombone",
    "Tuba",
    "Muted Trumpet",
    "French Horn",
    "Brass Section",
    "Synth Brass 1",
    "Synth Brass 2",
    "Soprano Sax",
    "Alto Sax",
    "Tenor Sax",
    "Baritone Sax",
    "Oboe",
    "English Horn",
    "Bassoon",
    "Clarinet",
    "Piccolo",
    "Flute",
    "Recorder",
    "Pan Flute",
    "Blown Bottle",
    "Shakuhachi",
    "Whistle",
    "Ocarina",
    "Lead 1 (square)",
    "Lead 2 (sawtooth)",
    "Lead 3 (calliope)",
    "Lead 4 (chiff)",
    "Lead 5 (charang)",
    "Lead 6 (voice)",
    "Lead 7 (fifths)",
    "Lead 8 (bass + lead)",
    "Pad 1 (new age)",
    "Pad 2 (warm)",
    "Pad 3 (polysynth)",
    "Pad 4 (choir)",
    "Pad 5 (bowed)",
    "Pad 6 (metallic)",
    "Pad 7 (halo)",
    "Pad 8 (sweep)",
    "FX 1 (rain)",
    "FX 2 (soundtrack)",
    "FX 3 (crystal)",
    "FX 4 (atmosphere)",
    "FX 5 (brightness)",
    "FX 6 (goblins)",
    "FX 7 (echoes)",
    "FX 8 (sci-fi)",
    "Sitar",
    "Banjo",
    "Shamisen",
    "Koto",
    "Kalimba",
    "Bagpipe",
    "Fiddle",
    "Shanai",
    "Tinkle Bell",
    "Agogo",
    "Steel Drums",
    "Woodblock",
    "Taiko Drum",
    "Melodic Tom",
    "Synth Drum",
    "Reverse Cymbal",
    "Guitar Fret Noise",
    "Breath Noise",
    "Seashore",
    "Bird Tweet",
    "Telephone Ring",
    "Helicopter",
    "Applause",
    "Gunshot",
];

/** The name of an instrument of General MIDI, such as "Electric Bass (finger)" */
export const programName = (program: number) => GENERAL_MIDI[program] ?? `Program ${program}`;

const mediaTypes: Record<string, string> = {
    mp3: "audio/mpeg",
    ogg: "audio/ogg",
    m4a: "audio/mp4",
    flac: "audio/flac",
    wav: "audio/wav",
};
export function mediaType(filename: string) {
    return mediaTypes[filename.split(".").pop()!.toLowerCase()];
}

/** Every file that a song keeps */
export function filesOf(data: { score: FileEntry; media: FileEntry[]; clips?: FileEntry[] }): FileEntry[] {
    return [data.score, ...data.media, ...data.clips ?? []];
}
