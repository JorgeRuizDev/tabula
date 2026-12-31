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
    /** Songs of the guest of this browser that could go to the account */
    guests: [] as StoredSong<unknown>[],
});
