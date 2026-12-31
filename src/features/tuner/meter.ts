/// <reference lib="dom" />
/**
 * Hears the microphone or interface while the tuner is open, and nothing else. Nothing is kept or sent:
 * each reading is a window of the last samples, and it is forgotten after its note was read.
 */
import { openInput } from "../../audio/input.ts";
import { readPitch } from "../listen/listen-detect.ts";

export { Steady } from "./steady.ts";

export { listInputs, missingSupport } from "../../audio/input.ts";

/** Two cycles of a low B of a bass need about 65 ms */
const WINDOW_S = 0.085;
/** Quieter than this, nothing is played: about -50 dB */
const MIN_RMS = 0.003;

export interface Reading {
    hz: number;
    /** 0 to 1 */
    level: number;
}

export class TunerError extends Error {}

/** The input as long as the tuner is open */
export class Meter {
    channels = 1;
    inputName = "";
    private context: AudioContext | null = null;
    private stream: MediaStream | null = null;
    private splitter: ChannelSplitterNode | null = null;
    private analyser: AnalyserNode | null = null;
    private source: MediaStreamAudioSourceNode | null = null;
    private samples = new Float32Array(0);
    private run = 0;

    get isOn(): boolean {
        return this.analyser !== null;
    }

    /** @returns False when it was stopped meanwhile */
    async start(inputId: string, channel: number, onLost: () => void): Promise<boolean> {
        this.stop();
        const run = this.run;
        const stream = await openInput(inputId, "try again", TunerError);
        if (run !== this.run) {
            stream.getTracks().forEach((track) => track.stop());
            return false;
        }
        const context = new AudioContext({ latencyHint: "interactive" });
        const source = context.createMediaStreamSource(stream);
        const [track] = stream.getAudioTracks();
        const settings = track.getSettings();
        this.channels = settings.channelCount ?? 1;
        this.inputName = track.label || "Input";
        const splitter = context.createChannelSplitter(2);
        const analyser = context.createAnalyser();
        analyser.fftSize = 2 ** Math.ceil(Math.log2(context.sampleRate * WINDOW_S));
        analyser.smoothingTimeConstant = 0;
        source.connect(splitter);
        [this.context, this.stream, this.source, this.splitter, this.analyser] = [context, stream, source, splitter, analyser];
        this.samples = new Float32Array(analyser.fftSize);
        this.setChannel(channel);
        track.onended = () => {
            if (this.isOn) {
                this.stop();
                onLost();
            }
        };
        // Some browsers start it paused, until a click
        await context.resume().catch(() => {});
        return true;
    }

    setChannel(channel: number): void {
        if (!this.splitter || !this.analyser) {
            return;
        }
        this.splitter.disconnect();
        this.splitter.connect(this.analyser, Math.min(channel, this.channels - 1));
    }

    /** The note of the last moment, null when nothing clear is played */
    read(): Reading | null {
        if (!this.analyser || !this.context) {
            return null;
        }
        this.analyser.getFloatTimeDomainData(this.samples);
        let energy = 0;
        for (const sample of this.samples) {
            energy += sample * sample;
        }
        const rms = Math.sqrt(energy / this.samples.length);
        if (rms < MIN_RMS) {
            return null;
        }
        const pitch = readPitch(this.samples, this.context.sampleRate);
        return pitch ? { hz: pitch.hz, level: Math.min(1, rms * 8) } : null;
    }

    stop(): void {
        this.run++;
        for (const track of this.stream?.getTracks() ?? []) {
            track.onended = null;
            track.stop();
        }
        this.source?.disconnect();
        this.splitter?.disconnect();
        this.context?.close().catch(() => {});
        this.context =
            this.stream =
            this.source =
            this.splitter =
            this.analyser =
                null;
    }
}
