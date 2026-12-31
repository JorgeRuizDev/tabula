// What the pages show of the sync. It is here, apart from the providers, so that showing it loads none.
import { reactive } from "vue";
import type { StoredSong } from "../types.ts";

export const syncState = reactive({
    /** There is a server to sync with */
    enabled: false,
    connected: false,
    email: "",
    syncing: false,
    error: "",
    /**
     * The project of the cloud has no history yet (supabase/migrations/0002_song_history.sql): this
     * browser keeps it, and the sync removes no score from the cloud until it is there.
     */
    historyMissing: false,
    /** Songs of the guest of this browser that could go to the account */
    guests: [] as StoredSong<unknown>[],
});
