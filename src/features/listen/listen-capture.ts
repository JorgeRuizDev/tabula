/// <reference lib="dom" />
/**
 * The microphone or interface of the musician (R44, N10). Its samples go from the audio thread to a worker of this
 * browser and nowhere else. It is only opened when asked, and let go when it stops.
 */
import { type Input, listInputs, missingSupport, openInput } from "../../audio/input.ts";
import { clickClock } from "../player/count-in.ts";
import type { Heard } from "./listen-detect.ts";
import type { ListenMessage, ListenRequest } from "./listen-worker.ts";
import workletUrl from "./listen-worklet.ts?worker&url";

/** Times in milliseconds of the audio clock, as they came in. */
export interface CaptureEvents {
    onHeard(heard: Heard, at: number): void;
    onUntil(at: number, peak: number): void;
    onGap(from: number, to: number): void;
    /** It stopped by itself */
    onLost(): void;
}

export class ListenError extends Error {}
export { type Input, listInputs, missingSupport };

/** What the sound goes out through: the delay depends on it too. */
export async function outputName(): Promise<string> {
    const outputs = (await navigator.mediaDevices.enumerateDevices()).filter(({ kind }) => kind === "audiooutput");
    const main = outputs.find(({ deviceId }) => deviceId === "default") ?? outputs[0];
    return main?.label || "default";
}

const loaded = new WeakMap<BaseAudioContext, Promise<void>>();
let failures = 0;

/** Once per context. The browser remembers a file that failed, so the next try needs another address. */
async function loadWorklet(context: BaseAudioContext): Promise<void> {
    const loading = loaded.get(context) ?? context.audioWorklet.addModule(failures ? `${workletUrl}?try=${failures}` : workletUrl);
    loaded.set(context, loading);
    try {
        await loading;
    } catch (error) {
        if (loaded.get(context) === loading) {
            loaded.delete(context);
            failures++;
        }
        console.error(error);
        throw new ListenError("A part of the app could not be loaded. Check that its server is running and turn Listen on again. If it goes on, reload the page.");
    }
}

export class Capture {
    /** Of the input in use */
    input: Input | null = null;
    channels = 1;
    private stream: MediaStream | null = null;
    private source: MediaStreamAudioSourceNode | null = null;
    private node: AudioWorkletNode | null = null;
    private worker: Worker | null = null;
    /** Answers to an older start are let go */
    private run = 0;
    private rate = 48000;
    private pieces = new Map<number, (samples: Float32Array | null) => void>();
    private lastPiece = 0;

    constructor(private events: CaptureEvents) {}

    get isOn(): boolean {
        return this.node !== null;
    }

    /** @returns Whether it listens. False when it was stopped meanwhile. */
    async start(inputId: string, channel: number): Promise<boolean> {
        this.stop();
        const run = this.run;
        const stream = await openInput(inputId, "turn Listen on again", ListenError);
        const letGo = () => stream.getTracks().forEach((track) => track.stop());
        if (run !== this.run) {
            letGo();
            return false;
        }
        this.stream = stream;
        try {
            await clickClock.ready();
            const context = clickClock.audio;
            if (!context) {
                throw new ListenError("The browser gives no sound to this page.");
            }
            await loadWorklet(context);
            if (run !== this.run) {
                return false;
            }
            const source = context.createMediaStreamSource(stream);
            const node = new AudioWorkletNode(context, "listen", { numberOfInputs: 1, numberOfOutputs: 0, channelCountMode: "max", channelInterpretation: "discrete" });
            const worker = new Worker(new URL("./listen-worker.ts", import.meta.url), { type: "module" });
            const { port1, port2 } = new MessageChannel();
            const msOf = (frame: number) => frame / context.sampleRate * 1000;
            worker.onmessage = ({ data }: MessageEvent<ListenMessage>) => {
                if (worker !== this.worker) {
                    return;
                }
                if (data.type === "piece") {
                    this.pieces.get(data.id)?.(data.samples);
                    this.pieces.delete(data.id);
                } else if (data.type === "heard") {
                    this.events.onHeard(data.heard, msOf(data.heard.frame));
                } else if (data.type === "until") {
                    this.events.onUntil(msOf(data.frame), data.peak);
                } else {
                    this.events.onGap(msOf(data.from), msOf(data.to));
                }
            };
            worker.onerror = () => this.lose();
            worker.postMessage({ port: port1, rate: context.sampleRate }, [port1]);
            node.port.postMessage({ worker: port2, channel }, [port2]);
            source.connect(node);
            [this.source, this.node, this.worker] = [source, node, worker];
            this.rate = context.sampleRate;
            const [track] = stream.getAudioTracks();
            const settings = track.getSettings();
            this.input = { id: settings.deviceId ?? inputId, name: track.label || "Input" };
            this.channels = settings.channelCount ?? 1;
            track.onended = () => this.lose();
            return true;
        } catch (error) {
            this.stop();
            throw error;
        }
    }

    /**
     * What the input heard between two times of the clock, in milliseconds. Null when it is no longer kept, or
     * listening stopped.
     */
    piece(from: number, to: number): Promise<{ samples: Float32Array; rate: number } | null> {
        const worker = this.worker;
        if (!worker) return Promise.resolve(null);
        const id = ++this.lastPiece;
        const rate = this.rate;
        return new Promise((resolve) => {
            this.pieces.set(id, (samples) => resolve(samples && { samples, rate }));
            worker.postMessage({ id, from: Math.round(from / 1000 * rate), to: Math.round(to / 1000 * rate) } satisfies ListenRequest);
        });
    }

    setChannel(channel: number): void {
        this.node?.port.postMessage({ channel });
    }

    stop(): void {
        this.run++;
        for (const track of this.stream?.getTracks() ?? []) {
            track.onended = null;
            track.stop();
        }
        this.source?.disconnect();
        this.node?.port.postMessage({ isOver: true });
        this.worker?.terminate();
        this.pieces.forEach((resolve) => resolve(null));
        this.pieces.clear();
        this.stream =
            this.source =
            this.node =
            this.worker =
            this.input =
                null;
    }

    private lose(): void {
        if (this.isOn) {
            this.stop();
            this.events.onLost();
        }
    }
}
