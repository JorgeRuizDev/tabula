/**
 * Hears pieces of a file or of the video of this tab, only when the musician asks for it.
 *
 * YouTube gives no sound to the page, so it is captured from the tab as it plays, at normal speed: only the
 * pieces that are needed, in memory, and nothing of it is kept or sent.
 */
import { clamp } from "@/shared/math.ts";
import type { Piece } from "../pitch/pitch.ts";
import type { Listener } from "./auto-sync.ts";
import type { MediaReading } from "../../audio/media-click.ts";

/** A piece in stereo, because an instrument can be on one side */
export interface StereoPiece extends Piece {
    /** Left and right, when they are not the same */
    sides: Float32Array[];
}

export class ListenError extends Error {}

/** Seconds of the piece heard until now, as the video plays it */
export type OnHeard = (seconds: number) => void;

/** Something that can be heard by parts, in stereo */
export type Ear = Listener & { listen(from: number, seconds: number, onHeard?: OnHeard): Promise<StereoPiece>; close?(): void };

/** Time for the video to settle before a piece */
const LEAD_S = 0.8;
const TAIL_S = 0.3;
const START_TIMEOUT_MS = 15_000;
/** Positions that do not agree by more than this are a jump or a wait */
const MAX_JUMP_MS = 120;
const ATTEMPTS = 3;
/** Sound that is missing in the middle of a piece */
const MAX_GAP_MS = 40;
/** The last part of a video can be missing by this much */
const MISSING_S = 0.5;
/** Quieter than this, there is no sound */
const SILENCE = 1e-5;

function mix(channels: Float32Array[]): Float32Array {
    const [left, right] = channels;
    return right ? left.map((x, i) => (x + right[i]) / 2) : left;
}

function piece(time: number, channels: Float32Array[]): StereoPiece {
    const [left, right] = channels;
    const isStereo = !!right && left.some((x, i) => Math.abs(x - right[i]) > 1e-3);
    return { time, pcm: isStereo ? mix(channels) : left, sides: isStereo ? channels : [] };
}

/** A file is all there: nothing has to be played. */
export async function hearFile(url: string, sampleRate: number): Promise<Ear> {
    const bytes = await (await fetch(url, { credentials: "include" })).arrayBuffer();
    const audio = await new OfflineAudioContext(1, 1, sampleRate).decodeAudioData(bytes);
    const channels = Array.from({ length: Math.min(2, audio.numberOfChannels) }, (_, i) => audio.getChannelData(i));
    return {
        duration: audio.duration,
        listen: (from, seconds) => Promise.resolve(piece(from, channels.map((data) => data.slice(Math.round(from * sampleRate), Math.round((from + seconds) * sampleRate))))),
    };
}

/** What is needed of the video */
export interface Playable {
    /** In seconds */
    duration(): number;
    read(): MediaReading;
    /** At normal speed and with sound */
    playFrom(ms: number): void;
    pause(): void;
}

/** Sound as the browser captured it, with the time in microseconds. Only Chromium has it, and only there a tab can be heard. */
interface AudioData {
    timestamp: number;
    sampleRate: number;
    numberOfFrames: number;
    numberOfChannels: number;
    copyTo(target: Float32Array, options: { planeIndex: number; format: "f32-planar" }): void;
    close(): void;
}

declare global {
    interface Window {
        MediaStreamTrackProcessor?: new (options: { track: MediaStreamTrack }) => { readable: ReadableStream<AudioData> };
    }
}

/** Some milliseconds of sound */
interface Chunk {
    /** When it was captured, and when it arrived, in milliseconds */
    time: number;
    arrival: number;
    rate: number;
    channels: Float32Array[];
}

const middle = (values: number[], part = 0.5) => values.sort((a, b) => a - b)[Math.floor(values.length * part)];

/**
 * Joins what was captured.
 *
 * It is not recorded with an AudioContext: that one adds a delay that is not known and that changes, of about 100 ms.
 * @returns When it starts, as performance.now() tells it. Null if something is missing in the middle.
 */
export function joinChunks(chunks: Chunk[]): { start: number; rate: number; channels: Float32Array[] } | null {
    if (!chunks.length) return null;
    const { rate } = chunks[0];
    const length = (samples: number) => (samples / rate) * 1000;
    const starts: number[] = [];
    let size = 0;
    for (const { time, channels } of chunks) {
        starts.push(time - length(size));
        size += channels[0].length;
    }
    const start = middle([...starts]);
    if (starts.some((at) => Math.abs(at - start) > MAX_GAP_MS)) return null;
    const joined = chunks[0].channels.map((_, c) => {
        const all = new Float32Array(size);
        let at = 0;
        for (const { channels } of chunks) {
            all.set(channels[c], at);
            at += channels[c].length;
        }
        return all;
    });
    // Both clocks start at another moment. A chunk arrives as soon as it ends, and now and then a bit later or before.
    const shift = middle(chunks.map(({ time, arrival, channels }) => arrival - time - length(channels[0].length)), 0.1);
    return { start: start + shift, rate, channels: joined };
}

async function resample(channels: Float32Array[], from: number, to: number): Promise<Float32Array[]> {
    if (from === to || !channels[0].length) return channels;
    const context = new OfflineAudioContext(channels.length, Math.round((channels[0].length * to) / from), to);
    const buffer = context.createBuffer(channels.length, channels[0].length, from);
    channels.forEach((data, c) => buffer.getChannelData(c).set(data));
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    source.start();
    const result = await context.startRendering();
    return channels.map((_, c) => result.getChannelData(c));
}

/**
 * Relation between two clocks when the readings are late: the early ones are the best. Not the first of all,
 * because a video can go a bit ahead of itself when it starts.
 * Readings that do not agree start over.
 */
export class Origin {
    private values: number[] = [];
    restarts = 0;

    add(value: number): void {
        if (this.values.length && Math.abs(value - this.value!) > MAX_JUMP_MS) {
            this.values = [];
            this.restarts++;
        }
        this.values.push(value);
    }

    get value(): number | null {
        return this.values.length ? middle([...this.values], 0.1) : null;
    }
}

export class TabListener implements Listener {
    private chunks: Chunk[] = [];
    private isRecording = false;
    private isClosed = false;

    static get isSupported(): boolean {
        return !!navigator.mediaDevices?.getDisplayMedia && !!window.MediaStreamTrackProcessor;
    }

    /** Asks for the sound of this tab. It needs a click right before. */
    static async open(video: Playable, sampleRate: number): Promise<TabListener> {
        if (!TabListener.isSupported) {
            throw new ListenError("This browser cannot listen to a tab. Use Chrome or Edge on a computer.");
        }
        let stream: MediaStream;
        try {
            stream = await navigator.mediaDevices.getDisplayMedia({
                video: { displaySurface: "browser", frameRate: 1 },
                // Speech filters would change the pitch and the level
                audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, suppressLocalAudioPlayback: false },
                preferCurrentTab: true,
                selfBrowserSurface: "include",
                surfaceSwitching: "exclude",
                systemAudio: "exclude",
            } as DisplayMediaStreamOptions);
        } catch (error) {
            throw new ListenError((error as Error).name === "NotAllowedError" ? "Listening was not allowed." : `The tab cannot be heard: ${(error as Error).message}`);
        }
        if (!stream.getAudioTracks().length) {
            stream.getTracks().forEach((track) => track.stop());
            throw new ListenError("The tab was shared without its sound. Choose this tab and turn on “Also share tab audio”.");
        }
        return new TabListener(video, stream, sampleRate);
    }

    private constructor(private video: Playable, private stream: MediaStream, private sampleRate: number) {
        const [track] = stream.getAudioTracks();
        track.addEventListener("ended", () => this.close());
        void this.read(new window.MediaStreamTrackProcessor!({ track }).readable.getReader());
    }

    private async read(reader: ReadableStreamDefaultReader<AudioData>): Promise<void> {
        while (true) {
            const { value, done } = await reader.read();
            if (done) return;
            const arrival = performance.now();
            if (this.isRecording) {
                const channels = Array.from({ length: Math.min(2, value.numberOfChannels) }, (_, planeIndex) => {
                    const data = new Float32Array(value.numberOfFrames);
                    value.copyTo(data, { planeIndex, format: "f32-planar" });
                    return data;
                });
                this.chunks.push({ time: value.timestamp / 1000, arrival, rate: value.sampleRate, channels });
            }
            value.close();
        }
    }

    get duration(): number {
        return this.video.duration();
    }

    close(): void {
        if (this.isClosed) return;
        this.isClosed = true;
        this.isRecording = false;
        this.chunks = [];
        this.stream.getTracks().forEach((track) => track.stop());
    }

    /** @throws If it was closed, or the video does not play */
    async listen(from: number, seconds: number, onHeard: OnHeard = () => {}): Promise<StereoPiece> {
        try {
            for (let i = 0; i < ATTEMPTS; i++) {
                const found = await this.record(from, seconds, onHeard);
                if (found) {
                    if (found.pcm.every((x) => Math.abs(x) < SILENCE)) {
                        throw new ListenError("No sound arrives. Check that the video is not muted and that you shared this tab with its audio.");
                    }
                    return found;
                }
            }
            throw new ListenError("The video keeps stopping to load. Try again later.");
        } finally {
            this.isRecording = false;
            this.chunks = [];
            this.video.pause();
        }
    }

    /** Null when the video did not play the piece in one go. */
    private async record(from: number, seconds: number, onHeard: OnHeard): Promise<StereoPiece | null> {
        this.chunks = [];
        this.isRecording = true;
        const origin = new Origin();
        const end = (from + seconds + TAIL_S) * 1000;
        const begin = performance.now();
        const startMs = Math.max(0, from - LEAD_S) * 1000;
        this.video.playFrom(startMs);
        let lastMs = -1;
        while (true) {
            await new Promise((resolve) => setTimeout(resolve, 20));
            if (this.isClosed) throw new ListenError("Listening was stopped.");
            const now = performance.now();
            const { ms, state } = this.video.read();
            // Right after a jump it can still tell where it was
            if (state === "playing" && ms !== lastMs && ms >= startMs - 500 && ms <= startMs + now - begin + 500) {
                origin.add(now - ms);
                lastMs = ms;
            }
            const position = origin.value === null ? -1 : now - origin.value;
            if (position >= 0) onHeard(clamp(position / 1000 - from, 0, seconds));
            if (state === "stopped" && origin.value !== null) break;
            if (position >= end) break;
            if (now - begin > START_TIMEOUT_MS + (seconds + LEAD_S) * 1000) throw new ListenError("The video does not play. Press play in the video once, and try again.");
        }
        // What was heard before a wait is not where it seems
        if (origin.value === null || origin.restarts) return null;
        // The last sounds are still on their way
        await new Promise((resolve) => setTimeout(resolve, 250));
        const heard = joinChunks(this.chunks);
        if (!heard) return null;
        const { start, rate } = heard;
        const first = Math.round(((from * 1000 + origin.value - start) / 1000) * rate);
        const size = heard.channels[0].length;
        const available = Math.min(seconds, this.duration - from);
        if (first < -MAX_GAP_MS * rate / 1000 || size - first < (available - MISSING_S) * rate) return null;
        const channels = heard.channels.map((data) => data.slice(Math.max(0, first), Math.max(0, first) + Math.round(seconds * rate)));
        return piece(from, await resample(channels, rate, this.sampleRate));
    }
}
