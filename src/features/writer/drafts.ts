/// <reference lib="dom" />
/**
 * Drafts of the score editor in this browser (R36). A draft belongs to the score file it
 * started from, its base. Another base never overwrites it: each one keeps its own draft.
 */
import { openDatabase, request, transaction } from "@/data/idb.ts";

export interface Draft {
    /** `${song}:${base}` */
    key: string;
    song: string;
    /** Key of the score file the draft was started from */
    base: string;
    /** Name of that file, to tell it apart */
    baseFilename: string;
    /** The score as alphaTab JSON, compressed */
    score: Blob;
    /** Where the cursor was */
    place: unknown;
    savedAt: string;
}

const DB = "tabula-score-drafts";
const STORE = "drafts";

/** Lets the tests make saving fail on purpose (CA-R36) */
export const failures = { next: 0 };

const open = () =>
    openDatabase(DB, {
        version: 1,
        upgrade: (db) => db.createObjectStore(STORE, { keyPath: "key" }).createIndex("song", "song"),
    });

/** One request in its own transaction. The database closes after it, so another window may upgrade it. */
async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await open();
    try {
        return await transaction(db, [STORE], mode, (stores) => request(action(stores[STORE])));
    } finally {
        db.close();
    }
}

export const draftKey = (song: string, base: string) => `${song}:${base}`;

export async function packJson(json: string): Promise<Blob> {
    return await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream("gzip"))).blob();
}

export async function unpackJson(blob: Blob): Promise<string> {
    return await new Response(blob.stream().pipeThrough(new DecompressionStream("gzip"))).text();
}

/** Resolves only once the browser has written it */
export async function saveDraft(draft: Omit<Draft, "key" | "savedAt">): Promise<Draft> {
    if (failures.next > 0) {
        failures.next--;
        throw new Error("The browser did not save the draft");
    }
    const saved: Draft = { ...draft, key: draftKey(draft.song, draft.base), savedAt: new Date().toISOString() };
    await run("readwrite", (store) => store.put(saved));
    return saved;
}

export async function listDrafts(song: string): Promise<Draft[]> {
    const drafts = await run<Draft[]>("readonly", (store) => store.index("song").getAll(song));
    return drafts.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

export async function deleteDraft(key: string): Promise<void> {
    await run("readwrite", (store) => store.delete(key));
}
