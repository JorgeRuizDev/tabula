// The history of the main files (R71) in Supabase: the table `song_history`, and its files in the same
// bucket as the songs. See supabase/migrations/0002_song_history.sql.
//
// Entries are only added: sending one again does nothing, so an interrupted pass is just repeated.
// Only their note, `purged_at` and the context of a branch change afterwards. The order of a pass is
// files, entries, song: a song never points to an entry or a file that the server lacks.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { LibraryRepository } from "../repository.ts";
import type { HistoryEntry, HistoryOrigin } from "../types.ts";
import { syncState } from "./state.ts";

export const BUCKET = "song-files";
const PAGE = 1000;

interface HistoryRow {
    owner: string;
    song: string;
    id: string;
    parent: string | null;
    origin: HistoryOrigin;
    restored_from: string | null;
    created_at: string;
    device: string;
    file: HistoryEntry["file"];
    previous_context: unknown;
    context: unknown;
    cites: string[];
    note: string | null;
    purged_at: string | null;
}

/** Errors of PostgREST and Postgres when the table or the column does not exist */
const MISSING = new Set(["PGRST205", "PGRST204", "42P01", "42703"]);

const rowOf = (owner: string, entry: HistoryEntry): HistoryRow => ({
    owner,
    song: entry.song,
    id: entry.id,
    parent: entry.parent,
    origin: entry.origin,
    restored_from: entry.restoredFrom ?? null,
    created_at: entry.createdAt,
    device: entry.device.slice(0, 64),
    file: entry.file,
    previous_context: entry.previousContext ?? null,
    context: entry.context ?? null,
    cites: entry.cites,
    note: entry.note ?? null,
    purged_at: entry.purgedAt ?? null,
});

const entryOf = (row: HistoryRow): HistoryEntry => ({
    owner: row.owner,
    song: row.song,
    id: row.id,
    parent: row.parent,
    origin: row.origin,
    restoredFrom: row.restored_from ?? undefined,
    createdAt: row.created_at,
    device: row.device,
    file: row.file,
    previousContext: row.previous_context ?? undefined,
    context: row.context ?? undefined,
    cites: row.cites ?? [],
    note: row.note ?? undefined,
    purgedAt: row.purged_at ?? undefined,
    synced: true,
});

const isMissing = (error: { code?: string } | null) => !!error?.code && MISSING.has(error.code);

export function createHistorySync<D>(client: SupabaseClient, library: LibraryRepository<D>, owner: () => string) {
    const storage = () => client.storage.from(BUCKET);
    const pathOf = (song: string, key: string) => [owner(), song, key].join("/");
    /** Known for the rest of the session once the table answered */
    let ready = false;

    /** Whether the project has the history. Without it, the sync goes on as before and removes no score. */
    async function check(): Promise<boolean> {
        if (ready) return true;
        const { error, status } = await client.from("song_history").select("id").limit(1);
        // A 404 without a code of PostgREST also means that nothing answers for the table
        if (isMissing(error) || (error && status === 404)) {
            syncState.historyMissing = true;
            return false;
        }
        if (error) throw error;
        syncState.historyMissing = false;
        return (ready = true);
    }

    /** Sends what the server lacks of the history of a song: files, then entries, then later changes */
    async function push(song: string, uploaded: Set<string>): Promise<void> {
        if (!ready) return;
        const entries = await library.listEntries(song);
        const pending = entries.filter((entry) => !entry.synced);
        for (const key of new Set(pending.flatMap((entry) => (entry.purgedAt ? [] : [entry.file.key, ...entry.cites])))) {
            if (uploaded.has(key)) continue;
            const blob = await library.storedFile(song, key);
            // Kept only by the server already, or removed by a cleanup
            if (!blob) continue;
            const { error } = await storage().upload(pathOf(song, key), blob, { contentType: "application/octet-stream" });
            if (error && !("statusCode" in error && String(error.statusCode) === "409")) throw error;
            uploaded.add(key);
        }
        if (pending.length) {
            const { error } = await client.from("song_history").upsert(pending.map((entry) => rowOf(owner(), entry)), { onConflict: "owner,song,id", ignoreDuplicates: true });
            if (error) throw error;
        }
        const changed = entries.filter((entry) => entry.synced && entry.dirty);
        for (const entry of changed) {
            const update: Partial<HistoryRow> = { note: entry.note ?? null };
            if (entry.purgedAt) update.purged_at = entry.purgedAt;
            if (entry.context !== undefined) Object.assign(update, { context: entry.context, cites: entry.cites });
            const { error } = await client.from("song_history").update(update).eq("owner", owner()).eq("song", song).eq("id", entry.id);
            if (error) throw error;
        }
        await library.acknowledgeEntries(song, [...pending, ...changed].map(({ id }) => id));
    }

    /** Brings the entries that other devices added */
    async function pull(song: string): Promise<void> {
        if (!ready) return;
        const rows: HistoryRow[] = [];
        for (let from = 0;; from += PAGE) {
            const { data, error } = await client.from("song_history").select("*").eq("owner", owner()).eq("song", song).order("id").range(from, from + PAGE - 1);
            if (error) throw error;
            rows.push(...(data as HistoryRow[]));
            if (data.length < PAGE) break;
        }
        await library.receiveEntries(song, rows.map(entryOf));
    }

    /** A state that only the server keeps, kept here from now on */
    async function download(song: string, entry: HistoryEntry): Promise<Blob> {
        if (!owner()) throw new Error("This state is only in the cloud. Sign in to get it.");
        if (entry.purgedAt) throw new Error("The file of this state was removed by a cleanup");
        const { data, error } = await storage().download(pathOf(song, entry.file.key));
        if (error) throw error;
        if (data.size !== entry.file.size) throw new Error("Incomplete download of an earlier state");
        await library.keepHistoryFile(song, entry.id, data);
        return data;
    }

    /** Removes everything of a song deleted for good here, if the server agrees that it was deleted */
    async function purge(song: string): Promise<void> {
        const row = await client.from("songs").select("manifest").eq("owner", owner()).eq("id", song).maybeSingle();
        if (row.error) throw row.error;
        // Restored on another device: there it is alive, with its history and its files
        if (row.data && row.data.manifest !== null) return library.forgetSong(song);
        if (ready) {
            const { data: deleted, error } = await client.rpc("purge_song", { p_song: song });
            if (error) throw error;
            // Restored on another device: there it is alive, with its history and its files
            if (deleted === false) return library.forgetSong(song);
        }
        const { data, error } = await storage().list([owner(), song].join("/"), { limit: PAGE });
        if (error) throw error;
        const paths = (data ?? []).map(({ name }) => pathOf(song, name));
        if (paths.length) {
            const removed = await storage().remove(paths);
            // A file that the history of the server still needs is refused: then the song was not deleted there
            if (removed.error) console.warn("Some files of a deleted song stay in the cloud", removed.error);
        }
        await library.forgetSong(song);
    }

    /** Songs of the trash whose history another device deleted for good: they go here too */
    async function forgetPurged(trash: string[]): Promise<void> {
        if (!ready || !trash.length) return;
        const known: string[] = [];
        for (const song of trash) {
            if ((await library.listEntries(song)).some((entry) => entry.synced)) known.push(song);
        }
        for (let i = 0; i < known.length; i += 100) {
            const ids = known.slice(i, i + 100);
            const { data, error } = await client.from("song_history").select("song").eq("owner", owner()).in("song", ids);
            if (error) throw error;
            const present = new Set((data as { song: string }[]).map(({ song }) => song));
            for (const song of ids) if (!present.has(song)) await library.forgetSong(song);
        }
    }

    return {
        check,
        push,
        pull,
        download,
        purge,
        forgetPurged,
        get ready() {
            return ready;
        },
    };
}
