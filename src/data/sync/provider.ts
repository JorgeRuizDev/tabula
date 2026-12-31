// A sync brings the library of this browser in line with a server. The library never waits for it:
// it works alone, and a sync, when there is one, sends the outbox and brings what changed elsewhere.

import type { HistoryEntry } from "../types.ts";

export type SignInMethod = "google" | "azure";

export interface SyncProvider {
    readonly name: string;
    /** Restores the session, if any, and starts following the changes of the library */
    start(): Promise<void>;
    /** Sends and brings what differs, now */
    syncNow(): Promise<void>;
    signIn(method: SignInMethod): Promise<void>;
    signOut(): Promise<void>;
    /** Gives songs of the guest of this browser to the account, and syncs them */
    adoptGuests(ids: string[]): Promise<void>;
    /** Brings the entries of the history of a song that other devices added (R71) */
    pullHistory(song: string): Promise<void>;
    /** Downloads a state of the history that only the server has, and keeps it here */
    downloadState(song: string, entry: HistoryEntry): Promise<Blob>;
}

/** Without a server: the library stays in this browser */
export const noSync: SyncProvider = {
    name: "none",
    start: async () => {},
    syncNow: async () => {},
    signIn: () => Promise.reject(new Error("This copy of Tabula has no account to sign in to")),
    signOut: async () => {},
    adoptGuests: () => Promise.reject(new Error("Sign in to sync")),
    pullHistory: async () => {},
    downloadState: () => Promise.reject(new Error("This state is only in the cloud. Sign in to get it.")),
};
