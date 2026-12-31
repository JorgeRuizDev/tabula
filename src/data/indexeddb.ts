// The library in IndexedDB, the only copy that the app reads. Everything works with it alone; a sync,
// if there is one, brings it in line with a server afterwards.
import { openDatabase, request, transaction } from "./idb.ts";
import type { LibraryRepository, LoadedSong } from "./repository.ts";
import { type DocumentSpec, type Files, GUEST, type SongEvent, type SongList, type StoredSong, trashOf } from "./types.ts";

export const LIBRARY_DB = "tabula-library";
const VERSION = 2;
const STORES = ["songs", "files", "lists"] as const;
type Stores = Record<(typeof STORES)[number], IDBObjectStore>;

const newId = () => crypto.randomUUID();
const now = () => new Date().toISOString();

function listName(name: string): string {
    const clean = name.trim();
    if (!clean) throw new Error("Enter a name for the list");
    return clean.slice(0, 512);
}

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
            },
        });

    const write = async <T>(action: (stores: Stores) => T | Promise<T>) => transaction(await open(), STORES, "readwrite", action);
    const emit = (event: SongEvent) => events.dispatchEvent(new Event(event));
    const getSong = (songs: IDBObjectStore, key: IDBValidKey): Promise<StoredSong<D> | undefined> => request(songs.get(key));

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
            const song: StoredSong<D> = { owner: account, id: newId(), revision: newId(), base: null, data: spec.parse(data), createdAt: now() };
            await write(({ songs, files: blobs }) => {
                songs.add(song);
                blobs.add(files, [song.owner, song.id]);
            });
            emit("edit");
            return song.id;
        },

        async editSong(id, edit, changeFiles = false) {
            const spec = await specOf();
            const key = [account, id];
            await write(async ({ songs, files: blobs }) => {
                const song = await getSong(songs, key);
                if (!song?.data) throw new Error("Song unavailable");
                const files: Files = changeFiles ? await request(blobs.get(key)) : new Map();
                edit(song.data, files);
                songs.put({ ...song, data: spec.parse(song.data), revision: newId() });
                if (changeFiles) blobs.put(files, key);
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
            await write(async ({ songs, files }) => {
                const trashed = await getSong(songs, from);
                if (!trashed) throw new Error("Song unavailable in the trash");
                const { deletedAt: _, ...song } = trashed;
                const current = await getSong(songs, [account, id]);
                // Another device may have kept editing it: then the restored one is a new song
                const restoredId = current?.data ? newId() : id;
                songs.put({ ...song, owner: account, id: restoredId, revision: newId(), base: current && !current.data ? current.base : null });
                files.put(await request(files.get(from)), [account, restoredId]);
                songs.delete(from);
                files.delete(from);
            });
            emit("edit");
        },

        async purgeSongs(ids) {
            await write(async ({ songs, files, lists }) => {
                const gone = new Set<string>();
                for (const id of ids) {
                    songs.delete([trashOf(account), id]);
                    files.delete([trashOf(account), id]);
                    if (!(await getSong(songs, [account, id]))?.data) gone.add(id);
                }
                for (const list of await listsOf(lists)) {
                    if (list.songs.some((id) => gone.has(id))) lists.put({ ...list, songs: list.songs.filter((id) => !gone.has(id)) });
                }
            });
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

        async adoptGuestSongs(ids) {
            const owner = account;
            if (owner === GUEST) throw new Error("Sign in to sync");
            await write(async ({ songs, files, lists }) => {
                for (const id of ids) {
                    const key = [GUEST, id];
                    const song = await getSong(songs, key);
                    if (!song) continue;
                    songs.add({ ...song, owner });
                    files.add(await request(files.get(key)), [owner, id]);
                    songs.delete(key);
                    files.delete(key);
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
            await write(async ({ songs, files }) => {
                const current = await getSong(songs, key);
                // Changed meanwhile: the next pass sorts it out
                if (current?.revision !== expected?.revision) return;
                if (conflict && current?.data) {
                    const copy: StoredSong<D> = { ...current, id: newId(), revision: newId(), base: null, data: spec.asConflictCopy(current.data) };
                    files.add(await request(files.get(key)), [copy.owner, copy.id]);
                    songs.add(copy);
                }
                songs.put({ ...remote, lastAccessAt: current?.lastAccessAt });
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
