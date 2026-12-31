// The rules of the history of the main file of a song (R71), apart from where it is kept, so that they
// can be tested without a browser. See specs/06b-historico-archivos.md.
import type { FileEntry, HistoryEntry, HistoryFile, HistoryOrigin } from "./types.ts";

export const MAX_NOTE = 512;

/** SHA-256 of a file, in hexadecimal */
export async function sha256(blob: Blob): Promise<string> {
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()));
    return [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** "Chrome · Windows": enough to tell devices apart, nothing that identifies one */
export function deviceLabel(userAgent = globalThis.navigator?.userAgent ?? ""): string {
    const browser = /Edg\//.test(userAgent)
        ? "Edge"
        : /OPR\/|Opera/.test(userAgent)
        ? "Opera"
        : /Firefox\//.test(userAgent)
        ? "Firefox"
        : /Chrome\/|CriOS/.test(userAgent)
        ? "Chrome"
        : /Safari\//.test(userAgent)
        ? "Safari"
        : "";
    const system = /Windows/.test(userAgent)
        ? "Windows"
        : /Android/.test(userAgent)
        ? "Android"
        : /iPhone|iPad|iPod/.test(userAgent)
        ? "iOS"
        : /Mac OS X|Macintosh/.test(userAgent)
        ? "macOS"
        : /CrOS/.test(userAgent)
        ? "ChromeOS"
        : /Linux/.test(userAgent)
        ? "Linux"
        : "";
    return [browser, system].filter(Boolean).join(" · ") || "Unknown device";
}

/** The same content: two files with it share one key */
export const sameContent = (a: HistoryFile, b: HistoryFile) => a.sha256 === b.sha256 && a.size === b.size;

/** Whether an entry names the file that the document has now */
export const namesFile = (entry: HistoryEntry | undefined, file: FileEntry) => entry?.file.key === file.key;

interface NewEntry {
    owner: string;
    song: string;
    parent: string | null;
    origin: HistoryOrigin;
    file: HistoryFile;
    previousContext?: unknown;
    cites?: string[];
    restoredFrom?: string;
    /** Given only to migrations, so that two devices migrating the same file make the same entry */
    id?: string;
}

export function newEntry({ id, cites, ...entry }: NewEntry, device = deviceLabel()): HistoryEntry {
    return {
        id: id ?? crypto.randomUUID(),
        ...entry,
        createdAt: new Date().toISOString(),
        device,
        cites: [...new Set(cites ?? [])],
        synced: false,
    };
}

/**
 * The entry that records a file found without one. Its id is the key of the file: two devices that
 * migrate the same song at the same time make one entry, not two.
 */
export const migrationOf = (owner: string, song: string, file: HistoryFile, parent: string | null) => newEntry({ id: file.key, owner, song, parent, origin: "migrated", file });

/**
 * Entries from the newest to the oldest, each one after those that came from it. Between entries with
 * the same parent (the branches of a conflict), the most recent date goes first.
 */
export function ordered(entries: HistoryEntry[]): HistoryEntry[] {
    const byId = new Map(entries.map((entry) => [entry.id, entry]));
    const children = new Map<string | null, HistoryEntry[]>();
    for (const entry of entries) {
        // A parent that is not here (not downloaded yet) leaves its children at the root
        const parent = entry.parent && byId.has(entry.parent) ? entry.parent : null;
        children.set(parent, [...children.get(parent) ?? [], entry]);
    }
    const oldestFirst: HistoryEntry[] = [];
    const seen = new Set<string>();
    const visit = (parent: string | null) => {
        const next = (children.get(parent) ?? []).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
        for (const entry of next) {
            if (seen.has(entry.id)) continue;
            seen.add(entry.id);
            oldestFirst.push(entry);
            visit(entry.id);
        }
    };
    visit(null);
    // A cycle, which a damaged record could make, still shows every entry
    for (const entry of entries) if (!seen.has(entry.id)) oldestFirst.push(entry);
    return oldestFirst.reverse();
}

/** Entries whose parent has other children too: the states of a conflict */
export function branches(entries: HistoryEntry[]): Set<string> {
    const count = new Map<string, number>();
    for (const { parent } of entries) if (parent) count.set(parent, (count.get(parent) ?? 0) + 1);
    return new Set(entries.filter(({ parent }) => parent && count.get(parent)! > 1).map(({ id }) => id));
}

/**
 * What depended on the file of an entry when it stopped being current: the context that the most
 * recent entry after it recorded, or its own if it is the end of a branch. Undefined if nobody saw it.
 */
export function contextFor(entries: HistoryEntry[], id: string): unknown {
    const next = entries.filter((entry) => entry.parent === id && entry.previousContext !== undefined)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return next[0]?.previousContext ?? entries.find((entry) => entry.id === id)?.context;
}

/** The keys of the files that the history still needs, besides those of the song */
export function citedKeys(entries: HistoryEntry[]): Set<string> {
    const keys = new Set<string>();
    for (const entry of entries) {
        if (entry.purgedAt) continue;
        keys.add(entry.file.key);
        for (const key of entry.cites) keys.add(key);
    }
    return keys;
}

/** The key that a new state of the file takes: that of an earlier one with the same content, if it is kept */
export function keyFor(entries: HistoryEntry[], file: Omit<HistoryFile, "key">, isKept: (key: string) => boolean): string | null {
    return entries.find((entry) => !entry.purgedAt && sameContent(entry.file, { ...file, key: entry.file.key }) && isKept(entry.file.key))?.file.key ?? null;
}

/**
 * Whether the file of an entry may be removed by a cleanup: never the first one, nor the current one,
 * nor one that is already gone.
 */
export const canPurge = (entry: HistoryEntry, current: string | undefined) => !!entry.parent && entry.id !== current && !entry.purgedAt;

/** Entries in the order in which the server has to receive them: a parent before its children */
export const uploadOrder = (entries: HistoryEntry[]) => ordered(entries).reverse();
