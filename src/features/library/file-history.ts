// The history of the score of a song (R71), as the pages use it: list it, listen to a state, download
// it, restore it, write a note and clean up. The rules live in src/data/history.ts.
import { contextFor } from "@/data/history.ts";
import type { HistoryEntry, HistoryOrigin } from "@/data/types.ts";
import { saveFile } from "@/shared/download.ts";
import { followScore } from "../player/score-change.ts";
import type { Manifest } from "./gpc.ts";
import { openLocal } from "./files.ts";
import { inspectScore, setTracks } from "./import-tab.ts";
import { library } from "./library.ts";
import { applyContext, asContext, type Missing } from "./score-history.ts";
import { downloadState, pullHistory } from "./sync.ts";

export const originLabels: Record<HistoryOrigin, string> = {
    created: "Added",
    replaced: "File replaced",
    edited: "Saved in the editor",
    restored: "Restored",
    migrated: "Found without history",
};

/** The history, with what the other devices added if there is a sync */
export async function loadFileHistory(id: string) {
    await pullHistory(id).catch((error) => console.warn("The history of the cloud could not be read", error));
    return library.loadHistory(id);
}

/** The bytes of a state: from this browser or, if only the cloud has them, from there */
export async function stateFile(id: string, entry: HistoryEntry): Promise<File> {
    if (entry.purgedAt) throw new Error("The file of this state was removed by a cleanup");
    const blob = await library.storedFile(id, entry.file.key) ?? await downloadState(id, entry);
    return new File([blob], entry.file.filename, { type: blob.type });
}

export async function downloadStateFile(id: string, entry: HistoryEntry): Promise<void> {
    saveFile(await stateFile(id, entry), entry.file.filename);
}

/** The context that restoring an entry brings back, if it was recorded */
export const contextOf = (entries: HistoryEntry[], id: string) => asContext(contextFor(entries, id));

export interface Restored {
    /** Null if it had the same content as the current state: nothing changed */
    entry: HistoryEntry | null;
    missing: Missing;
    /** Cues and patterns that wait for a new place, when the context had not been recorded */
    pending: number;
}

/** Brings a state back as a new entry. The later ones stay. */
export async function restoreState(id: string, entryId: string): Promise<Restored> {
    const { entries, current } = await library.loadHistory(id);
    const target = entries.find((entry) => entry.id === entryId);
    if (!target) throw new Error("This state is not in the history");
    if (target.id === current) throw new Error("This is the current state");
    const file = await stateFile(id, target);
    const context = contextOf(entries, entryId);
    const missing: Missing = { recordings: [], clips: [] };
    let pending = 0;
    // Without a context, it is as replacing the file: what depends on the bars follows them if it can
    let follow: ((data: Manifest) => void) | undefined;
    if (!context) {
        const { data, files } = await library.loadSong(id);
        const [before, after] = await Promise.all([inspectScore(new File([files.get(data.score.key)!], data.score.filename)), inspectScore(file)]);
        follow = (doc) => {
            pending = followScore(doc, { before: before.tracks, after: after.tracks }, { before: before.signatures, after: after.signatures });
            setTracks(doc, after);
        };
    }
    const entry = await library.changeFile(id, {
        file,
        filename: target.file.filename,
        sha256: target.file.sha256,
        origin: "restored",
        restoredFrom: target.id,
        from: current,
        edit(data, files, score, kept) {
            data.score = score;
            if (context) Object.assign(missing, applyContext(data, context, files, kept));
            else follow!(data);
        },
    });
    return { entry, missing, pending };
}

/** The confirmation of a restoration, in words */
export function restoredMessage({ entry, missing, pending }: Restored): string {
    if (!entry) return "That state has the same file as the current one. Nothing changed.";
    const notes = [
        missing.recordings.length ? `The marks of ${missing.recordings.join(", ")} were not restored: the song no longer has that recording.` : "",
        missing.clips.length ? `The recordings of some cues are no longer kept: ${missing.clips.join(", ")}.` : "",
        pending ? `${pending} ${pending === 1 ? "cue or pattern waits" : "cues and patterns wait"} for a new place in rehearsal.` : "",
    ];
    return ["Restored as a new state. The later ones are still in the history.", ...notes].filter(Boolean).join(" ");
}

/**
 * A state of the history as the player opens a song, with what depended on it then. It is only read:
 * the page must save nothing of it.
 */
export async function openState(id: string, entryId: string) {
    const local = await openLocal(id);
    try {
        const { entries, current } = await library.loadHistory(id);
        const entry = entries.find((entry) => entry.id === entryId);
        if (!entry) throw new Error("This state is not in the history");
        const score = await stateFile(id, entry);
        const tab = structuredClone(local.tab);
        let clips = local.clips;
        if (entry.id !== current) {
            tab.score = { key: entry.file.key, filename: entry.file.filename, size: entry.file.size };
            const context = contextOf(entries, entry.id);
            if (context) {
                const files = new Map([...local.clips].map(([key, { blob }]) => [key, blob]));
                const kept = new Map<string, Blob>();
                for (const { key } of context.clips) {
                    const blob = files.has(key) ? null : await library.storedFile(id, key);
                    if (blob) kept.set(key, blob);
                }
                applyContext(tab, context, files, kept);
                clips = new Map(tab.clips.map(({ key, filename }) => [key, { filename, blob: files.get(key)! }]));
            }
        }
        const urls = new Map(local.audioList.map(({ key, url }) => [key, url]));
        return {
            ...local,
            tab: { ...tab, originalFilename: entry.file.filename },
            score,
            clips,
            audioList: tab.media.map((media) => ({ ...media, url: urls.get(media.key)! })),
            youtubeList: tab.youtube,
            entry,
        };
    } catch (error) {
        local.dispose();
        throw error;
    }
}

export const noteState = (id: string, entry: string, note: string) => library.noteEntry(id, entry, note);
export const removeStates = (id: string, entries: string[], localOnly = false) => library.purgeEntries(id, entries, localOnly);
