// Which sync this copy of the app has. Without a Supabase project, none: the library stays in the
// browser and nothing of the sync is loaded. With one, it starts after the first page, never before.
import { rememberAccount, rememberedAccount } from "@/data/sync/account.ts";
import { noSync, type SignInMethod, type SyncProvider } from "@/data/sync/provider.ts";
import { syncState } from "@/data/sync/state.ts";
import { GUEST, type HistoryEntry } from "@/data/types.ts";
import { computed } from "vue";
import { library, loadSongSpec, type Song } from "./library.ts";

export { syncState };

/** The songs of the guest that could go to the account, as songs of this app */
export const guestSongs = computed(() => syncState.guests as Song[]);

let provider: SyncProvider = noSync;

/** From the page (a deployment may set it in index.html) or from the build */
function supabaseConfig() {
    const url = window.supabase?.url ?? import.meta.env.VITE_SUPABASE_URL;
    const publishableKey = window.supabase?.publishableKey ?? import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
    return url && publishableKey ? { url, publishableKey } : null;
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Opens the library of the last session at once. The sync, if there is one, loads and starts on its
 * own; it may open the page again if the session turns out to be another account.
 */
export function startSync(): void {
    const config = supabaseConfig();
    library.useAccount(config ? rememberedAccount() : GUEST);
    if (!config) {
        rememberAccount(GUEST);
        return;
    }
    syncState.enabled = true;
    Promise.all([import("@/data/sync/supabase.ts"), loadSongSpec()])
        .then(([{ createSupabaseSync }, songSpec]) => {
            provider = createSupabaseSync(library, songSpec, config);
            return provider.start();
        })
        .catch((error) => (syncState.error = messageOf(error)));
}

export const signIn = (method: SignInMethod) => provider.signIn(method).catch((error) => (syncState.error = messageOf(error)));
export const signOut = () => provider.signOut();
export const syncNow = () => provider.syncNow();
export const adoptGuests = (ids: string[]) => provider.adoptGuests(ids);
export const pullHistory = (song: string) => provider.pullHistory(song);
export const downloadState = (song: string, entry: HistoryEntry) => provider.downloadState(song, entry);
