// The shape of the library, whatever keeps it and whatever document a song holds.

/** The songs of a browser without an account belong to it */
export const GUEST = "guest";

/** A deleted song changes owner, so that neither the library nor the sync sees it */
export const trashOf = (owner: string) => "trash:" + owner;

/** The files of a song, by the key that its document gives each one */
export type Files = Map<string, Blob>;

/** A file that a document points to */
export interface FileEntry {
    key: string;
    filename: string;
    size: number;
}

/**
 * A song as it is kept.
 * - `revision` changes with every edit.
 * - `base` is the revision that the sync last agreed on with the server, or null if it never did.
 *   While they differ, the song has changes to send: that set is the outbox of the sync.
 * - `data` null is a deletion that the server has not heard of yet.
 */
export interface StoredSong<D> {
    owner: string;
    id: string;
    revision: string;
    base: string | null;
    data: D | null;
    createdAt: string;
    lastAccessAt?: string;
    /** Only in the trash */
    deletedAt?: string;
    /**
     * The entry of the history (R71) that the main file was last known to be. If that entry names
     * another file, the file changed without one (a version of the app before the history), and the
     * next change adds it as `migrated`.
     */
    entry?: string;
    /** Deleted for good here: the server still has to forget its history and files */
    purgePending?: boolean;
}

/** Why a state of the main file exists */
export type HistoryOrigin = "created" | "replaced" | "edited" | "restored" | "migrated";

/** The main file, with what identifies its content */
export interface HistoryFile extends FileEntry {
    sha256: string;
}

/**
 * One state of the main file of a song (R71). Entries are only added: only `note`, `purgedAt` and, on
 * a branch, `context` change later. The order comes from `parent`, not from the dates, which come from
 * the clocks of different devices.
 */
export interface HistoryEntry {
    owner: string;
    song: string;
    id: string;
    /** The entry this one came after; null in the first one */
    parent: string | null;
    origin: HistoryOrigin;
    /** The entry that was brought back, if `origin` is "restored" */
    restoredFrom?: string;
    createdAt: string;
    /** Browser and system, such as "Chrome · Windows": nothing that identifies the device */
    device: string;
    file: HistoryFile;
    /** What depended on the file of `parent` when this one took its place */
    previousContext?: unknown;
    /** Its own context, kept only when no entry came after it: a branch of a conflict */
    context?: unknown;
    /** Keys of the files that its contexts need, besides `file` */
    cites: string[];
    note?: string;
    /** When a cleanup removed its file. The entry stays, so that the trace is not broken. */
    purgedAt?: string;
    /** Local only: the server has it */
    synced?: boolean;
    /** Local only: its note, `purgedAt` or `context` changed after the server got it */
    dirty?: boolean;
}

/** What the data layer needs to keep the history of the main file of a document */
export interface HistorySpec<D> {
    /** The file whose states are kept */
    fileOf(doc: D): FileEntry;
    /** What depends on that file and would be lost with it. It must be plain data. */
    contextOf(doc: D): unknown;
    /** The keys of the files that a context needs */
    filesOfContext(context: unknown): string[];
}

/** Ordered references to songs. It stays in this browser. A reference may point to a song in the trash. */
export interface SongList {
    owner: string;
    id: string;
    name: string;
    position: number;
    songs: string[];
}

/** What the data layer needs to know of the document of a song, which the app defines */
export interface DocumentSpec<D> {
    /** Validates a document, with its defaults. @throws If it is not valid */
    parse(value: unknown): D;
    /** The files it points to */
    filesOf(doc: D): FileEntry[];
    /** The MIME type of a file, by its name */
    mediaType(filename: string): string;
    /** Checks the files that came with a document from elsewhere. @throws If they are damaged */
    checkFiles?(doc: D, files: Files): Promise<void>;
    /** The local copy that is kept when the server changed the same song */
    asConflictCopy(doc: D): D;
    history: HistorySpec<D>;
}

export type SongEvent = "edit" | "refresh";
