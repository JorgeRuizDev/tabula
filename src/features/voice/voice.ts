/// <reference lib="dom" />
/**
 * The sounds of the cues, ready before the music starts (R63).
 * What the voice says is kept in this browser and can be made again. A clip of the musician travels with the song.
 */
import { cacheBytes } from "@/data/cache.ts";
import type { CueVoice } from "../cues/cue-player.ts";
import { type Cue, speechOf } from "../cues/cues.ts";
import { DEFAULT_VOICE, MODEL_CACHE, modelUrl, voices } from "./voice-list.ts";

const SPEECH_CACHE = "tabula-voice-speech";
/** Change it when the same text would sound different */
const SPEECH_VERSION = 1;
/** The model takes a lot of memory */
const IDLE_MS = 60_000;

interface Request {
    resolve: (result: never) => void;
    reject: (error: Error) => void;
    onProgress?: (part: number) => void;
}

let worker: Worker | null = null;
let idleTimer: ReturnType<typeof setTimeout>;
let nextRequest = 0;
const requests = new Map<number, Request>();

function closeWorker(error?: Error): void {
    clearTimeout(idleTimer);
    worker?.terminate();
    worker = null;
    requests.forEach(({ reject }) => reject(error ?? new Error("The voice was closed")));
    requests.clear();
}

function ask<T>(message: object, onProgress?: (part: number) => void): Promise<T> {
    if (!worker) {
        worker = new Worker(new URL("./voice-worker.ts", import.meta.url), { type: "module" });
        worker.onmessage = ({ data }) => {
            const request = requests.get(data.request);
            if (data.progress !== undefined) {
                request?.onProgress?.(data.progress);
                return;
            }
            requests.delete(data.request);
            if (requests.size === 0) {
                idleTimer = setTimeout(closeWorker, IDLE_MS);
            }
            if (data.error) {
                request?.reject(new Error(data.error));
            } else {
                request?.resolve(data.result as never);
            }
        };
        worker.onerror = () => closeWorker(new Error("The voice does not work in this browser"));
    }
    clearTimeout(idleTimer);
    const request = nextRequest++;
    return new Promise<T>((resolve, reject) => {
        requests.set(request, { resolve: resolve as Request["resolve"], reject, onProgress });
        worker!.postMessage({ ...message, request });
    });
}

export function voiceName(id: string): string {
    return voices.find((voice) => voice.id === id)?.name ?? id;
}

export async function isInstalled(voice: string): Promise<boolean> {
    return "caches" in window && !!await (await caches.open(MODEL_CACHE)).match(modelUrl(voice) + ".json");
}

export function installVoice(voice: string, onProgress: (part: number) => void): Promise<void> {
    return ask({ cmd: "install", voice }, onProgress);
}

export async function removeVoice(voice: string): Promise<void> {
    closeWorker();
    const cache = await caches.open(MODEL_CACHE);
    await cache.delete(modelUrl(voice) + ".json");
    await cache.delete(modelUrl(voice));
}

/** Also counts a download that was cut */
export function voiceBytes(voice: string): Promise<number> {
    return cacheBytes(MODEL_CACHE, (url) => url.startsWith(modelUrl(voice)));
}

export function speechBytes(): Promise<number> {
    return cacheBytes(SPEECH_CACHE);
}

/** The voice makes these sounds again when a cue needs them, if it is still downloaded. */
export async function clearSpeech(): Promise<void> {
    await caches.delete(SPEECH_CACHE);
}

function speechKey(text: string, voice: string): string {
    return `/voice/${SPEECH_VERSION}/${voice}/${encodeURIComponent(text)}`;
}

function toBuffer(samples: Float32Array<ArrayBuffer>, sampleRate: number): AudioBuffer {
    const buffer = new AudioBuffer({ length: Math.max(1, samples.length), sampleRate });
    buffer.copyToChannel(samples, 0);
    return buffer;
}

async function speak(text: string, voice: string): Promise<AudioBuffer> {
    const cache = await caches.open(SPEECH_CACHE);
    const saved = await cache.match(speechKey(text, voice));
    if (saved) {
        return toBuffer(new Float32Array(await saved.arrayBuffer()), Number(saved.headers.get("x-sample-rate")));
    }
    if (!await isInstalled(voice)) {
        throw new Error("This voice is not downloaded");
    }
    const { samples, sampleRate } = await ask<{ samples: Float32Array<ArrayBuffer>; sampleRate: number }>({ cmd: "speak", text, voice });
    // Without room for the copy it still can be heard
    await cache.put(speechKey(text, voice), new Response(new Blob([samples]), { headers: { "x-sample-rate": String(sampleRate) } })).catch(console.error);
    return toBuffer(samples, sampleRate);
}

export async function decodeClip(file: Blob): Promise<AudioBuffer> {
    try {
        return await new OfflineAudioContext(1, 1, 44100).decodeAudioData(await file.arrayBuffer());
    } catch {
        throw new Error("This file has no audio that the browser can play");
    }
}

export type VoiceStatus = "preparing" | "ready" | "missing" | "failed";

/** The sound of each cue. Asking for one never waits: it is there or it is not. */
export class CueVoices {
    private ready = new Map<string, CueVoice>();
    private states = new Map<string, { status: VoiceStatus; error: string }>();

    constructor(private clipOf: (key: string) => Blob | undefined, private onChange: () => void = () => {}) {}

    private keyOf(cue: Cue): string {
        return cue.clip ? `clip:${cue.clip}` : `${cue.voiceId || DEFAULT_VOICE}:${speechOf(cue)}`;
    }

    get(cue: Cue): CueVoice | null {
        return this.ready.get(this.keyOf(cue)) ?? null;
    }

    statusOf(cue: Cue): { status: VoiceStatus; error: string } {
        return this.states.get(this.keyOf(cue)) ?? { status: "missing", error: "" };
    }

    async prepare(cues: Cue[]): Promise<void> {
        for (const cue of cues) {
            const key = this.keyOf(cue);
            if (!cue.voice || ["ready", "preparing"].includes(this.states.get(key)?.status ?? "")) {
                continue;
            }
            this.set(key, "preparing");
            try {
                const buffer = cue.clip ? await this.decode(cue.clip) : await speak(speechOf(cue), cue.voiceId || DEFAULT_VOICE);
                this.ready.set(key, { durationMs: buffer.duration * 1000, buffer });
                this.set(key, "ready");
            } catch (error) {
                const isInstallable = !cue.clip && !await isInstalled(cue.voiceId || DEFAULT_VOICE).catch(() => true);
                this.set(key, isInstallable ? "missing" : "failed", error instanceof Error ? error.message : String(error));
            }
        }
    }

    private decode(key: string): Promise<AudioBuffer> {
        const file = this.clipOf(key);
        if (!file) {
            throw new Error("The recording of this cue is missing");
        }
        return decodeClip(file);
    }

    private set(key: string, status: VoiceStatus, error = ""): void {
        this.states.set(key, { status, error });
        this.onChange();
    }
}
