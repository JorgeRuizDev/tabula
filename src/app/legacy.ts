// What this browser kept under the names the app had before it was Tabula: the library, the drafts of the
// writer, three caches and a few preferences. It moves once to the new names; the old copy goes only after
// the new one holds everything.
import { existingCache } from "@/data/cache.ts";
import { request, transaction } from "@/data/idb.ts";

/** Old name → new name of each database, which keeps its stores and their keys */
export const LEGACY_DATABASES: Record<string, string> = { "mytabs-library": "tabula-library", "mytabs-score-drafts": "tabula-score-drafts" };
export const LEGACY_CACHES: Record<string, string> = { "mytabs-heard": "tabula-heard", "mytabs-voice-models": "tabula-voice-models", "mytabs-voice-speech": "tabula-voice-speech" };
/** Kept by a service worker that no longer exists */
const STALE_CACHES = ["mytabs-shell", "tabula-shell"];
export const LEGACY_SETTINGS: Record<string, string> = {
    "mytabs:hybrid": "tabula:hybrid",
    "mytabs-writer-mode": "tabula:writer-mode",
    "mytabs-writer-rows": "tabula:writer-rows",
    "mytabs-writer-labels": "tabula:writer-labels",
    "mytabs-writer-favorites": "tabula:writer-favorites",
};

/** Opens a database only if it is there: indexedDB.open would make an empty one */
async function openExisting(name: string): Promise<IDBDatabase | null> {
    if (indexedDB.databases) {
        const found = (await indexedDB.databases()).find((db) => db.name === name);
        if (!found) return null;
    }
    const opening = indexedDB.open(name);
    let isNew = false;
    opening.onupgradeneeded = () => {
        isNew = true;
        opening.transaction!.abort();
    };
    try {
        return await request(opening);
    } catch (error) {
        if (isNew) return null;
        throw error;
    }
}

/** Every record of every store, with its key */
async function readAll(db: IDBDatabase): Promise<Map<string, { keys: IDBValidKey[]; values: unknown[] }>> {
    const stores = [...db.objectStoreNames];
    const all = new Map<string, { keys: IDBValidKey[]; values: unknown[] }>();
    if (!stores.length) return all;
    const tx = db.transaction(stores, "readonly");
    for (const name of stores) {
        const store = tx.objectStore(name);
        all.set(name, { keys: await request(store.getAllKeys()), values: await request(store.getAll()) });
    }
    return all;
}

/**
 * Copies a database to its new name: the app made the new one with its stores, or makes it here with the
 * same stores and indexes. Records that the new one already has stay as they are.
 */
async function moveDatabase(from: string, to: string): Promise<void> {
    const old = await openExisting(from);
    if (!old) return;
    const records = await readAll(old);
    const shape = [...old.objectStoreNames].map((name) => {
        const store = old.transaction(name).objectStore(name);
        const indexes = [...store.indexNames].map((index) => store.index(index));
        return { name, keyPath: store.keyPath, autoIncrement: store.autoIncrement, indexes: indexes.map(({ name, keyPath, unique, multiEntry }) => ({ name, keyPath, unique, multiEntry })) };
    });
    old.close();
    // Its version, unless an earlier start left the new one ahead
    const existing = await openExisting(to);
    const version = Math.max(old.version, existing?.version ?? 0);
    existing?.close();

    const opening = indexedDB.open(to, version);
    opening.onupgradeneeded = () => {
        for (const store of shape) {
            if (opening.result.objectStoreNames.contains(store.name)) continue;
            const created = opening.result.createObjectStore(store.name, { keyPath: store.keyPath, autoIncrement: store.autoIncrement });
            for (const { name, keyPath, unique, multiEntry } of store.indexes) created.createIndex(name, keyPath, { unique, multiEntry });
        }
    };
    const db = await request(opening);
    try {
        const stores = [...records.keys()].filter((name) => db.objectStoreNames.contains(name));
        if (stores.length) {
            await transaction(db, stores, "readwrite", async (opened) => {
                for (const name of stores) {
                    const store = opened[name];
                    const { keys, values } = records.get(name)!;
                    const present = new Set((await request(store.getAllKeys())).map((key) => JSON.stringify(key)));
                    keys.forEach((key, i) => {
                        if (present.has(JSON.stringify(key))) return;
                        if (store.keyPath === null) store.add(values[i], key);
                        else store.add(values[i]);
                    });
                }
            });
        }
        // The old one goes only when the new one has every key
        for (const [name, { keys }] of records) {
            if (!db.objectStoreNames.contains(name)) throw new Error(`${to} has no ${name}`);
            const present = new Set((await request(db.transaction(name).objectStore(name).getAllKeys())).map((key) => JSON.stringify(key)));
            if (keys.some((key) => !present.has(JSON.stringify(key)))) throw new Error(`${to} is missing records of ${name}`);
        }
    } finally {
        db.close();
    }
    await request(indexedDB.deleteDatabase(from) as unknown as IDBRequest<unknown>);
}

async function moveCache(from: string, to: string): Promise<void> {
    const old = await existingCache(from);
    if (!old) return;
    const next = await caches.open(to);
    for (const request of await old.keys()) {
        if (await next.match(request)) continue;
        const response = await old.match(request);
        if (response) await next.put(request, response);
    }
    await caches.delete(from);
}

function moveSettings(storage: Storage): void {
    for (const [from, to] of Object.entries(LEGACY_SETTINGS)) {
        const value = storage.getItem(from);
        if (value === null) continue;
        if (storage.getItem(to) === null) storage.setItem(to, value);
        storage.removeItem(from);
    }
}

/** Set once everything moved, so that later starts do not look again */
export const MOVED_KEY = "tabula:legacy-moved";

/** Moves everything once. A part that fails stays under its old name and is tried again on the next start. */
export async function moveLegacyData(): Promise<void> {
    if (localStorage.getItem(MOVED_KEY)) return;
    moveSettings(localStorage);
    const parts: Promise<void>[] = Object.entries(LEGACY_DATABASES).map(([from, to]) => moveDatabase(from, to));
    if ("caches" in globalThis) {
        parts.push(...Object.entries(LEGACY_CACHES).map(([from, to]) => moveCache(from, to)));
        parts.push(...STALE_CACHES.map((name) => caches.delete(name).then(() => {})));
    }
    const failed = (await Promise.allSettled(parts)).filter((result) => result.status === "rejected");
    for (const { reason } of failed) console.warn("Some data of the previous version stays where it was", reason);
    if (!failed.length) localStorage.setItem(MOVED_KEY, "1");
}
