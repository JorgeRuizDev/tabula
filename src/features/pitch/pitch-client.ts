/** Runs the pitch analyzer out of the page, so that the video and the score go on. */
import type { Event, FoundBeat, Note, Piece, Report } from "./pitch.ts";
import type { PitchRequest } from "./pitch-worker.ts";

type Request = PitchRequest extends infer R ? R extends PitchRequest ? Omit<R, "id"> : never : never;

export class PitchClient {
    private worker = new Worker(new URL("./pitch-worker.ts", import.meta.url), { type: "module" });
    private waiting = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
    private last = 0;

    constructor() {
        this.worker.onmessage = ({ data }) => {
            const pending = this.waiting.get(data.id);
            if (!pending) return;
            const { resolve, reject } = pending;
            this.waiting.delete(data.id);
            if (data.error) reject(new Error(data.error));
            else resolve(data.result);
        };
        this.worker.onerror = () => this.fail("The analyzer could not start.");
    }

    /** With the tuning of the recording in cents over the tab, NaN if it is not known */
    findBeats(pieces: Piece[], sampleRate: number, events: Event[], beats: number[]): Promise<{ tuning: number; beats: FoundBeat[] }> {
        return this.ask({ cmd: "sync", pieces: pieces.map(({ time, pcm }) => ({ time, pcm })), sampleRate, events, beats }) as Promise<{ tuning: number; beats: FoundBeat[] }>;
    }

    analyze(pcm: Float32Array[], sampleRate: number, notes: Note[], groups: number[], tuning: number): Promise<{ reports: Report[]; shifts: number[] }> {
        return this.ask({ cmd: "analyze", pcm, sampleRate, notes, groups, tuning }) as Promise<{ reports: Report[]; shifts: number[] }>;
    }

    /** Notes whose attack is known, in one channel */
    measureNotes(pcm: Float32Array, sampleRate: number, notes: Note[], tuning: number): Promise<Report[]> {
        return this.ask({ cmd: "notes", pcm, sampleRate, notes, tuning }) as Promise<Report[]>;
    }

    close(): void {
        this.worker.terminate();
        this.fail("Listening was stopped.");
    }

    private fail(text: string): void {
        for (const { reject } of this.waiting.values()) reject(new Error(text));
        this.waiting.clear();
    }

    private ask(request: Request): Promise<unknown> {
        const id = ++this.last;
        return new Promise((resolve, reject) => {
            this.waiting.set(id, { resolve, reject });
            try {
                this.worker.postMessage(
                    { ...request, id },
                    request.cmd === "analyze" ? request.pcm.map((channel) => channel.buffer as ArrayBuffer) : request.cmd === "notes" ? [request.pcm.buffer as ArrayBuffer] : [],
                );
            } catch (error) {
                this.waiting.delete(id);
                reject(error);
            }
        });
    }
}
