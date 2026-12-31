import type { FileEntry } from "@zip.js/zip.js";
import * as z from "zod";
import { checkConfirmedSync, type StoredSync } from "../sync/sync-map.ts";
import { AUDIO_EXTENSIONS, extensionOf, filesOf, MAX_SCORE_BYTES, mediaType, SCORE_EXTENSIONS } from "./formats.ts";
import { leadUnits, MAX_CLICKS, MAX_CUES, usualClicks, withClicks } from "../cues/cues.ts";
import { countPoints, MAX_CURVE, MAX_MEASURED, MAX_POINTS } from "../pitch/expression.ts";
import { FULL_VOLUME, MAX_INSTRUMENT } from "../../audio/mixer.ts";
import { MAX_PATTERNS, MAX_STEPS, stepCount, strokes } from "../strum/strum.ts";
import { levels } from "./catalog.ts";

export const maxPackageBytes = 500 * 1024 * 1024;
const maxManifestBytes = 1024 * 1024;
/** Manifest, score, media, clips and the copy for Guitar Pro */
const MAX_ENTRIES = 64 + 256 + 3;
const manifestPath = "manifest.json";
/** Copy for Guitar Pro. It is not read back: the cues are the ones of the manifest. */
const exchangePath = "exchange/score.gp";
export const maxClipBytes = 10 * 1024 * 1024;
export const clipFormats = ["mp3", "ogg", "m4a", "flac", "wav"];
const name = z.string().trim().min(1).max(512);
const filename = z.string().min(1).max(512).regex(/^[^/\\\x00-\x1f]+$/);
const bar = z.int().min(0).max(1000000);
const sync = {
    syncMethod: z.enum(["simple", "advanced"]).default("simple"),
    simpleSync: z.number().default(0),
    advancedSync: z.string().default(""),
    route: z.string().max(500000).optional(),
};
function validSync(media: StoredSync) {
    try {
        checkConfirmedSync(media);
        return true;
    } catch {
        return false;
    }
}
const file = z.object({
    key: z.uuid(),
    filename,
    size: z.int().positive().max(maxPackageBytes),
});

const level = z.int().min(0).max(FULL_VOLUME);
const id = z.string().min(1).max(64);
/** Written passes or laps, one-based */
const times = z.array(z.int().min(1).max(1000)).max(64).default([]);

/** The defaults are those of a cue saved before it could sound: a name in a bar. */
const cue = z.object({
    id: id.optional(),
    bar,
    placements: z.array(z.object({ bar, status: z.enum(["ok", "pending"]) })).max(MAX_CUES).optional(),
    position: z.object({ num: z.int().min(0).max(100000), den: z.int().min(1).max(100000) }).default({ num: 0, den: 1 }),
    track: z.int().min(0).max(1000).optional(),
    label: name,
    speech: z.string().max(512).default(""),
    voiceId: z.string().max(128).default(""),
    clip: z.uuid().optional(),
    visual: z.boolean().default(true),
    tone: z.boolean().default(false),
    voice: z.boolean().default(false),
    lead: z.object({ value: z.number().min(0).max(64), unit: z.enum(leadUnits) }).default({ value: 0, unit: "beats" }),
    /** Missing in the cues saved before there were clicks */
    clicks: z.int().min(0).max(MAX_CLICKS).optional(),
    volume: level.default(FULL_VOLUME),
    enabled: z.boolean().default(true),
    passes: times,
    laps: times,
    status: z.enum(["ok", "pending"]).default("ok"),
    source: z.string().max(1024).optional(),
});

/** Spoken cues saved before there were clicks get them, and the voice moves before them if it had the usual lead. */
function clicksOf({ clicks, voice, lead }: z.infer<typeof cue>) {
    if (clicks !== undefined || !voice) {
        return { clicks: clicks ?? 0 };
    }
    return lead.value === 2 && lead.unit === "beats" ? withClicks(usualClicks(undefined)) : { clicks: usualClicks(undefined) };
}

const strum = z.object({
    patterns: z.array(
        z.object({
            id,
            name,
            numerator: z.int().min(1).max(64),
            denominator: z.int().min(1).max(64),
            division: z.int().min(1).max(192),
            strokes: z.array(z.enum(strokes)).min(1).max(MAX_STEPS),
            accents: z.array(z.int().min(0).max(MAX_STEPS - 1)).max(MAX_STEPS).optional(),
        }).refine((pattern) =>
            pattern.strokes.length === stepCount(pattern) &&
            (pattern.accents?.every((i) => i < pattern.strokes.length && pattern.strokes[i] !== "none") ?? true), "The pattern does not fill its bar"),
    ).max(MAX_PATTERNS),
    assignments: z.array(z.object({
        track: z.int().min(0).max(1000),
        bar,
        pattern: id,
        status: z.enum(["ok", "pending"]).default("ok"),
    })).max(20000),
}).refine(({ patterns, assignments }) => {
    const ids = new Set(patterns.map((pattern) => pattern.id));
    const placed = assignments.filter(({ status }) => status === "ok");
    return ids.size === patterns.length && assignments.every(({ pattern }) => ids.has(pattern)) &&
        new Set(placed.map(({ track, bar }) => `${track}:${bar}`)).size === placed.length;
}, "Invalid strumming patterns");

const cents = z.int().min(-2400).max(2400);
const milliseconds = z.int().min(0).max(60000);
const span = z.tuple([milliseconds, milliseconds]).refine(([from, to]) => from < to);

/** Bends, vibrato and tremolo as they were played in a recording. Only the notes where something was measured. */
const expression = z.array(z.object({
    track: z.int().min(0).max(1000),
    source: z.string().min(1).max(540),
    notes: z.array(
        z.object({
            bar,
            tick: z.int().min(0).max(1000000),
            string: z.int().min(-1).max(16),
            midi: z.int().min(0).max(140),
            late: z.int().min(-100000).max(100000),
            pace: z.number().positive().max(100),
            pass: z.int().min(0).max(10000).optional(),
            durationMs: z.int().positive().max(31000).optional(),
            startUncertain: z.boolean().optional(),
            endUncertain: z.boolean().optional(),
            estimated: z.array(span).max(MAX_CURVE).optional(),
            curve: z.array(cents.nullable()).max(MAX_CURVE),
            start: cents,
            peak: cents,
            end: cents,
            bend: span.optional(),
            release: span.optional(),
            vibrato: z.object({ from: milliseconds, to: milliseconds.optional(), hz: z.number().positive().max(30), cents: z.int().min(0).max(600) }).optional(),
            keys: z.array(z.tuple([milliseconds, cents])).min(2).max(64).optional(),
            tremolo: z.object({ hz: z.number().positive().max(30), db: z.number().min(0).max(60) }).optional(),
            confidence: z.number().min(0).max(1),
            flags: z.array(z.string().max(32)).max(16),
        }).refine((n) => !n.estimated?.some(([a, b]) => b >= n.curve.length || b - a > 4 || n.curve[a] === null || n.curve[b] === null)),
    ).max(MAX_MEASURED),
})).max(64).refine((all) => new Set(all.map(({ track }) => track)).size === all.length && countPoints(all) <= MAX_POINTS, "Repeated tracks or too many measurements");

// Track indices are zero-based. The manifest and the audio engine both allow 64 tracks.
const trackIndex = z.int().min(0).max(63);
const knob = z.int().min(0).max(100);
const guitarTone = z.object({
    manual: z.boolean(),
    amp: z.int().min(0).max(6),
    drive: knob,
    tone: knob,
    chorus: knob,
    delay: knob,
    // Older boards had six pedals. Both layouts must be permutations.
    order: z.array(z.int().min(0).max(9)).max(10).refine((order) => (order.length === 6 || order.length === 10) && new Set(order).size === order.length && order.every((id) => id < order.length)),
    bypass: z.int().min(0).max(1023),
    // Custom impulse responses and cabinet 4 are only available during the session.
    cabinet: z.int().min(0).max(3),
    resonance: knob,
    gate: knob,
    pedal: knob,
    bass: knob,
    mid: knob,
    treble: knob,
    flanger: knob,
    reverb: knob,
    pickup: z.int().min(0).max(2),
    blend: knob,
}).partial();

const practice = z.object({
    isLooping: z.boolean().optional(),
    /** Beginner mode (R78) */
    beginner: z.boolean().optional(),
    range: z.object({ from: bar, to: bar, start: z.int().positive().optional(), end: z.int().positive().optional() })
        .refine((r) => r.from < r.to || (r.from === r.to && (r.start ?? 0) < (r.end ?? Infinity))).nullable().optional(),
    enableCountIn: z.boolean().optional(),
    countIn: z.object({
        bars: z.int().min(0).max(32),
        // Projects made before could count other bars on each lap. Now the same count comes back.
        lapMode: z.enum(["same", "none", "custom"]).transform((mode) => mode === "none" ? "none" as const : "same" as const),
    }).optional(),
    enableMetronome: z.boolean().optional(),
    speed: z.number().min(20).max(1000).optional(),
    transpose: z.int().min(-12).max(12).optional(),
    trackID: z.int().min(-1).optional(),
    /** The track that the song always opens on. Without it, the last one that was seen. */
    /** Tracks in the tab at the same time, the main one first. Without it, only one. */
    shownTracks: z.array(z.int().min(0)).max(200).nullable().optional(),
    defaultTrack: z.int().min(0).nullable().optional(),
    audio: z.string().max(540).optional(),
    mix: z.object({
        metronome: z.number(),
        instruments: z.int().min(0).max(MAX_INSTRUMENT).default(FULL_VOLUME),
        cues: level.default(FULL_VOLUME),
        tracks: z.array(z.object({
            index: z.int(),
            name: z.string(),
            program: z.int(),
            isPercussion: z.boolean(),
            tuning: z.array(z.number()),
            volume: z.number(),
            pan: z.number(),
        })),
    }).optional(),
    strum: strum.optional(),
    expression: expression.optional(),
    guitarTones: z.record(z.string().regex(/^(0|[1-9]\d?)$/).refine((key) => Number(key) < 64), guitarTone).optional(),
    forcedFonts: z.array(trackIndex).max(64).refine((tracks) => new Set(tracks).size === tracks.length).optional(),
});

const track = z.object({
    index: z.int().min(0),
    name: z.string().max(512),
    program: z.int(),
    isPercussion: z.boolean(),
    tuning: z.array(z.int().min(0).max(127)).max(16),
    level: z.enum(levels).optional(),
});

export const manifest = z.object({
    version: z.literal(1),
    title: name,
    artist: z.string().trim().max(512),
    arrangement: z.string().trim().max(512).default(""),
    // Made in the app, blank or as a copy, and not imported
    created: z.boolean().default(false),
    // Read from the score. Missing in songs saved before the catalog existed.
    content: z.enum(["tab", "score", "chords"]).optional(),
    tracks: z.array(track).max(64).optional(),
    folder: z.array(name).max(2),
    fav: z.boolean().default(false),
    score: file.refine((f) => f.size <= MAX_SCORE_BYTES && SCORE_EXTENSIONS.includes(extensionOf(f.filename))),
    media: z.array(file.extend(sync).refine((f) => AUDIO_EXTENSIONS.includes(extensionOf(f.filename)))).max(64),
    youtube: z.array(z.object({ videoID: z.string().regex(/^[\w-]{11}$/), ...sync })).max(64),
    cues: z.array(cue).max(MAX_CUES).transform((cues) => cues.map((cue, i) => ({ ...cue, ...clicksOf(cue), id: cue.id ?? `legacy-${i}-${cue.bar}` }))),
    /** The musician's own recordings for the cues */
    clips: z.array(file.extend({ size: z.int().positive().max(maxClipBytes) }).refine((f) => clipFormats.includes(f.filename.split(".").pop()!.toLowerCase()))).max(256).default([]),
    practice,
}).refine((data) => {
    const files = filesOf(data);
    const clips = new Set(data.clips.map((f) => f.key));
    return [...data.youtube, ...data.media].every(validSync) &&
        new Set(files.map((f) => f.key)).size === files.length &&
        new Set(data.media.map((f) => f.filename)).size === data.media.length &&
        new Set(data.cues.map((cue) => cue.id)).size === data.cues.length &&
        data.cues.every((cue) => !cue.placements || new Set(cue.placements.map(({ bar }) => bar)).size === cue.placements.length) &&
        data.cues.every((cue) => !cue.clip || clips.has(cue.clip)) &&
        new Set(data.youtube.map((y) => y.videoID)).size === data.youtube.length &&
        files.reduce((total, f) => total + f.size, 0) <= maxPackageBytes;
}, "Invalid sync map, repeated or missing files, repeated cues or oversized package");

export type Manifest = z.infer<typeof manifest>;
export type ManifestInput = z.input<typeof manifest>;
export type Files = Map<string, Blob>;

/** @param exchange Copy of the score for Guitar Pro */
export async function pack(data: Manifest, files: Files, exchange?: Blob) {
    const json = new TextEncoder().encode(JSON.stringify({ ...manifest.parse(data), exchange: exchange && { size: exchange.size } }));
    if (json.length > maxManifestBytes) throw new Error("GPC manifest too large");
    const { BlobReader, BlobWriter, ZipWriter } = await import("@zip.js/zip.js");
    const writer = new ZipWriter(new BlobWriter("application/zip"), { level: 0, useWebWorkers: false });
    await writer.add(manifestPath, new BlobReader(new Blob([json])));
    for (const f of filesOf(data)) {
        const blob = files.get(f.key);
        if (!blob || blob.size !== f.size) throw new Error("Missing or damaged file");
        await writer.add("files/" + f.key, new BlobReader(blob));
    }
    if (exchange) {
        await writer.add(exchangePath, new BlobReader(exchange));
    }
    const result = await writer.close();
    if (result.size > maxPackageBytes) throw new Error("GPC exceeds 500 MiB");
    return result;
}

// Enforce the limit on actual output as well as the ZIP directory's declared size.
async function extract(entry: FileEntry, limit: number, type?: string) {
    if (entry.uncompressedSize > limit || entry.encrypted) throw new Error("Invalid GPC entry");
    const chunks: Blob[] = [];
    let size = 0;
    await entry.getData(
        new WritableStream<Uint8Array<ArrayBuffer>>({
            write(chunk) {
                size += chunk.byteLength;
                if (size > limit) throw new Error("GPC entry exceeds size limit");
                chunks.push(new Blob([chunk]));
            },
        }),
        { checkSignature: true, useWebWorkers: false },
    );
    if (size !== entry.uncompressedSize) throw new Error("Incomplete GPC entry");
    return new Blob(chunks, { type });
}

export async function unpack(blob: Blob) {
    if (blob.size > maxPackageBytes) throw new Error("GPC exceeds 500 MiB");
    const { BlobReader, ZipReader } = await import("@zip.js/zip.js");
    const reader = new ZipReader(new BlobReader(blob));
    try {
        const entries = new Map<string, FileEntry>();
        for await (const entry of reader.getEntriesGenerator()) {
            if (!("getData" in entry) || entries.has(entry.filename) || entries.size >= MAX_ENTRIES) throw new Error("Invalid GPC directory");
            entries.set(entry.filename, entry);
        }
        const header = entries.get(manifestPath);
        if (!header) throw new Error("Missing GPC manifest");
        const json = JSON.parse(await (await extract(header, maxManifestBytes)).text());
        const data = manifest.parse(json);
        const exchange = entries.get(exchangePath);
        const hasExchange = json.exchange !== undefined;
        if (hasExchange !== !!exchange || (exchange && (exchange.uncompressedSize !== json.exchange?.size || exchange.uncompressedSize > MAX_SCORE_BYTES))) {
            throw new Error("Missing or damaged Guitar Pro copy");
        }
        if (entries.size !== filesOf(data).length + 1 + Number(hasExchange)) throw new Error("Unexpected GPC entries");
        const files: Files = new Map();
        for (const f of filesOf(data)) {
            const entry = entries.get("files/" + f.key);
            if (!entry || entry.uncompressedSize !== f.size) throw new Error("Missing or damaged GPC file");
            files.set(f.key, await extract(entry, f.size, mediaType(f.filename)));
        }
        return { data, files };
    } finally {
        await reader.close();
    }
}
