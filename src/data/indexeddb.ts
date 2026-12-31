// The library in IndexedDB, the only copy that the app reads. Everything works with it alone; a sync,
// if there is one, brings it in line with a server afterwards.
import { canPurge, keyFor, MAX_NOTE, migrationOf, namesFile, newEntry, ordered, sha256, uploadOrder } from "./history.ts";
import { openDatabase, request, transaction } from "./idb.ts";
import { deleteHistory, dropUncited, entriesOf, keptFiles, moveHistory, ownerRange, settleFiles, songRange } from "./indexeddb-history.ts";
import type { LibraryRepository, LoadedSong, SongHistory } from "./repository.ts";
import { type DocumentSpec, type Files, GUEST, type HistoryEntry, type SongEvent, type SongList, type StoredSong, trashOf } from "./types.ts";

export const LIBRARY_DB = "tabula-library";
/** 3 adds the history of the main file (R71). A version of the app before it can no longer open the library. */
const VERSION = 3;
const STORES = ["songs", "files", "lists", "history", "historyFiles"] as const;
type Stores = Record<(typeof STORES)[number], IDBObjectStore>;

const newId = () => crypto.randomUUID();
const now = () => new Date().toISOString();

function listName(name: string): string {
    const clean = name.trim();
    if (!clean) throw new Error("Enter a name for the list");
    return clean.slice(0, 512);
}

/** Without room, a change is refused whole, and says why */
function explained(error: unknown): unknown {
    const name = error instanceof DOMException || error instanceof Error ? error.name : "";
    return name === "QuotaExceededError" ? new Error("There is not enough space in this browser. Nothing was changed: free some space in Settings, Local Storage, and try again.") : error;
}

/** Plain data, apart from the document that an edit goes on to change */
const copyOf = <T>(value: T): T => (value === undefined ? value : structuredClone(value));

/**
 * @param loadSpec What a song holds. It is loaded the first time a song is written, not to open the
 *   library: reading the songs does not need it.
 */
export function createIndexedDbLibrary<D>(loadSpec: () => Promise<DocumentSpec<D>>, name = LIBRARY_DB): LibraryRepository<D> {
    const events = new EventTarget();
    let loaded: Promise<DocumentSpec<D>> | undefined;
    const specOf = () => (loaded ??= loadSpec());
    let account = GUEST;
    let database: Promise<IDBDatabase> | undefined;

    const open = () =>
        database ??= openDatabase(name, {
            version: VERSION,
            blocked: "Close the other Tabula windows and reload to update the library",
            upgrade(db, oldVersion) {
                if (oldVersion < 1) {
                    db.createObjectStore("songs", { keyPath: ["owner", "id"] }).createIndex("owner", "owner");
                    db.createObjectStore("files");
                }
                if (oldVersion < 2) db.createObjectStore("lists", { keyPath: ["owner", "id"] }).createIndex("owner", "owner");
                // The songs of before get their first entry when they need it, not here
                if (oldVersion < 3) {
                    db.createObjectStore("history", { keyPath: ["owner", "song", "id"] }).createIndex("song", ["owner", "song"]);
                    db.createObjectStore("historyFiles");
                }
            },
        });

    const write = async <T>(action: (stores: Stores) => T | Promise<T>) => {
        try {
            return await transaction(await open(), STORES, "readwrite", action);
        } catch (error) {
            throw explained(error);
        }
    };
    const emit = (event: SongEvent) => events.dispatchEvent(new Event(event));
    const getSong = (songs: IDBObjectStore, key: IDBValidKey): Promise<StoredSong<D> | undefined> => request(songs.get(key));
    const getEntry = (history: IDBObjectStore, song: string, id: string): Promise<HistoryEntry | undefined> => request(history.get([account, song, id]));

    async function listsOf(lists: IDBObjectStore, owner = account): Promise<SongList[]> {
        const found: SongList[] = await request(lists.index("owner").getAll(owner));
        return found.sort((a, b) => a.position - b.position);
    }

    function editList(id: string, edit: (list: SongList) => void) {
        return write(async ({ lists }) => {
            const list: SongList | undefined = await request(lists.get([account, id]));
            if (!list) throw new Error("List unavailable");
            edit(list);
            lists.put(list);
        });
    }

    /** Changes entries of a song that the server may already have: it is told on the next pass */
    function editEntries(song: string, edit: (entries: HistoryEntry[], stores: Stores, current: string | undefined) => HistoryEntry[] | Promise<HistoryEntry[]>) {
        return write(async (stores) => {
            const entries = await entriesOf(stores.history, account, song);
            const current = (await getSong(stores.songs, [account, song]))?.entry;
            for (const entry of await edit(entries, stores, current)) stores.history.put(entry.synced ? { ...entry, dirty: true } : entry);
        });
    }

    /** The file that a song has now becomes an entry, if no entry names it. @returns The current entry */
    async function migrate(id: string): Promise<string> {
        const spec = await specOf();
        const db = await open();
        const tx = db.transaction(["songs", "history"]);
        const song = await getSong(tx.objectStore("songs"), [account, id]);
        if (!song?.data) throw new Error("Song unavailable in this library");
        const known = song.entry ? await getEntry(tx.objectStore("history"), id, song.entry) : undefined;
        if (namesFile(known, spec.history.fileOf(song.data))) return known!.id;
        for (let attempt = 0; attempt < 3; attempt++) {
            const { data, files } = await repository.loadSong(id);
            const main = spec.history.fileOf(data);
            const digest = await sha256(files.get(main.key)!);
            const done = await write(async ({ songs, history }) => {
                const current = await getSong(songs, [account, id]);
                if (!current?.data) throw new Error("Song unavailable");
                const file = spec.history.fileOf(current.data);
                // Replaced meanwhile: the digest is of another file
                if (file.key !== main.key) return null;
                const entries = await entriesOf(history, account, id);
                const known = entries.find((entry) => entry.id === current.entry);
                if (namesFile(known, file)) return known!.id;
                // Another device may have migrated it already, or it is a restored state
                const found = ordered(entries).find((entry) => entry.file.key === file.key);
                const entry = found ?? migrationOf(account, id, { ...file, sha256: digest }, known?.id ?? ordered(entries)[0]?.id ?? null);
                if (!found) history.put(entry);
                // Not a change of the song: the pointer travels with its next change
                songs.put({ ...current, entry: entry.id });
                return entry.id;
            });
            if (done) return done;
        }
        throw new Error("The score keeps changing in another window. Reload and try again.");
    }

    /** Purges songs of the trash, and their history unless the song is alive under the same id */
    async function purge(ids: string[], { songs, files, lists, history, historyFiles }: Stores, tellServer: boolean) {
        const gone = new Set<string>();
        for (const id of ids) {
            songs.delete([trashOf(account), id]);
            files.delete([trashOf(account), id]);
            const live = await getSong(songs, [account, id]);
            if (live?.data) continue;
            gone.add(id);
            deleteHistory(history, historyFiles, account, id);
            if (live && account !== GUEST) songs.put({ ...live, purgePending: tellServer || undefined });
        }
        for (const list of await listsOf(lists)) {
            if (list.songs.some((id) => gone.has(id))) lists.put({ ...list, songs: list.songs.filter((id) => !gone.has(id)) });
        }
    }

    const repository: LibraryRepository<D> = {
        events,
        get account() {
            return account;
        },
        useAccount(next) {
            account = next;
        },

        async listSongs(owner = account) {
            const db = await open();
            return request(db.transaction("songs").objectStore("songs").index("owner").getAll(owner));
        },

        listTrash: () => repository.listSongs(trashOf(account)),

        async loadSong(id): Promise<LoadedSong<D>> {
            const db = await open();
            const tx = db.transaction(["songs", "files"]);
            const key = [account, id];
            const [song, files] = await Promise.all([getSong(tx.objectStore("songs"), key), request<Files | undefined>(tx.objectStore("files").get(key))]);
            if (!song?.data || !files) throw new Error("Song unavailable in this library");
            return { song, data: song.data, files };
        },

        async addSong(data, files) {
            const spec = await specOf();
            const doc = spec.parse(data);
            const main = spec.history.fileOf(doc);
            const blob = files.get(main.key);
            if (!blob) throw new Error("The song came without its main file");
            const song: StoredSong<D> = { owner: account, id: newId(), revision: newId(), base: null, data: doc, createdAt: now() };
            const first = newEntry({ owner: account, song: song.id, parent: null, origin: "created", file: { ...main, sha256: await sha256(blob) } });
            await write(({ songs, files: blobs, history }) => {
                songs.add({ ...song, entry: first.id });
                blobs.add(files, [song.owner, song.id]);
                history.add(first);
            });
            emit("edit");
            return song.id;
        },

        async editSong(id, edit, changeFiles = false) {
            const spec = await specOf();
            const key = [account, id];
            await write(async ({ songs, files: blobs, history, historyFiles }) => {
                const song = await getSong(songs, key);
                if (!song?.data) throw new Error("Song unavailable");
                const main = spec.history.fileOf(song.data).key;
                const files: Files = changeFiles ? await request(blobs.get(key)) : new Map();
                const before = new Map(files);
                edit(song.data, files);
                const data = spec.parse(song.data);
                if (spec.history.fileOf(data).key !== main) throw new Error("The score changes only through its history");
                songs.put({ ...song, data, revision: newId() });
                if (!changeFiles) return;
                settleFiles(historyFiles, account, id, before, files, await entriesOf(history, account, id));
                blobs.put(files, key);
            });
            emit("edit");
        },

        async recordAccess(id) {
            await write(async ({ songs }) => {
                const song = await getSong(songs, [account, id]);
                if (song?.data) songs.put({ ...song, lastAccessAt: now() });
            });
        },

        async deleteSong(id) {
            const key = [account, id];
            const trash = trashOf(account);
            await write(async ({ songs, files }) => {
                const song = await getSong(songs, key);
                if (!song?.data) return;
                songs.put({ ...song, owner: trash, deletedAt: now() });
                files.put(await request(files.get(key)), [trash, id]);
                // An account keeps the deletion until the server hears of it
                if (account === GUEST) songs.delete(key);
                else songs.put({ ...song, revision: newId(), data: null });
                files.delete(key);
            });
            emit("edit");
        },

        async restoreSong(id) {
            const from = [trashOf(account), id];
            await write(async ({ songs, files, history, historyFiles }) => {
                const trashed = await getSong(songs, from);
                if (!trashed) throw new Error("Song unavailable in the trash");
                const { deletedAt: _, ...song } = trashed;
                const current = await getSong(songs, [account, id]);
                // Another device may have kept editing it: then the restored one is a new song, with a copy of the history
                const restoredId = current?.data ? newId() : id;
                songs.put({ ...song, owner: account, id: restoredId, revision: newId(), base: current && !current.data ? current.base : null, purgePending: undefined });
                files.put(await request(files.get(from)), [account, restoredId]);
                if (restoredId !== id) await moveHistory(history, historyFiles, [account, id], [account, restoredId], true);
                songs.delete(from);
                files.delete(from);
            });
            emit("edit");
        },

        async purgeSongs(ids) {
            await write((stores) => purge(ids, stores, true));
        },

        async listLists() {
            const db = await open();
            return listsOf(db.transaction("lists").objectStore("lists"));
        },

        createList(name) {
            return write(async ({ lists }) => {
                const position = Math.max(-1, ...(await listsOf(lists)).map((list) => list.position)) + 1;
                const list: SongList = { owner: account, id: newId(), name: listName(name), position, songs: [] };
                lists.add(list);
                return list.id;
            });
        },

        renameList: (id, name) => editList(id, (list) => (list.name = listName(name))),

        setInList: (id, song, included) =>
            editList(id, (list) => {
                if (!included) list.songs = list.songs.filter((entry) => entry !== song);
                else if (!list.songs.includes(song)) list.songs.push(song);
            }),

        moveInList: (id, song, target) =>
            editList(id, ({ songs }) => {
                const [from, to] = [songs.indexOf(song), songs.indexOf(target)];
                if (from < 0 || to < 0) throw new Error("Song unavailable in this list");
                songs.splice(to, 0, ...songs.splice(from, 1));
            }),

        moveList(id, offset) {
            return write(async ({ lists }) => {
                const all = await listsOf(lists);
                const from = all.findIndex((list) => list.id === id);
                if (from < 0 || !all[from + offset]) return;
                all.splice(from + offset, 0, ...all.splice(from, 1));
                all.forEach((list, position) => lists.put({ ...list, position }));
            });
        },

        deleteList(id) {
            return write(({ lists }) => {
                lists.delete([account, id]);
            });
        },

        // --- History ---

        async loadHistory(id): Promise<SongHistory> {
            const current = await migrate(id);
            const db = await open();
            const tx = db.transaction(["history", "historyFiles", "files"]);
            const [entries, kept, files] = await Promise.all([
                entriesOf(tx.objectStore("history"), account, id),
                request(tx.objectStore("historyFiles").getAllKeys(songRange(account, id))),
                request<Files | undefined>(tx.objectStore("files").get([account, id])),
            ]);
            return { entries: ordered(entries), current, kept: new Set([...kept.map((key) => (key as string[])[2]), ...files?.keys() ?? []]) };
        },

        async storedFile(id, key) {
            const db = await open();
            const tx = db.transaction(["historyFiles", "files"]);
            const [kept, files] = await Promise.all([
                request<Blob | undefined>(tx.objectStore("historyFiles").get([account, id, key])),
                request<Files | undefined>(tx.objectStore("files").get([account, id])),
            ]);
            return kept ?? files?.get(key) ?? null;
        },

        async changeFile(id, change) {
            const spec = await specOf();
            const key = [account, id];
            const entry = await write(async ({ songs, files: blobs, history, historyFiles }) => {
                const song = await getSong(songs, key);
                if (!song?.data) throw new Error("Song unavailable");
                const entries = await entriesOf(history, account, id);
                const current = entries.find((entry) => entry.id === song.entry);
                if (!current || current.id !== change.from || !namesFile(current, spec.history.fileOf(song.data))) {
                    throw new Error("The score changed in another window. Reload and try again.");
                }
                // No empty entries
                if (current.file.sha256 === change.sha256 && current.file.size === change.file.size) return null;
                const files: Files = await request(blobs.get(key));
                const kept = await keptFiles(historyFiles, account, id);
                const before = new Map(files);
                const content = { filename: change.filename, size: change.file.size, sha256: change.sha256 };
                const fileKey = keyFor(entries, content, (k) => files.has(k) || kept.has(k)) ?? newId();
                const file = { key: fileKey, filename: change.filename, size: change.file.size };
                files.set(fileKey, change.file);
                const previousContext = copyOf(spec.history.contextOf(song.data));
                change.edit(song.data, files, file, kept);
                const data = spec.parse(song.data);
                if (spec.history.fileOf(data).key !== fileKey) throw new Error("The change did not take the new score");
                const used = new Set(spec.filesOf(data).map((f) => f.key));
                for (const k of [...files.keys()]) if (!used.has(k)) files.delete(k);
                for (const k of used) if (!files.has(k)) throw new Error("A file of the song is missing");
                const entry = newEntry({
                    owner: account,
                    song: id,
                    parent: current.id,
                    origin: change.origin,
                    restoredFrom: change.restoredFrom,
                    file: { ...file, sha256: change.sha256 },
                    previousContext,
                    cites: spec.history.filesOfContext(previousContext),
                });
                history.add(entry);
                settleFiles(historyFiles, account, id, before, files, [...entries, entry]);
                blobs.put(files, key);
                songs.put({ ...song, data, revision: newId(), entry: entry.id });
                return entry;
            });
            if (entry) emit("edit");
            return entry;
        },

        async noteEntry(id, entryId, note) {
            const text = note.trim().slice(0, MAX_NOTE);
            await editEntries(id, (entries) => {
                const entry = entries.find((entry) => entry.id === entryId);
                if (!entry) throw new Error("This state is not in the history");
                return [{ ...entry, note: text || undefined }];
            });
            emit("edit");
        },

        async purgeEntries(id, ids, localOnly = false) {
            await write(async ({ songs, files, history, historyFiles }) => {
                const entries = await entriesOf(history, account, id);
                const current = (await getSong(songs, [account, id]))?.entry;
                const chosen = ids.map((entryId) => entries.find((entry) => entry.id === entryId));
                if (chosen.some((entry) => !entry || !canPurge(entry, current))) throw new Error("The first state and the current one are always kept");
                const inSong = new Set((await request<Files | undefined>(files.get([account, id])))?.keys() ?? []);
                if (localOnly) {
                    // Only what the server keeps, and only if every entry that needs the file has it there
                    const needs = (key: string) => entries.filter((entry) => !entry.purgedAt && (entry.file.key === key || entry.cites.includes(key)));
                    for (const entry of chosen as HistoryEntry[]) {
                        const key = entry.file.key;
                        if (!inSong.has(key) && needs(key).every((other) => other.synced && !other.dirty)) historyFiles.delete([account, id, key]);
                    }
                    return;
                }
                const purgedAt = now();
                const changed = new Map(entries.map((entry) => [entry.id, entry]));
                for (const entry of chosen as HistoryEntry[]) {
                    const purged: HistoryEntry = { ...entry, purgedAt, dirty: entry.synced || undefined };
                    changed.set(entry.id, purged);
                    history.put(purged);
                }
                await dropUncited(historyFiles, account, id, [...changed.values()]);
            });
            emit("edit");
        },

        async historyBytes() {
            const db = await open();
            const tx = db.transaction("historyFiles");
            const range = ownerRange(account);
            const store = tx.objectStore("historyFiles");
            const [keys, blobs] = await Promise.all([request(store.getAllKeys(range)), request<Blob[]>(store.getAll(range))]);
            const bytes = new Map<string, number>();
            keys.forEach((key, i) => {
                const song = (key as string[])[1];
                bytes.set(song, (bytes.get(song) ?? 0) + blobs[i].size);
            });
            return bytes;
        },

        // --- For the sync ---

        async listEntries(id) {
            const db = await open();
            return uploadOrder(await entriesOf(db.transaction("history").objectStore("history"), account, id));
        },

        async acknowledgeEntries(id, ids) {
            await write(async ({ history }) => {
                for (const entryId of ids) {
                    const entry = await getEntry(history, id, entryId);
                    if (entry) history.put({ ...entry, synced: true, dirty: undefined });
                }
            });
        },

        async receiveEntries(id, remote) {
            if (!remote.length) return;
            await write(async ({ history, historyFiles }) => {
                const entries = new Map((await entriesOf(history, account, id)).map((entry) => [entry.id, entry]));
                for (const entry of remote) {
                    const local = entries.get(entry.id);
                    // What this browser changed and did not send yet stays
                    if (local?.dirty || (local && !local.synced)) continue;
                    const received: HistoryEntry = { ...entry, owner: account, song: id, synced: true, dirty: undefined };
                    entries.set(entry.id, received);
                    history.put(received);
                }
                await dropUncited(historyFiles, account, id, [...entries.values()]);
            });
        },

        async keepHistoryFile(id, entryId, file) {
            await write(async ({ history, historyFiles, files }) => {
                const entry = await getEntry(history, id, entryId);
                if (!entry || entry.purgedAt) return;
                if (file.size !== entry.file.size) throw new Error("Incomplete download of an earlier state");
                const inSong = (await request<Files | undefined>(files.get([account, id])))?.has(entry.file.key);
                if (!inSong) historyFiles.put(file, [account, id, entry.file.key]);
            });
        },

        async forgetSong(id) {
            await write((stores) => purge([id], stores, false));
            emit("refresh");
        },

        async adoptGuestSongs(ids) {
            const owner = account;
            if (owner === GUEST) throw new Error("Sign in to sync");
            await write(async ({ songs, files, lists, history, historyFiles }) => {
                for (const id of ids) {
                    const key = [GUEST, id];
                    const song = await getSong(songs, key);
                    if (!song) continue;
                    songs.add({ ...song, owner });
                    files.add(await request(files.get(key)), [owner, id]);
                    songs.delete(key);
                    files.delete(key);
                    await moveHistory(history, historyFiles, [GUEST, id], [owner, id]);
                }
                // The songs take their lists with them. What stays behind keeps its own.
                for (const list of await listsOf(lists, GUEST)) {
                    const moved = list.songs.filter((id) => ids.includes(id));
                    if (!moved.length) continue;
                    const existing: SongList | undefined = await request(lists.get([owner, list.id]));
                    lists.put({ ...list, ...existing, owner, songs: [...new Set([...existing?.songs ?? [], ...moved])] });
                    if (moved.length === list.songs.length) lists.delete([GUEST, list.id]);
                    else lists.put({ ...list, songs: list.songs.filter((id) => !ids.includes(id)) });
                }
            });
            emit("edit");
        },

        async applyRemote(remote, expected, payload, conflict) {
            const spec = await specOf();
            const key = [remote.owner, remote.id];
            await write(async ({ songs, files, history, historyFiles }) => {
                const current = await getSong(songs, key);
                // Changed meanwhile: the next pass sorts it out
                if (current?.revision !== expected?.revision) return;
                const entries = await entriesOf(history, remote.owner, remote.id);
                const before: Files = current?.data ? await request(files.get(key)) : new Map();
                if (conflict && current?.data) {
                    const copy: StoredSong<D> = { ...current, id: newId(), revision: newId(), base: null, data: spec.asConflictCopy(current.data), entry: undefined };
                    // The local state stays in the history as a branch, with what depended on it
                    const mine = entries.find((entry) => entry.id === current.entry);
                    if (mine && namesFile(mine, spec.history.fileOf(current.data)) && mine.id !== remote.entry) {
                        const context = copyOf(spec.history.contextOf(current.data));
                        const branch: HistoryEntry = { ...mine, context, cites: [...new Set([...mine.cites, ...spec.history.filesOfContext(context)])], dirty: mine.synced || undefined };
                        entries.splice(entries.indexOf(mine), 1, branch);
                        history.put(branch);
                        // The copy starts its own history from that same state
                        const first = newEntry({ owner: copy.owner, song: copy.id, parent: null, origin: "created", file: mine.file });
                        history.add(first);
                        copy.entry = first.id;
                    }
                    files.add(before, [copy.owner, copy.id]);
                    songs.add(copy);
                }
                // A version of the app before the history sends no entry: the last one known stays, and the next change finds out
                songs.put({ ...remote, entry: remote.entry ?? current?.entry, lastAccessAt: current?.lastAccessAt });
                const after = remote.data ? payload ?? before : new Map();
                settleFiles(historyFiles, remote.owner, remote.id, before, after, entries);
                if (!remote.data) files.delete(key);
                else if (payload) files.put(payload, key);
            });
        },

        async acknowledge(sent) {
            await write(async ({ songs }) => {
                const current = await getSong(songs, [sent.owner, sent.id]);
                if (current && current.base === sent.base) songs.put({ ...current, base: sent.revision });
            });
        },
    };
    return repository;
}
