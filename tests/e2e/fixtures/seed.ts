// Puts the songs of fixtures/make.ts into the library of the page, as the app would have saved them,
// and lets a spec read or change a song there, as it used to do through the server.
import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { manifest } from "../../../src/features/library/gpc.ts";
import { LIBRARY_DB } from "../../../src/data/indexeddb.ts";

/** Songs saved without an account belong to the guest of the browser */
const OWNER = "guest";

interface StoredFile {
    key: string;
    type: string;
    base64: string;
}

interface Stored {
    id: string;
    data: unknown;
    files: StoredFile[];
}

let stored: Stored[] | undefined;

/** Read once per worker: the files do not change while the tests run. */
function fixtures(): Stored[] {
    if (stored) return stored;
    const dir = new URL("../.fixtures/", import.meta.url);
    let songs: { id: string; data: unknown; files: { key: string; path: string; type: string }[] }[];
    try {
        songs = JSON.parse(readFileSync(new URL("songs.json", dir), "utf8"));
    } catch {
        throw new Error("Missing e2e fixtures: run deno run -A tests/e2e/fixtures/make.ts");
    }
    stored = songs.map(({ id, data, files }) => ({
        id,
        // The same defaults and checks as the app
        data: manifest.parse(data),
        files: files.map(({ key, path, type }) => ({ key, type, base64: readFileSync(new URL(path, dir)).toString("base64") })),
    }));
    return stored;
}

/** Runs in the page: opens the library once the app has created it. Opening it first would make an empty one that the app would not set up. */
const openLibrary = `async (name) => {
    for (let tries = 0; !(await indexedDB.databases()).some((db) => db.name === name); tries++) {
        if (tries > 100) throw new Error("The app did not open its library");
        await new Promise((resolve) => setTimeout(resolve, 50));
    }
    return await new Promise((resolve, reject) => {
        const request = indexedDB.open(name);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}`;

async function onApp(page: Page) {
    // The library page opens the database, so the app creates it with its own stores and version
    if (!page.url().startsWith("http")) await page.goto("/");
}

/**
 * Adds the fixture songs that are not in the library of this page yet.
 * Songs already there are left as they are: a test may have changed them.
 */
export async function seedLibrary(page: Page, ids?: string[]) {
    await onApp(page);
    await putSongs(page, fixtures().filter(({ id }) => !ids || ids.includes(id)), false);
}

async function putSongs(page: Page, songs: Stored[], replace: boolean) {
    await page.evaluate(async ({ songs, name, owner, replace, open }) => {
        const db: IDBDatabase = await (0, eval)(open)(name);
        const tx = db.transaction(["songs", "files"], "readwrite");
        const done = new Promise<void>((resolve, reject) => {
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
        });
        const present = await new Promise<IDBValidKey[]>((resolve, reject) => {
            const request = tx.objectStore("songs").getAllKeys();
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
        const has = new Set(present.map((key) => (key as string[])[1]));
        for (const { id, data, files } of songs.filter(({ id }) => replace || !has.has(id))) {
            const blobs = new Map<string, Blob>();
            for (const { key, type, base64 } of files) {
                blobs.set(key, new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type }));
            }
            tx.objectStore("songs").put({ owner, id, revision: crypto.randomUUID(), base: null, data, createdAt: new Date().toISOString() });
            tx.objectStore("files").put(blobs, [owner, id]);
        }
        await done;
        db.close();
    }, { songs, name: LIBRARY_DB, owner: OWNER, replace, open: openLibrary });
}

/**
 * Adds a song with this score, under the address of a fixture song if `id` is one of them.
 * It replaces what was there, as replacing the file of a song did on the server.
 */
export async function storeSong(page: Page, { id, title, score, filename = "score.gp" }: { id: string; title: string; score: Uint8Array; filename?: string }) {
    await onApp(page);
    // A new file keeps what was practised on the song, as replacing it in the app does
    const practice = await readStoredSong(page, id).then((song) => song.practice ?? {}, () => ({}));
    const key = "00000000-0000-4000-a000-000000000001";
    const data = manifest.parse({
        version: 1,
        title,
        artist: "",
        folder: ["Unknown Artist"],
        score: { key, filename, size: score.length },
        media: [],
        youtube: [],
        cues: [],
        practice,
    });
    await putSongs(page, [{ id, data, files: [{ key, type: "application/octet-stream", base64: Buffer.from(score).toString("base64") }] }], true);
}

/** The manifest of a song as the app saved it */
export async function readStoredSong(page: Page, id: string): Promise<Record<string, any>> {
    await onApp(page);
    return await page.evaluate(async ({ id, name, owner, open }) => {
        const db: IDBDatabase = await (0, eval)(open)(name);
        const song = await new Promise<{ data: unknown } | undefined>((resolve, reject) => {
            const request = db.transaction("songs").objectStore("songs").get([owner, id]);
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
        db.close();
        if (!song) throw new Error(`No song ${id} in the library`);
        return song.data as Record<string, unknown>;
    }, { id, name: LIBRARY_DB, owner: OWNER, open: openLibrary });
}

/** The bytes of the score of a song */
export async function readStoredScore(page: Page, id: string): Promise<Buffer> {
    await onApp(page);
    const base64 = await page.evaluate(async ({ id, name, owner, open }) => {
        const db: IDBDatabase = await (0, eval)(open)(name);
        const tx = db.transaction(["songs", "files"]);
        const get = <T>(request: IDBRequest<T>) =>
            new Promise<T>((resolve, reject) => {
                request.onsuccess = () => resolve(request.result);
                request.onerror = () => reject(request.error);
            });
        const [song, files] = await Promise.all([get(tx.objectStore("songs").get([owner, id])), get(tx.objectStore("files").get([owner, id]))]);
        db.close();
        const bytes = new Uint8Array(await (files as Map<string, Blob>).get(song.data.score.key)!.arrayBuffer());
        let text = "";
        for (const byte of bytes) text += String.fromCharCode(byte);
        return btoa(text);
    }, { id, name: LIBRARY_DB, owner: OWNER, open: openLibrary });
    return Buffer.from(base64, "base64");
}

/**
 * Changes the manifest of a stored song in the page. `edit` runs in the browser: it may only use `data` and `arg`.
 * Optionally replaces the bytes of its score too.
 */
export async function editStoredSong<T>(page: Page, id: string, edit: (data: any, arg: T) => void, arg?: T, score?: Uint8Array) {
    await onApp(page);
    await page.evaluate(async ({ id, name, owner, open, edit, arg, score }) => {
        const db: IDBDatabase = await (0, eval)(open)(name);
        const tx = db.transaction(["songs", "files"], "readwrite");
        const done = new Promise<void>((resolve, reject) => {
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
        });
        const get = <R>(request: IDBRequest<R>) =>
            new Promise<R>((resolve, reject) => {
                request.onsuccess = () => resolve(request.result);
                request.onerror = () => reject(request.error);
            });
        const song = await get(tx.objectStore("songs").get([owner, id]));
        (0, eval)(`(${edit})`)(song.data, arg);
        song.revision = crypto.randomUUID();
        tx.objectStore("songs").put(song);
        if (score) {
            const files: Map<string, Blob> = await get(tx.objectStore("files").get([owner, id]));
            const bytes = Uint8Array.from(atob(score), (c) => c.charCodeAt(0));
            files.set(song.data.score.key, new Blob([bytes], { type: "application/octet-stream" }));
            song.data.score.size = bytes.length;
            tx.objectStore("songs").put(song);
            tx.objectStore("files").put(files, [owner, id]);
        }
        await done;
        db.close();
    }, { id, name: LIBRARY_DB, owner: OWNER, open: openLibrary, edit: edit.toString(), arg, score: score && Buffer.from(score).toString("base64") });
}

/** Sets the sync of a recording or a video of a stored song, adding the video if it is not there */
export function setStoredSync(page: Page, id: string, source: { filename: string } | { videoID: string }, sync: object) {
    return editStoredSong(page, id, (data, { source, sync }) => {
        if ("videoID" in source) {
            const video = data.youtube.find((item: { videoID: string }) => item.videoID === source.videoID);
            if (video) Object.assign(video, { route: undefined }, sync);
            else data.youtube.push({ videoID: source.videoID, syncMethod: "simple", simpleSync: 0, advancedSync: "", ...sync });
        } else {
            const media = data.media.find((item: { filename: string }) => item.filename === source.filename);
            if (!media) throw new Error(`No recording ${source.filename}`);
            Object.assign(media, { route: undefined }, sync);
        }
    }, { source, sync });
}

/** Replaces the bytes of a recording of a song, such as with a damaged file */
export async function setStoredMedia(page: Page, id: string, filename: string, bytes: Uint8Array) {
    const { media } = await readStoredSong(page, id);
    const key = media.find((entry: { filename: string }) => entry.filename === filename)?.key;
    if (!key) throw new Error(`No recording ${filename} in ${id}`);
    await page.evaluate(async ({ id, key, bytes, name, owner, open }) => {
        const db: IDBDatabase = await (0, eval)(open)(name);
        const tx = db.transaction("files", "readwrite");
        const store = tx.objectStore("files");
        const request = store.get([owner, id]);
        request.onsuccess = () => {
            const files = request.result as Map<string, Blob>;
            files.set(key, new Blob([new Uint8Array(bytes)], { type: files.get(key)?.type ?? "audio/ogg" }));
            store.put(files, [owner, id]);
        };
        await new Promise<void>((resolve, reject) => {
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
        });
        db.close();
    }, { id, key, bytes: [...bytes], name: LIBRARY_DB, owner: OWNER, open: openLibrary });
}
