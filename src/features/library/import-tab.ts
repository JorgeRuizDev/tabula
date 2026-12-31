import { notify } from "@kyvg/vue3-notification";
import { checkScoreFile, MAX_SCORE_BYTES, SCORE_EXTENSIONS, scoreExtensionsText } from "./formats.ts";
import { type Manifest, unpack } from "./gpc.ts";
import { matchTracks } from "../../audio/mixer.ts";
import { library } from "./library.ts";
import type { Blank, CatalogTrack, Entry } from "./catalog.ts";
import { type Cue, type CueCandidate, cueFromCandidate, MAX_CUES, newCandidates } from "../cues/cues.ts";
import type { CueLayout, CueReport } from "../cues/cue-score.ts";
import { type BarSignature, followScore } from "../player/score-change.ts";
import { sha256 } from "@/data/history.ts";
import type { HistoryEntry } from "@/data/types.ts";

export interface ImportedTab {
    id: string;
    name: string;
}

export interface Inspection {
    title: string;
    artist: string;
    bars: number;
    played: number;
    instruments: string[];
    counts: number[];
    changes: string[];
    warnings: string[];
    tracks: CatalogTrack[];
    content: Entry["content"];
    /** What each bar holds, to follow it in another version of the score */
    signatures: BarSignature[];
    /** Texts marked as cues */
    cues: CueCandidate[];
}

/** The score engine is only loaded in the worker, and only while it is needed. */
async function runWorker<T>(message: object, transfer: Transferable[] = []): Promise<T> {
    const worker = new Worker(new URL("./inspect-worker.ts", import.meta.url), { type: "module" });
    let timer: ReturnType<typeof setTimeout>;
    return await new Promise<T>((resolve, reject) => {
        timer = setTimeout(() => reject(new Error("Score inspection timed out")), 15000);
        worker.onmessage = ({ data }) => data.error ? reject(new Error(data.error)) : resolve(data);
        worker.onerror = () => reject(new Error("Score inspection failed"));
        worker.postMessage(message, transfer);
    }).finally(() => {
        clearTimeout(timer);
        worker.terminate();
    });
}

/** @throws If the file is not a tab */
export async function inspectScore(file: File): Promise<Inspection> {
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    if (!SCORE_EXTENSIONS.includes(ext)) {
        throw new Error(`Unsupported file. Use ${scoreExtensionsText}`);
    }

    if (file.size > MAX_SCORE_BYTES) throw new Error("Score exceeds 16 MiB");
    const bytes = new Uint8Array(await file.arrayBuffer());
    checkScoreFile(bytes, ext);
    return runWorker({ cmd: "tabula.inspect", bytes }, [bytes.buffer]);
}

/** Open a private draft. Only an accepted review reaches the library. */
export async function inspectTab(file: File, replacing = false, metadata?: { title: string; artist: string }) {
    const inspection = await inspectScore(file);
    const { reviewImport } = await import("./import/review.ts");
    return reviewImport({
        file,
        inspection,
        title: metadata?.title ?? (inspection.title.trim() || file.name),
        artist: metadata?.artist ?? inspection.artist,
        replacing,
    });
}

export interface Replaced {
    /** Cues and strumming patterns that wait for a new place */
    pending: number;
    /** The new state in the history, or null if the file was the same and nothing changed */
    entry: HistoryEntry | null;
    /** The state it replaced, to undo it */
    previous: string;
}

/**
 * Put another score in a song of this browser. The previous one stays in its history (R71). What was
 * tied to bars that may be others waits for a new place.
 * @param origin "edited" when the writer saves its draft
 */
export async function replaceScore(id: string, file: File, inspected: Inspection, origin: "replaced" | "edited" = "replaced"): Promise<Replaced> {
    const { current } = await library.loadHistory(id);
    const { data: old, files: oldFiles } = await library.loadSong(id);
    const [before, digest] = await Promise.all([inspectScore(new File([oldFiles.get(old.score.key)!], old.score.filename)), sha256(file)]);
    let pending = 0;
    const entry = await library.changeFile(id, {
        file,
        filename: file.name,
        sha256: digest,
        origin,
        from: current,
        edit(data, _files, score) {
            data.score = score;
            pending = followScore(data, { before: before.tracks, after: inspected.tracks }, { before: before.signatures, after: inspected.signatures });
            setTracks(data, inspected);
            data.practice.range = null;
            data.practice.isLooping = false;
        },
    });
    return { pending, entry, previous: current };
}

/** Guitar Pro copy of a score with its cues, made without blocking the page. */
export function exportCues(score: Blob, cues: Cue[], layout: CueLayout): Promise<{ bytes: Uint8Array<ArrayBuffer>; report: CueReport }> {
    return score.arrayBuffer().then((buffer) => runWorker({ cmd: "tabula.exportCues", bytes: new Uint8Array(buffer), cues: JSON.parse(JSON.stringify(cues)), layout }, [buffer]));
}

/** Create an arrangement with one bar of rests (R06). */
export async function createTab(blank: Blank, arrangement: string): Promise<string> {
    const { bytes } = await runWorker<{ bytes: Uint8Array<ArrayBuffer> }>({ cmd: "tabula.create", blank });
    const file = new File([bytes], blank.title.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").slice(0, 200) + ".gp");
    const { tracks, content } = await inspectScore(file);
    const key = crypto.randomUUID();
    const artist = blank.artist.trim();
    return library.addSong({
        version: 1,
        title: blank.title,
        artist,
        arrangement,
        folder: [artist || "Unknown Artist"],
        created: true,
        tracks,
        content,
        score: { key, filename: file.name, size: file.size },
        media: [],
        youtube: [],
        cues: [],
        practice: {},
    }, new Map([[key, file]]));
}

/** Read the tracks of a song saved before the library kept them. */
export async function catalogSong(id: string): Promise<void> {
    const { data, files } = await library.loadSong(id);
    const score = await inspectScore(new File([files.get(data.score.key)!], data.score.filename));
    await library.editSong(id, (current) => {
        // The file may have been replaced meanwhile
        if (current.score.key === data.score.key) setTracks(current, score);
    });
}

/** Offer the texts marked as cues. They can be edited or removed later, in Cues. */
function chooseCues({ cues, tracks }: Inspection): Cue[] {
    const found = newCandidates(cues, [], tracks.map((track) => track.name.trim())).slice(0, MAX_CUES);
    const texts = found.slice(0, 12).map(({ text, bar }) => `${bar + 1} · ${text}`);
    const question = [`This score has ${found.length} ${found.length === 1 ? "text" : "texts"} marked as cues. Add them as cues?`, ...texts, found.length > texts.length ? "…" : ""];
    return found.length && window.confirm(question.filter(Boolean).join("\n")) ? found.map(cueFromCandidate) : [];
}

/**
 * Add a tab file to the library.
 * @throws If the file is not a tab
 */
export async function importTab(file: File): Promise<ImportedTab | null> {
    if (file.name.toLowerCase().endsWith(".gpc")) {
        const { data, files } = await unpack(file);
        const score = new File([files.get(data.score.key)!], data.score.filename);
        const inspected = await inspectTab(score, false, data);
        if (!inspected) return null;
        data.title = inspected.title;
        data.artist = inspected.artist;
        if (inspected.file !== score) {
            data.score = { ...data.score, filename: inspected.file.name, size: inspected.file.size };
            files.set(data.score.key, inspected.file);
        }
        setTracks(data, inspected);
        return { id: await library.addSong(data, files), name: data.title };
    }
    const score = await inspectTab(file);
    if (!score) return null;
    file = score.file;
    const key = crypto.randomUUID();
    const title = score.title.trim() || file.name;
    const artist = score.artist.trim();
    const id = await library.addSong({
        version: 1,
        title,
        artist,
        folder: [artist || "Unknown Artist"],
        tracks: score.tracks,
        content: score.content,
        score: { key, filename: file.name, size: file.size },
        media: [],
        youtube: [],
        cues: chooseCues(score),
        practice: {},
    }, new Map([[key, file]]));
    return { id, name: [artist, title].filter(Boolean).join(" - ") };
}

/**
 * Import several files, reporting each result.
 * @returns The id of the first one imported, or null if none was
 */
export async function importTabs(files: File[]): Promise<string | null> {
    let first: string | null = null;
    for (const file of files) {
        try {
            const tab = await importTab(file);
            if (!tab) continue;
            notify({ text: `Added: ${tab.name}`, type: "success" });
            first ??= tab.id;
        } catch (e) {
            notify({ text: `${file.name}: ${e instanceof Error ? e.message : "Unknown error"}`, type: "error" });
        }
    }
    return first;
}

/** What a score says of its tracks, keeping the levels that the musician gave them */
export function setTracks(data: Manifest, score: { tracks: CatalogTrack[]; content: Manifest["content"] }): void {
    const known = matchTracks(score.tracks, data.tracks ?? []);
    data.tracks = score.tracks.map((track) => ({ ...track, level: known.get(track)?.level }));
    data.content = score.content;
    const { defaultTrack } = data.practice;
    if (typeof defaultTrack === "number") {
        data.practice.defaultTrack = [...known].find(([, old]) => old.index === defaultTrack)?.[0].index ?? null;
    }
}
