// What depends on the score of a song, for its history (R71): cues and their recordings, strumming
// patterns, the measured expression, tracks and their levels, the loop, the tracks shown, and the sync
// marks of recordings and videos. It is kept when a score stops being current, and comes back with it.
// See specs/06b-historico-archivos.md.
import type { FileEntry, Files, HistorySpec } from "@/data/types.ts";
import type { Manifest } from "./gpc.ts";

type Practice = Manifest["practice"];
type Sync = Pick<Manifest["media"][number], "syncMethod" | "simpleSync" | "advancedSync" | "route">;

export interface ScoreContext {
    tracks?: Manifest["tracks"];
    content?: Manifest["content"];
    cues: Manifest["cues"];
    clips: Manifest["clips"];
    strum?: Practice["strum"];
    expression?: Practice["expression"];
    range?: Practice["range"];
    isLooping?: boolean;
    trackID?: number;
    defaultTrack?: number | null;
    shownTracks?: number[] | null;
    /** Marks of each recording, by its key: the recording itself is not part of the score */
    media: (Sync & { key: string; filename: string })[];
    youtube: Manifest["youtube"];
}

const syncOf = ({ syncMethod, simpleSync, advancedSync, route }: Sync): Sync => ({ syncMethod, simpleSync, advancedSync, route });

export function contextOf(data: Manifest): ScoreContext {
    const { strum, expression, range, isLooping, trackID, defaultTrack, shownTracks } = data.practice;
    return structuredClone({
        tracks: data.tracks,
        content: data.content,
        cues: data.cues,
        clips: data.clips,
        strum,
        expression,
        range,
        isLooping,
        trackID,
        defaultTrack,
        shownTracks,
        media: data.media.map((media) => ({ key: media.key, filename: media.filename, ...syncOf(media) })),
        youtube: data.youtube,
    });
}

/** A context that a damaged or foreign record may bring: only what has the expected shape is used */
export function asContext(value: unknown): ScoreContext | null {
    if (!value || typeof value !== "object") return null;
    const context = value as Partial<ScoreContext>;
    if (!Array.isArray(context.cues) || !Array.isArray(context.clips) || !Array.isArray(context.media) || !Array.isArray(context.youtube)) return null;
    return context as ScoreContext;
}

export const filesOfContext = (value: unknown): string[] => asContext(value)?.clips.map(({ key }) => key) ?? [];

export const scoreHistory: HistorySpec<Manifest> = {
    fileOf: (data) => data.score,
    contextOf,
    filesOfContext,
};

/** What a restoration brings back that the song cannot have */
export interface Missing {
    /** Recordings of the song whose marks the context had */
    recordings: string[];
    /** Recordings of cues that this browser no longer keeps */
    clips: string[];
}

/**
 * Puts a context back on a song that has its score again. A recording that the song no longer has
 * cannot get its marks back; a video can, since it is only a reference.
 */
export function applyContext(data: Manifest, context: ScoreContext, files: Files, kept: Files): Missing {
    const missing: Missing = { recordings: [], clips: [] };
    data.tracks = context.tracks;
    data.content = context.content;

    const clips: FileEntry[] = [];
    for (const clip of context.clips) {
        const blob = files.get(clip.key) ?? kept.get(clip.key);
        if (!blob) {
            missing.clips.push(clip.filename);
            continue;
        }
        files.set(clip.key, blob);
        clips.push(clip);
    }
    const available = new Set(clips.map(({ key }) => key));
    data.clips = clips;
    data.cues = context.cues.map((cue) => (cue.clip && !available.has(cue.clip) ? { ...cue, clip: undefined } : cue));

    Object.assign(data.practice, {
        strum: context.strum,
        expression: context.expression,
        range: context.range,
        isLooping: context.isLooping,
        trackID: context.trackID,
        defaultTrack: context.defaultTrack,
        shownTracks: context.shownTracks,
    });

    for (const marks of context.media) {
        const media = data.media.find(({ key }) => key === marks.key);
        if (media) Object.assign(media, syncOf(marks));
        else missing.recordings.push(marks.filename);
    }
    for (const video of context.youtube) {
        const present = data.youtube.find(({ videoID }) => videoID === video.videoID);
        if (present) Object.assign(present, syncOf(video));
        else data.youtube.push(video);
    }
    return missing;
}

/** What restoring a context brings back, in words for the confirmation */
export function describeContext(context: ScoreContext | null): string {
    if (!context) return "Its cues and strumming patterns were not recorded: those of now wait for a new place, as when replacing the file.";
    const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
    const tracks = context.tracks?.map(({ name }) => name.trim()).filter(Boolean) ?? [];
    return [
        tracks.length ? `Tracks: ${tracks.join(", ")}.` : "",
        `It brings back ${count(context.cues.length, "cue", "cues")}, ${count(context.strum?.patterns.length ?? 0, "strumming pattern", "strumming patterns")} ` +
        `in ${count(context.strum?.assignments.length ?? 0, "bar", "bars")}, and the sync marks of ${
            count(context.media.length + context.youtube.length, "recording or video", "recordings and videos")
        }.`,
    ].filter(Boolean).join(" ");
}
