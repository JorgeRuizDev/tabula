// Sync with a Supabase project: the table `songs` holds each manifest with its revision, and the bucket
// `song-files` the files, under <owner>/<song>/<key>. See supabase/migrations.
//
// The sync is by state, not by a log of changes. A song whose `revision` differs from its `base` has
// changes to send (the outbox). On each pass:
// - same revision on both sides: nothing to do;
// - the server still has our base: our changes go up, and the update only applies if the server's
//   revision is still that one, so two devices can not overwrite each other;
// - anything else: the server's version comes down, and if we also had changes, ours stay as a copy.
// Any other client that edits the table (another device, a server, an MCP) must follow the same rule:
// a new revision with every change, and an update conditioned on the revision it read.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { LibraryRepository } from "../repository.ts";
import { type DocumentSpec, type Files, GUEST, type StoredSong } from "../types.ts";
import { rememberAccount } from "./account.ts";
import type { SyncProvider } from "./provider.ts";
import { syncState } from "./state.ts";

export interface SupabaseConfig {
    url: string;
    publishableKey: string;
}

const BUCKET = "song-files";
const PAGE = 100;
/** After the last change, before sending it: changes in a row go together */
const QUIET_MS = 1200;
/** A sign-in callback or a token refresh that hangs must not keep the library waiting */
const SESSION_TIMEOUT_MS = 1500;

interface Row {
    id: string;
    revision: string;
    created_at: string;
    manifest: unknown;
}

const messageOf = (error: unknown) => (error && typeof error === "object" && "message" in error ? String(error.message) : String(error));

/** Loaded only when this copy of the app has a project to sync with: see features/library/sync.ts */
export function createSupabaseSync<D>(library: LibraryRepository<D>, spec: DocumentSpec<D>, config: SupabaseConfig): SyncProvider {
    const client: SupabaseClient = createClient(config.url, config.publishableKey, { auth: { flowType: "pkce" } });
    const storage = () => client.storage.from(BUCKET);
    let account = "";
    let timer: ReturnType<typeof setTimeout> | undefined;
    let again = false;

    const filesOf = (song?: StoredSong<D>) => (song?.data ? spec.filesOf(song.data) : []);
    const pathOf = (song: StoredSong<D>, key: string) => [song.owner, song.id, key].join("/");

    function schedule() {
        clearTimeout(timer);
        timer = setTimeout(() => void syncNow(), QUIET_MS);
    }

    /** The files of the server's version, taking the ones this browser already has */
    async function download(remote: StoredSong<D>, local?: StoredSong<D>): Promise<Files | undefined> {
        if (!remote.data) return undefined;
        const cached = local?.data ? (await library.loadSong(remote.id)).files : new Map<string, Blob>();
        const files: Files = new Map();
        for (const entry of spec.filesOf(remote.data)) {
            let blob = cached.get(entry.key);
            if (!blob) {
                const { data, error } = await storage().download(pathOf(remote, entry.key));
                if (error) throw error;
                blob = data.slice(0, data.size, spec.mediaType(entry.filename));
            }
            if (blob.size !== entry.size) throw new Error("Incomplete song download");
            files.set(entry.key, blob);
        }
        await spec.checkFiles?.(remote.data, files);
        return files;
    }

    async function upload(song: StoredSong<D>, remote?: StoredSong<D>) {
        const before = new Set(filesOf(remote).map(({ key }) => key));
        const after = new Set(filesOf(song).map(({ key }) => key));
        const added = filesOf(song).filter(({ key }) => !before.has(key));
        if (added.length) {
            const snapshot = await library.loadSong(song.id);
            // Edited again meanwhile: the next pass sends that one
            if (snapshot.song.revision !== song.revision) return;
            for (const { key } of added) {
                const { error } = await storage().upload(pathOf(song, key), snapshot.files.get(key)!, { contentType: "application/octet-stream" });
                // The files never change: an earlier attempt may have sent this one already
                if (error && !("statusCode" in error && String(error.statusCode) === "409")) throw error;
            }
        }
        const row = { owner: account, id: song.id, revision: song.revision, created_at: song.createdAt, manifest: song.data };
        const table = client.from("songs");
        const result = remote ? await table.update(row).eq("owner", account).eq("id", song.id).eq("revision", remote.revision).select("id") : await table.insert(row).select("id");
        // Someone else wrote first: try again from what they wrote
        if (result.error?.code === "23505" || (!result.error && !result.data.length)) return schedule();
        if (result.error) throw result.error;
        await library.acknowledge(song);
        const obsolete = filesOf(remote).filter(({ key }) => !after.has(key)).map(({ key }) => pathOf(song, key));
        if (obsolete.length) {
            const { error } = await storage().remove(obsolete);
            if (error) throw error;
        }
    }

    async function reconcile(row: Row, local: StoredSong<D> | undefined) {
        const remote: StoredSong<D> = {
            owner: account,
            id: row.id,
            revision: row.revision,
            base: row.revision,
            createdAt: row.created_at,
            data: row.manifest === null ? null : spec.parse(row.manifest),
        };
        if (local?.revision === remote.revision) {
            if (local.base !== local.revision) await library.acknowledge(local);
        } else if (local && local.base === remote.revision) {
            await upload(local, remote);
        } else {
            const conflict = !!local && local.base !== local.revision;
            await library.applyRemote(remote, local, await download(remote, local), conflict);
            // The copy of our changes is new: it goes up on the next pass
            if (conflict) schedule();
        }
    }

    async function syncNow() {
        if (!account) return;
        if (syncState.syncing) {
            again = true;
            return;
        }
        syncState.syncing = true;
        syncState.error = "";
        try {
            const local = new Map((await library.listSongs()).map((song) => [song.id, song]));
            for (let after = "";;) {
                let query = client.from("songs").select("id, revision, created_at, manifest").eq("owner", account).order("id").limit(PAGE);
                if (after) query = query.gt("id", after);
                const { data, error } = await query;
                if (error) throw error;
                for (const row of data as Row[]) {
                    after = row.id;
                    await reconcile(row, local.get(row.id));
                    local.delete(row.id);
                }
                if (data.length < PAGE) break;
            }
            // What the server has never seen
            for (const song of local.values()) await upload(song);
        } catch (error) {
            syncState.error = messageOf(error);
        } finally {
            syncState.syncing = false;
            library.events.dispatchEvent(new Event("refresh"));
            if (again) {
                again = false;
                schedule();
            }
        }
    }

    function restartAs(owner: string) {
        rememberAccount(owner);
        location.assign("/");
    }

    async function refreshGuests() {
        syncState.guests = await library.listSongs(GUEST);
    }

    return {
        name: "supabase",

        async start() {
            syncState.enabled = true;
            let timeout: ReturnType<typeof setTimeout> | undefined;
            const result = await Promise.race([
                client.auth.getSession(),
                new Promise<null>((resolve) => (timeout = setTimeout(() => resolve(null), SESSION_TIMEOUT_MS))),
            ]).finally(() => clearTimeout(timeout));
            // Without an answer, the library of last time stays open: it works without the server
            if (!result) {
                syncState.error = "Sign-in timed out. Reload to retry.";
                return;
            }
            if (result.error) {
                syncState.error = result.error.message;
                return;
            }
            const session = result.data.session;
            const owner = session?.user.id ?? GUEST;
            // The page opened the library of another account: start again with the right one
            if (owner !== library.account) return restartAs(owner);
            client.auth.onAuthStateChange((_event, changed) => {
                const next = changed?.user.id ?? GUEST;
                if (next !== library.account) restartAs(next);
            });
            if (!session) return;
            account = owner;
            syncState.connected = true;
            syncState.email = session.user.email ?? "";
            await refreshGuests();
            library.events.addEventListener("edit", schedule);
            addEventListener("online", schedule);
            addEventListener("focus", schedule);
            void syncNow();
        },

        syncNow,

        async signIn(provider) {
            const { error } = await client.auth.signInWithOAuth({ provider, options: { redirectTo: location.origin + "/", scopes: provider === "azure" ? "email" : undefined } });
            if (error) syncState.error = error.message;
        },

        async signOut() {
            const { error } = await client.auth.signOut({ scope: "local" });
            if (error) syncState.error = error.message;
        },

        async adoptGuests(ids) {
            await library.adoptGuestSongs(ids);
            await refreshGuests();
            library.events.dispatchEvent(new Event("refresh"));
            schedule();
        },
    };
}
