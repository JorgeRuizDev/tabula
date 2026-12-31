/**
 * What was heard of a video, kept in this browser so that it does not have to be played again: to listen to
 * more, to measure other bars, or to measure again after a change in the tab.
 *
 * The cache stores 16-bit samples, using lossless compression where available.
 */
import { existingCache, hasCaches } from "@/data/cache.ts";
import { clamp } from "@/shared/math.ts";
import type { StereoPiece } from "./listener.ts";

const CACHE = "tabula-heard";
const PREFIX = "/heard/";
/** The cache needs whole addresses */
const ORIGIN = typeof location === "undefined" ? "http://heard.local" : location.origin;

/** Where a piece is, from its address */
interface Stored {
    url: string;
    source: string;
    rate: number;
    time: number;
    seconds: number;
}

const urlOf = (source: string, rate: number, time: number, seconds: number, channels: number) =>
    `${ORIGIN}${PREFIX}${encodeURIComponent(source)}/${rate}/${Math.round(time * 1000)}-${Math.round(seconds * 1000)}-${channels}`;

function read(url: string): Stored | null {
    const match = new URL(url, ORIGIN).pathname.match(/^\/heard\/([^/]+)\/(\d+)\/(\d+)-(\d+)-\d$/);
    return match ? { url, source: decodeURIComponent(match[1]), rate: Number(match[2]), time: Number(match[3]) / 1000, seconds: Number(match[4]) / 1000 } : null;
}

function toBytes(channels: Float32Array[]): ArrayBuffer {
    const out = new Int16Array(channels.length * channels[0].length);
    channels.forEach((data, c) => data.forEach((x, i) => out[c * data.length + i] = Math.round(clamp(x, -1, 1) * 32767)));
    return out.buffer;
}

/** Store differences between consecutive samples, with the high bytes together.
 * Int16 wrapping is reversible, even across a full-scale jump. */
async function encode(buffer: ArrayBuffer): Promise<Response> {
    const raw = () => new Response(buffer, { headers: { "Content-Type": "application/octet-stream" } });
    if (typeof CompressionStream === "undefined" || typeof DecompressionStream === "undefined") return raw();
    const samples = new Int16Array(buffer);
    const delta = new Uint8Array(buffer.byteLength);
    let previous = 0;
    for (let i = 0; i < samples.length; i++) {
        const difference = samples[i] - previous;
        delta[i] = difference >> 8;
        delta[samples.length + i] = difference;
        previous = samples[i];
    }
    const compressed = await new Response(new Blob([delta]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
    if (compressed.byteLength >= buffer.byteLength) return raw();
    return new Response(compressed, { headers: { "X-Heard-Format": "delta-gzip", "X-Heard-Bytes": String(compressed.byteLength) } });
}

async function decode(response: Response): Promise<ArrayBuffer> {
    if (response.headers.get("X-Heard-Format") !== "delta-gzip") return response.arrayBuffer();
    const delta = new Uint8Array(await new Response(response.body!.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
    const samples = new Int16Array(delta.length / 2);
    let previous = 0;
    for (let i = 0; i < samples.length; i++) {
        previous = samples[i] = previous + (delta[i] << 8) + delta[samples.length + i];
    }
    return samples.buffer;
}

function fromBytes(buffer: ArrayBuffer, count: number, first: number, length: number): Float32Array[] {
    const all = new Int16Array(buffer);
    const size = all.length / count;
    return Array.from({ length: count }, (_, c) => {
        const start = c * size + first;
        return Float32Array.from(all.subarray(start, Math.min((c + 1) * size, start + length)), (x) => x / 32767);
    });
}

/** The same as the listener gives: the mix, and both sides when they differ */
function pieceOf(time: number, channels: Float32Array[]): StereoPiece {
    const [left, right] = channels;
    return right ? { time, pcm: left.map((x, i) => (x + right[i]) / 2), sides: channels } : { time, pcm: left, sides: [] };
}

/** The pieces of one recording */
export class HeardStore {
    private constructor(private source: string, private rate: number, private stored: Stored[]) {}

    static async open(source: string, rate: number): Promise<HeardStore> {
        if (!hasCaches()) return new HeardStore(source, rate, []);
        const keys = await (await caches.open(CACHE)).keys();
        return new HeardStore(source, rate, keys.flatMap(({ url }) => read(url) ?? []).filter((item) => item.source === source && item.rate === rate));
    }

    /** Seconds of the recording that are kept */
    get ranges(): { from: number; to: number }[] {
        return this.stored.map(({ time, seconds }) => ({ from: time, to: time + seconds })).sort((a, b) => a.from - b.from);
    }

    has(from: number, seconds: number): boolean {
        return !!this.find(from, seconds);
    }

    private find(from: number, seconds: number): Stored | undefined {
        return this.stored.find(({ time, seconds: length }) => time <= from + 1e-3 && time + length >= from + seconds - 1e-3);
    }

    /** Null when that part was not heard yet */
    async get(from: number, seconds: number): Promise<StereoPiece | null> {
        const stored = this.find(from, seconds);
        if (!stored) return null;
        const response = await (await caches.open(CACHE)).match(stored.url);
        if (!response) {
            this.stored = this.stored.filter((item) => item !== stored);
            return null;
        }
        const count = Number(stored.url.at(-1));
        const first = Math.max(0, Math.round((from - stored.time) * this.rate));
        const channels = fromBytes(await decode(response), count, first, Math.round(seconds * this.rate));
        return pieceOf(from, channels);
    }

    /** It is not an error if the browser has no room: it is only heard again next time. */
    async put({ time, pcm, sides }: StereoPiece): Promise<void> {
        if (!hasCaches() || !pcm.length) return;
        const channels = sides.length ? sides : [pcm];
        const seconds = pcm.length / this.rate;
        if (this.has(time, seconds)) return;
        const url = urlOf(this.source, this.rate, time, seconds, channels.length);
        try {
            // The caller can transfer the PCM to the worker as soon as put yields.
            const bytes = toBytes(channels);
            const cache = await caches.open(CACHE);
            await cache.put(url, await encode(bytes));
            if (!this.stored.some((item) => item.url === url)) this.stored.push(read(url)!);
        } catch (error) {
            console.warn("What was heard is not kept", error);
        }
    }
}

export async function heardBytes(): Promise<number> {
    const cache = await existingCache(CACHE);
    if (!cache) return 0;
    let total = 0;
    for (const { url } of await cache.keys()) {
        const stored = read(url);
        if (!stored) continue;
        const response = await cache.match(url);
        if (!response) continue;
        total += Number(response.headers.get("X-Heard-Bytes")) || Math.round(stored.seconds * stored.rate) * Number(url.at(-1)) * 2;
        await response.body?.cancel();
    }
    return total;
}

export async function clearHeard(): Promise<void> {
    if (hasCaches()) await caches.delete(CACHE);
}
