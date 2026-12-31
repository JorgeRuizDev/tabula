/// <reference lib="webworker" />
import { type Event, type Note, type Piece, sync } from "./pitch.ts";
import { Measurer } from "./pitch-measure.ts";
import { measurePhrase } from "./pitch-phrase.ts";
import wasmUrl from "../../audio/wasm/pitch_analyzer.wasm?url";

export type PitchRequest =
    | { id: number; cmd: "sync"; pieces: Piece[]; sampleRate: number; events: Event[]; beats: number[] }
    | { id: number; cmd: "analyze"; pcm: Float32Array[]; sampleRate: number; notes: Note[]; tuning: number; groups: number[] }
    /** Notes whose attack is known already, as while listening: without looking for where they start */
    | { id: number; cmd: "notes"; pcm: Float32Array; sampleRate: number; notes: Note[]; tuning: number };

let module: Promise<WebAssembly.Module> | undefined;

self.onmessage = async ({ data }: MessageEvent<PitchRequest>) => {
    try {
        let result;
        if (data.cmd === "notes") {
            const reports = new Measurer(data.pcm, data.sampleRate).analyze(data.notes, data.tuning, true).notes;
            self.postMessage({ id: data.id, result: reports }, reports.map(({ curve }) => curve.buffer as ArrayBuffer));
            return;
        }
        if (data.cmd === "sync") {
            module ??= fetch(wasmUrl).then(async (response) => WebAssembly.compile(await response.arrayBuffer()));
            result = await sync(await module, data.pieces, data.sampleRate, data.events, data.beats);
        } else {
            const measured = await measurePhrase(data.pcm, data.sampleRate, data.notes, data.groups, data.tuning);
            self.postMessage({ id: data.id, result: measured }, measured.reports.map(({ curve }) => curve.buffer as ArrayBuffer));
            return;
        }
        self.postMessage({ id: data.id, result });
    } catch (error) {
        module = undefined;
        self.postMessage({ id: data.id, error: (error as Error).message });
    }
};
