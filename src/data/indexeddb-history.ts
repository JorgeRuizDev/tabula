// The history of the main file in IndexedDB (R71): the entries in `history`, and in `historyFiles` the
// files that the history needs and the songs no longer have. A file is in one of the two places, never
// in both: when an edit takes it out of a song, it moves to `historyFiles` in the same transaction, and
// when a restoration brings it back, it moves back.
//
// The history is kept under the owner of the song (the account or the guest of the browser) and its id,
// also while the song is in the trash: the trash moves the song, not its states.
import { request } from "./idb.ts";
import { citedKeys } from "./history.ts";
import type { Files, HistoryEntry } from "./types.ts";

/** Every key of a song: arrays sort after strings, so [owner, song, []] is past any key of it */
export const songRange = (owner: string, song: string) => IDBKeyRange.bound([owner, song], [owner, song, []]);
export const ownerRange = (owner: string) => IDBKeyRange.bound([owner], [owner, []]);

export const entriesOf = (history: IDBObjectStore, owner: string, song: string): Promise<HistoryEntry[]> => request(history.index("song").getAll([owner, song]));

/** The files that this browser keeps only for the history of a song */
export async function keptFiles(historyFiles: IDBObjectStore, owner: string, song: string): Promise<Files> {
    const range = songRange(owner, song);
    const [keys, blobs] = await Promise.all([request(historyFiles.getAllKeys(range)), request<Blob[]>(historyFiles.getAll(range))]);
    return new Map(keys.map((key, i) => [(key as string[])[2], blobs[i]]));
}

/**
 * After the files of a song changed: what it no longer has and the history needs is kept apart, and
 * what it has again is no longer kept twice.
 */
export function settleFiles(historyFiles: IDBObjectStore, owner: string, song: string, before: Files, after: Files, entries: HistoryEntry[]): void {
    const cited = citedKeys(entries);
    for (const [key, blob] of before) {
        if (!after.has(key) && cited.has(key)) historyFiles.put(blob, [owner, song, key]);
    }
    for (const key of after.keys()) historyFiles.delete([owner, song, key]);
}

/** Removes the kept files that nothing cites any more, and that are not in the song */
export async function dropUncited(historyFiles: IDBObjectStore, owner: string, song: string, entries: HistoryEntry[]): Promise<void> {
    const cited = citedKeys(entries);
    for (const key of (await keptFiles(historyFiles, owner, song)).keys()) {
        if (!cited.has(key)) historyFiles.delete([owner, song, key]);
    }
}

/**
 * Copies or moves the history of a song to another owner or id. Entries that change song are new to
 * the server, as is everything that a guest gives to an account.
 */
export async function moveHistory(history: IDBObjectStore, historyFiles: IDBObjectStore, from: [string, string], to: [string, string], keepSource = false): Promise<void> {
    const [entries, kept] = await Promise.all([entriesOf(history, ...from), keptFiles(historyFiles, ...from)]);
    const sameOnServer = from[1] === to[1];
    for (const entry of entries) {
        history.put({ ...entry, owner: to[0], song: to[1], synced: sameOnServer && entry.synced, dirty: sameOnServer && entry.dirty });
        if (!keepSource) history.delete([...from, entry.id]);
    }
    for (const [key, blob] of kept) {
        historyFiles.put(blob, [...to, key]);
        if (!keepSource) historyFiles.delete([...from, key]);
    }
}

/** Deletes the history of a song and its files */
export function deleteHistory(history: IDBObjectStore, historyFiles: IDBObjectStore, owner: string, song: string): void {
    history.delete(songRange(owner, song));
    historyFiles.delete(songRange(owner, song));
}
