import type { TrackExpression } from "../pitch/expression.ts";
import type { StrumBook } from "../strum/strum.ts";
import type { Cue } from "../cues/cues.ts";
import { clipFormats, type Manifest, maxClipBytes, pack } from "./gpc.ts";
import { saveFile } from "@/shared/download.ts";
import { library } from "./library.ts";

type Media = Manifest["media"][number] | Manifest["youtube"][number];

export async function saveLocalSync(id: string, media: Media) {
    const { syncMethod, simpleSync, advancedSync, route } = media;
    await library.editSong(id, (data) => {
        const target = "videoID" in media ? data.youtube.find((y) => y.videoID === media.videoID) : data.media.find((m) => m.key === media.key);
        if (!target) throw new Error("Media unavailable");
        Object.assign(target, { syncMethod, simpleSync, advancedSync, route: syncMethod === "advanced" ? route : undefined });
    });
}

export interface Clip {
    filename: string;
    blob: Blob;
}

/** @throws If a recording cannot go with the song */
export function checkClip(file: File): void {
    if (!clipFormats.includes(file.name.split(".").pop()!.toLowerCase())) throw new Error(`Use a recording in ${clipFormats.join(", ")}`);
    if (!file.size || file.size > maxClipBytes) throw new Error("The recording is empty or over 10 MiB");
}

export interface GpcChanges {
    cues: Cue[];
    strum: StrumBook;
    youtube: Manifest["youtube"];
    expression: TrackExpression[];
}

export function editableFields(data: Manifest): GpcChanges {
    return { cues: data.cues, strum: data.practice.strum ?? { patterns: [], assignments: [] }, youtube: data.youtube, expression: data.practice.expression ?? [] };
}

/** One library transaction, including recordings. Keep other practice settings and media. */
export async function saveGpc(id: string, before: GpcChanges, changes: GpcChanges, clips: Map<string, Clip>) {
    await library.editSong(id, (data, files) => {
        if (JSON.stringify(editableFields(data)) !== JSON.stringify(before)) {
            throw new Error("This song changed elsewhere. Reopen it before saving.");
        }
        const used = [...new Set(changes.cues.flatMap((cue) => cue.clip ?? []))];
        for (const { key } of data.clips) files.delete(key);
        data.cues = changes.cues;
        data.practice.strum = changes.strum;
        data.youtube = changes.youtube;
        data.practice.expression = changes.expression;
        if (data.practice.audio?.startsWith("youtube-") && !data.youtube.some((video) => "youtube-" + video.videoID === data.practice.audio)) {
            data.practice.audio = "synth";
        }
        data.clips = used.map((key) => ({ key, filename: clips.get(key)!.filename, size: clips.get(key)!.blob.size }));
        for (const key of used) files.set(key, clips.get(key)!.blob);
    }, true);
}

export async function openLocal(id: string) {
    const { data, files } = await library.loadSong(id);
    const score = files.get(data.score.key)!;
    const audioList = data.media.map((media) => ({
        ...media,
        url: URL.createObjectURL(files.get(media.key)!),
    }));
    return {
        tab: { ...data, id, originalFilename: data.score.filename },
        score,
        clips: new Map<string, Clip>(data.clips.map(({ key, filename }) => [key, { filename, blob: files.get(key)! }])),
        audioList,
        youtubeList: data.youtube,
        dispose: () => audioList.forEach((media) => URL.revokeObjectURL(media.url)),
    };
}

export async function exportSong(id: string, packageFile: boolean) {
    const { data, files } = await library.loadSong(id);
    if (packageFile) saveFile(await pack(data, files), data.title + ".gpc");
    else saveFile(files.get(data.score.key)!, data.score.filename);
}
