/** Connects the page with `synth-worker.ts`. */
import { articulationsMessage, collectArticulations } from "./articulations.ts";
import { readRecording, RECORDING_RATE, type RecordingMessage, type RecordingName, recordingOf } from "./recordings.ts";
import type { EngineMessage, Impulse, StrokesMessage, Tone } from "./hybrid.ts";
import type { TrackMix } from "./mixer.ts";
import type { MetronomeClick } from "./metronome.ts";
import type { ClicksMessage } from "./synth-metronome.ts";
import { pickedScore } from "./strokes.ts";
import type { StrumBook } from "../features/strum/strum.ts";
import type { MixMessage } from "./track-bus.ts";

// deno-lint-ignore no-explicit-any
type AlphaTab = any;

/** Make alphaTab start its workers from our file. Call it before creating the player. */
export function useSynthWorker(alphaTab: AlphaTab): void {
    // alphaTab does `new Environment.alphaTabWorker(url, options)`
    const create = function () {
        return new Worker(new URL("./synth-worker.ts", import.meta.url), { type: "module" });
    };
    Object.defineProperty(alphaTab.Environment, "alphaTabWorker", { configurable: true, get: () => create });
    collectArticulations(alphaTab);
}

/** Palm mutes, harmonics and the like of the MIDI just made. alphaTab sends the MIDI after this. */
export function sendArticulations(api: AlphaTab): void {
    api.player?.instance?.worker?.postMessage(articulationsMessage());
}

/** Does nothing with a recording or a video, which have no tracks. */
export function sendMix(api: AlphaTab, tracks: TrackMix[]): void {
    const message: MixMessage = { cmd: "tabula.setMix", tracks };
    api.player?.instance?.worker?.postMessage(message);
}

/** The clicks of the metronome with the synthesizer, in the ticks of the score. */
export function sendClicks(api: AlphaTab, clicks: MetronomeClick[]): void {
    const message: ClicksMessage = { cmd: "tabula.setClicks", clicks };
    api.player?.instance?.worker?.postMessage(message);
}

/** The strumming patterns have changed, and the strings follow them. */
export function sendStrokes(api: AlphaTab, book: StrumBook): void {
    const { events, strokes } = pickedScore(book);
    const message: StrokesMessage = { cmd: "tabula.strokes", events, strokes };
    api.player?.instance?.worker?.postMessage(message);
}

let guitar: Promise<WebAssembly.Module> | undefined;
const revisions = new WeakMap<Worker, number>();
const sent = new WeakMap<Worker, Set<RecordingName>>();

const recordingUrls: Record<RecordingName, () => URL> = {
    drums: () => new URL("./drum-kit.mp3", import.meta.url),
    piano: () => new URL("./piano.mp3", import.meta.url),
    strings: () => new URL("./strings.mp3", import.meta.url),
};

/** A recorded instrument, once for each worker. Without it, the engine makes up its sound. */
async function sendRecording(worker: Worker, name: RecordingName): Promise<void> {
    const names = sent.get(worker) ?? new Set();
    sent.set(worker, names);
    if (names.has(name)) return;
    names.add(name);
    try {
        const response = await fetch(recordingUrls[name]());
        if (!response.ok) throw Error("Cannot load the recording");
        const audio = await new OfflineAudioContext(2, 1, RECORDING_RATE).decodeAudioData(await response.arrayBuffer());
        const recording = readRecording(audio.getChannelData(0), audio.getChannelData(1));
        const message: RecordingMessage = { cmd: "tabula.recording", name, recording };
        worker.postMessage(message, [recording.left.buffer, recording.right.buffer]);
    } catch {
        names.delete(name);
    }
}

/** The recordings that the tracks of a score need */
function recordingsFor(tracks: AlphaTab[], forced: number[]): Set<RecordingName> {
    const names = new Set<RecordingName>();
    for (const track of tracks) {
        if (forced.includes(track.index)) continue;
        const name = track.staves.some((staff: AlphaTab) => staff.isPercussion) ? "drums" : recordingOf(track.playbackInfo.program);
        if (name) names.add(name);
    }
    return names;
}

/** Never fetch WASM in the original player or when all eligible tracks are excluded. */
export async function sendEngine(api: AlphaTab, enabled: boolean, forced: number[], tones: Record<number, Tone | undefined>, impulses: Record<number, Impulse>, ensemble = false, book?: StrumBook) {
    const worker: Worker | undefined = api.player?.instance?.worker;
    if (!worker) return;
    const revision = (revisions.get(worker) ?? 0) + 1;
    revisions.set(worker, revision);
    const msg: EngineMessage = { cmd: "tabula.engine", enabled, ensemble, forced: [...forced], tones: JSON.parse(JSON.stringify(tones)) };
    const score = pickedScore(book);
    const eligible = ensemble ? api.score?.tracks.some((track: { index: number }) => !forced.includes(track.index)) : score.tracks.some((t) => !forced.includes(t));
    if (!enabled || !eligible) {
        worker.postMessage(msg);
        return;
    }
    worker.postMessage({ ...msg, error: "SoundFont · loading Rust" });
    if (ensemble) { for (const name of recordingsFor(api.score?.tracks ?? [], forced)) sendRecording(worker, name); }
    try {
        guitar ??= fetch(new URL("./wasm/tabula_audio.wasm", import.meta.url)).then(async (response) => {
            if (!response.ok) throw Error("Cannot load guitar");
            return WebAssembly.compile(await response.arrayBuffer());
        });
        const module = await guitar;
        if (revisions.get(worker) === revision) worker.postMessage({ ...msg, module, score, impulses: { ...impulses }, tones: JSON.parse(JSON.stringify(tones)) });
    } catch {
        guitar = undefined;
        if (revisions.get(worker) === revision) worker.postMessage({ ...msg, error: "SoundFont · Rust unavailable" });
    }
}
