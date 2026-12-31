// The library as the rest of the app sees it, whoever keeps it. The pages, the sync and any other driver
// (such as an MCP, through commands of features/library/commands.ts) go through this and nothing else.
import type { FileEntry, Files, HistoryEntry, HistoryOrigin, SongEvent, SongList, StoredSong } from "./types.ts";

export interface LoadedSong<D> {
    song: StoredSong<D>;
    data: D;
    files: Files;
}

export interface SongHistory {
    /** Newest first; branches of a conflict after the entry they came from */
    entries: HistoryEntry[];
    current: string;
    /** Keys of the files that this browser keeps */
    kept: Set<string>;
}

export interface FileChange<D> {
    file: Blob;
    filename: string;
    /** Calculated before: a transaction cannot wait for it */
    sha256: string;
    origin: Exclude<HistoryOrigin, "created" | "migrated">;
    restoredFrom?: string;
    /** The current entry when the change was prepared. If the song moved on meanwhile, nothing changes. */
    from: string;
    /**
     * Adapts the document to the new file, which is already in `files` under `file.key`.
     * @param kept Files of earlier states that this browser keeps, to bring back what a context needs
     */
    edit(data: D, files: Files, file: FileEntry, kept: Files): void;
}

export interface LibraryRepository<D> {
    /** "edit" after a local change, which the sync listens to; "refresh" after the sync wrote */
    readonly events: EventTarget;
    /** Whose library it is: the guest of the browser, or an account */
    readonly account: string;
    useAccount(account: string): void;

    // --- Songs ---
    listSongs(account?: string): Promise<StoredSong<D>[]>;
    listTrash(): Promise<StoredSong<D>[]>;
    loadSong(id: string): Promise<LoadedSong<D>>;
    /** @returns The id of the new song */
    addSong(data: unknown, files: Files): Promise<string>;
    /**
     * Changes a song in one transaction: the document is validated again before it is saved.
     * With `changeFiles` the edit also gets the files, and may change them.
     */
    editSong(id: string, edit: (data: D, files: Files) => void, changeFiles?: boolean): Promise<void>;
    /** When it was last opened. It is not a change of the song. */
    recordAccess(id: string): Promise<void>;
    /** To the trash. Its lists keep the reference, so restoring it brings back its place. */
    deleteSong(id: string): Promise<void>;
    restoreSong(id: string): Promise<void>;
    /** Deletes songs of the trash for good */
    purgeSongs(ids: string[]): Promise<void>;

    // --- Lists ---
    listLists(): Promise<SongList[]>;
    /** @returns The id of the new list */
    createList(name: string): Promise<string>;
    renameList(id: string, name: string): Promise<void>;
    /** A song is in a list at most once */
    setInList(id: string, song: string, included: boolean): Promise<void>;
    /** Puts a song in the place of another one of the same list */
    moveInList(id: string, song: string, target: string): Promise<void>;
    /** Moves a list one place: -1 up, 1 down */
    moveList(id: string, offset: number): Promise<void>;
    deleteList(id: string): Promise<void>;

    // --- History of the main file (R71) ---
    /**
     * The entries of a song, newest first, and the current one. The first time, the file that the song
     * has becomes its first entry (`migrated`).
     */
    loadHistory(id: string): Promise<SongHistory>;
    /** The bytes of a file of the song or of its history, if this browser keeps them; null if only the server has them */
    storedFile(id: string, key: string): Promise<Blob | null>;
    /**
     * Gives the song another main file, and records it with what depended on the previous one, in one
     * transaction. Nothing changes if the content is the same.
     * @returns The new entry, or null if the content was the same
     * @throws If the song is no longer at `change.from`
     */
    changeFile(id: string, change: FileChange<D>): Promise<HistoryEntry | null>;
    /** Writes, changes or (empty) removes the note of an entry */
    noteEntry(id: string, entry: string, note: string): Promise<void>;
    /**
     * Removes the files of earlier states. The entries stay. With `localOnly`, only for entries that
     * the server keeps: they stay available from there.
     */
    purgeEntries(id: string, entries: string[], localOnly?: boolean): Promise<void>;
    /** What the history takes in this browser, by song, besides the files that the songs use */
    historyBytes(): Promise<Map<string, number>>;

    // --- For the sync ---
    /** Every entry of a song as it is kept, parents first, without migrating anything */
    listEntries(id: string): Promise<HistoryEntry[]>;
    /** The server took these entries, or the context of a branch */
    acknowledgeEntries(id: string, entries: string[]): Promise<void>;
    /** Entries that came from the server. Those already here are left as they are. */
    receiveEntries(id: string, entries: HistoryEntry[]): Promise<void>;
    /** Saves a state that was only on the server */
    keepHistoryFile(id: string, entry: string, file: Blob): Promise<void>;
    /** The server forgot a song deleted for good, or another device deleted it: its history goes too */
    forgetSong(id: string): Promise<void>;
    /** Gives songs of the guest to the account in use, with their places in the lists */
    adoptGuestSongs(ids: string[]): Promise<void>;
    /**
     * Writes what the server has, only if the song is still as `expected`: a change made meanwhile stays
     * to be sent. With `conflict`, the local changes are kept as a copy.
     */
    applyRemote(remote: StoredSong<D>, expected: StoredSong<D> | undefined, files: Files | undefined, conflict: boolean): Promise<void>;
    /** The server took this revision */
    acknowledge(sent: StoredSong<D>): Promise<void>;
}
