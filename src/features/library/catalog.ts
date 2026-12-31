/**
 * What the library knows of each arrangement and how it searches, filters and sorts it (R01-R04, N05).
 * It only needs the names of the notes, so opening the library does not load the score engine (N15).
 */
import { noteName } from "@/shared/music/pitch.ts";
export const levels = ["beginner", "intermediate", "advanced"] as const;
export type Level = typeof levels[number];

/** `tuning` holds MIDI notes and starts with the highest string, as in alphaTab. */
export interface CatalogTrack {
    index: number;
    name: string;
    program: number;
    isPercussion: boolean;
    tuning: number[];
    /** Unknown when missing. It is never guessed. */
    level?: Level;
}

export interface Entry {
    id: string;
    title: string;
    artist: string;
    /** Tells apart arrangements of the same song */
    arrangement: string;
    folder: string[];
    fav: boolean;
    created: boolean;
    content?: "tab" | "score" | "chords";
    /** Missing until the file has been read */
    tracks?: CatalogTrack[];
    createdAt: string;
    lastAccessAt?: string;
    originalFilename: string;
    /** Normalized text that the search looks into */
    text: string;
}

export const families = ["guitar", "bass", "drums", "keys", "other"] as const;
export type Family = typeof families[number];

export interface Filters {
    query: string;
    instrument: Family | "";
    /** Notes joined by commas, highest string first */
    tuning: string;
    level: Level | "unknown" | "";
}

export const sorts = { folder: "Folder", title: "Title", artist: "Artist", added: "Date added", opened: "Last opened" };
export type Sort = keyof typeof sorts;

export function normalize(text: string): string {
    return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

export function searchText(entry: Pick<Entry, "title" | "artist" | "arrangement" | "folder">): string {
    return normalize([entry.title, entry.artist, entry.arrangement, ...entry.folder].join("\n"));
}

export function family(track: CatalogTrack): Family {
    if (track.isPercussion) return "drums";
    if (track.program >= 24 && track.program <= 31) return "guitar";
    if (track.program >= 32 && track.program <= 39) return "bass";
    if (track.program <= 7 || (track.program >= 16 && track.program <= 23)) return "keys";
    return "other";
}

/** Standard tuning by number of strings, highest string first */
export const standardTunings: Record<number, number[]> = {
    4: [43, 38, 33, 28],
    5: [43, 38, 33, 28, 23],
    6: [64, 59, 55, 50, 45, 40],
    7: [64, 59, 55, 50, 45, 40, 35],
    8: [64, 59, 55, 50, 45, 40, 35, 30],
};
const tuningNames: Record<string, string> = {
    ...Object.fromEntries(Object.values(standardTunings).map((tuning) => [tuning.join(), "Standard"])),
    "64,59,55,50,45,38": "Drop D",
    "43,38,33,26": "Drop D",
};

/** From the lowest string to the highest, which is how tunings are usually written */
export function tuningLabel(tuning: number[]): string {
    const notes = [...tuning].reverse().map(noteName).join(" ");
    const name = tuningNames[tuning.join()];
    return tuning.length + " strings · " + (name ? name + " · " : "") + notes;
}

/** For the listing, where there is only room for the name */
export function shortTuning(tuning: number[]): string {
    return tuningNames[tuning.join()] ?? [...tuning].reverse().map((note) => noteName(note).replace(/-?\d+$/, "")).join(" ");
}

/** Every tuning in the library for that instrument */
export function tuningsOf(entries: Entry[], instrument: Family | ""): string[] {
    const found = new Set<string>();
    for (const entry of entries) {
        for (const track of entry.tracks ?? []) {
            if (track.tuning.length && (!instrument || family(track) === instrument)) found.add(track.tuning.join());
        }
    }
    return [...found].sort((a, b) => a.split(",").length - b.split(",").length || a.localeCompare(b));
}

export function filtersTracks(filters: Filters): boolean {
    return !!(filters.instrument || filters.tuning || filters.level);
}

/** The instrument, the tuning and the level have to be of the same track. */
export function matchingTracks(entry: Entry, filters: Filters): CatalogTrack[] {
    return (entry.tracks ?? []).filter((track) =>
        (!filters.instrument || family(track) === filters.instrument) &&
        (!filters.tuning || track.tuning.join() === filters.tuning) &&
        (!filters.level || (track.level ?? "unknown") === filters.level)
    );
}

export function filterEntries(entries: Entry[], filters: Filters): Entry[] {
    const words = normalize(filters.query).split(/\s+/).filter(Boolean);
    const byTrack = filtersTracks(filters);
    return entries.filter((entry) => words.every((word) => entry.text.includes(word)) && (!byTrack || matchingTracks(entry, filters).length > 0));
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

export function sortEntries(entries: Entry[], sort: Sort): Entry[] {
    const byTitle = (a: Entry, b: Entry) => collator.compare(a.title, b.title) || collator.compare(a.arrangement, b.arrangement);
    const compare: Record<Sort, (a: Entry, b: Entry) => number> = {
        folder: (a, b) => collator.compare(a.folder.join(" / "), b.folder.join(" / ")) || byTitle(a, b),
        title: byTitle,
        artist: (a, b) => collator.compare(a.artist, b.artist) || byTitle(a, b),
        added: (a, b) => b.createdAt.localeCompare(a.createdAt),
        // Those never opened go last
        opened: (a, b) => (b.lastAccessAt ?? "").localeCompare(a.lastAccessAt ?? "") || byTitle(a, b),
    };
    return [...entries].sort(compare[sort]);
}

/** First tracks offered for a new arrangement */
export const blankTracks = {
    guitar: { name: "Guitar", program: 25, tuning: [64, 59, 55, 50, 45, 40] },
    guitarDropD: { name: "Guitar (drop D)", program: 25, tuning: [64, 59, 55, 50, 45, 38] },
    bass: { name: "Bass", program: 33, tuning: [43, 38, 33, 28] },
    bass5: { name: "Bass (5 strings)", program: 33, tuning: [43, 38, 33, 28, 23] },
    drums: { name: "Drums", program: 0, tuning: [] },
    piano: { name: "Piano", program: 0, tuning: [] },
};

export interface Blank {
    title: string;
    artist: string;
    numerator: number;
    denominator: number;
    tempo: number;
    track: keyof typeof blankTracks;
}
