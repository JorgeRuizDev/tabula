/// <reference lib="webworker" />
/**
 * Takes the samples of the microphone out of the audio thread, with their time. Nothing is analyzed here.
 * They go straight to the worker that listens, so a busy page loses none.
 */
declare const currentFrame: number;
declare function registerProcessor(name: string, processor: unknown): void;
declare class AudioWorkletProcessor {
    readonly port: MessagePort;
}

export interface Block {
    /** Of the first sample, on the clock of the audio context */
    frame: number;
    samples: Float32Array;
}

/** About 10 ms */
const SIZE = 512;
/** Blocks on their way, about 2 s. Beyond that the worker does not keep up, and they are lost. */
const MOST_WAITING = 200;

registerProcessor(
    "listen",
    class extends AudioWorkletProcessor {
        private worker: MessagePort | null = null;
        private channel = 0;
        private block = new Float32Array(SIZE);
        private filled = 0;
        private waiting = 0;
        private isOver = false;

        constructor() {
            super();
            this.port.onmessage = ({ data }) => {
                if (data.worker) {
                    const worker = this.worker = data.worker as MessagePort;
                    worker.onmessage = () => this.waiting--;
                }
                this.channel = data.channel ?? this.channel;
                this.isOver = data.isOver ?? this.isOver;
            };
        }

        process([input]: Float32Array[][]): boolean {
            // Without a channel the device sends nothing: that is a gap, not silence
            const samples = input[Math.min(this.channel, input.length - 1)];
            if (!samples) {
                this.filled = 0;
                return !this.isOver;
            }
            this.block.set(samples, this.filled);
            this.filled += samples.length;
            if (this.filled >= SIZE) {
                this.filled = 0;
                if (this.worker && this.waiting < MOST_WAITING) {
                    this.waiting++;
                    const block: Block = { frame: currentFrame + samples.length - SIZE, samples: this.block };
                    this.worker.postMessage(block, [this.block.buffer]);
                    this.block = new Float32Array(SIZE);
                }
            }
            return !this.isOver;
        }
    },
);
