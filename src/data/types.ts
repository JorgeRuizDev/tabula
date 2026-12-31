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
}

export type SongEvent = "edit" | "refresh";
