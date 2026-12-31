/// <reference lib="webworker" />
/**
 * Listens to the blocks of the microphone outside of the page. The samples end here: only what was heard goes on,
 * and the piece of a note when its bend or vibrato is judged.
 */
import { Detector, type Heard } from "./listen-detect.ts";
import type { Block } from "./listen-worklet.ts";

export type ListenMessage =
    | { type: "heard"; heard: Heard }
    /** Everything before this frame is analyzed */
    | { type: "until"; frame: number; peak: number }
    /** Samples that never came */
    | { type: "gap"; from: number; to: number }
    /** The samples asked for, null where they are no longer kept */
    | { type: "piece"; id: number; samples: Float32Array | null };

export type ListenRequest =
    | { port: MessagePort; rate: number }
    /** Frames, the last one not included */
    | { id: number; from: number; to: number };

/** The last seconds are kept */
const KEPT_S = 12;

/** The level is told this often, in blocks */
const TELL_EVERY = 4;

const tell = (message: ListenMessage) => self.postMessage(message);

let ring = new Float32Array(0);
/** The frame after the last one kept */
let end = 0;

function keep(samples: Float32Array, frame: number): void {
    for (let i = 0; i < samples.length; i++) {
        ring[(frame + i) % ring.length] = samples[i];
    }
    end = frame + samples.length;
}

function piece(from: number, to: number): Float32Array | null {
    if (from < end - ring.length || to > end || to <= from) return null;
    const samples = new Float32Array(to - from);
    for (let i = 0; i < samples.length; i++) {
        samples[i] = ring[(from + i) % ring.length];
    }
    return samples;
}

self.onmessage = ({ data }: MessageEvent<ListenRequest>) => {
    if ("id" in data) {
        const samples = piece(data.from, Math.min(data.to, end));
        self.postMessage({ type: "piece", id: data.id, samples } satisfies ListenMessage, samples ? [samples.buffer] : []);
        return;
    }
    const { port, rate } = data;
    ring = new Float32Array(Math.round(rate * KEPT_S));
    const detector = new Detector(rate, (heard) => tell({ type: "heard", heard }));
    let next: number | null = null;
    let peak = 0;
    let count = 0;
    port.onmessage = ({ data: { frame, samples } }: MessageEvent<Block>) => {
        port.postMessage(null);
        if (next !== null && frame !== next) {
            tell({ type: "gap", from: next, to: frame });
        }
        next = frame + samples.length;
        keep(samples, frame);
        detector.push(samples, frame);
        for (const sample of samples) {
            peak = Math.max(peak, Math.abs(sample));
        }
        if (++count % TELL_EVERY === 0) {
            tell({ type: "until", frame: next, peak });
            peak = 0;
        }
    };
};
