// The library as the rest of the app sees it, whoever keeps it. The pages, the sync and any other driver
// (such as an MCP, through commands of features/library/commands.ts) go through this and nothing else.
import type { Files, SongEvent, SongList, StoredSong } from "./types.ts";

export interface LoadedSong<D> {
    song: StoredSong<D>;
    data: D;
    files: Files;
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

    // --- For the sync ---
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
