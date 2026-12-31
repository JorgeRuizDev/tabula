/** Recorded instruments of the Rust engine. See `audio-engine/recording.ts`. */
import { clamp } from "@/shared/math.ts";
export const RECORDING_RATE = 44100;

export type RecordingName = "drums" | "piano" | "strings";

export interface RecordingMessage {
    cmd: "tabula.recording";
    name: RecordingName;
    recording: Recording;
}

/** A decoded file, from its first click on */
export interface Recording {
    left: Int16Array;
    right: Int16Array;
}

/** A note or a blow that is sounding */
export interface RecordedVoice {
    readonly velocity: number;
    /** The score ends it, or something chokes it */
    end(isChoked: boolean): void;
    /** Fills a stereo block. False once it is over. */
    render(out: Float32Array, frames: number, gain: number, hz: number): boolean;
}

/** The click before the first sound tells how much silence the decoder has added. */
export function readRecording(left: Float32Array, right: Float32Array): Recording {
    const start = left.findIndex((x) => Math.abs(x) > 0.3);
    if (start < 0 || start > RECORDING_RATE) throw Error("Unknown recording");
    const pack = (side: Float32Array) => Int16Array.from(side.subarray(start), (x) => 32767 * clamp(x, -1, 1));
    return { left: pack(left), right: pack(right) };
}

/** Smooth curve through four samples */
export function between(y: Int16Array, i: number, x: number): number {
    if (x === 0) return y[i] ?? 0;
    const a = y[i - 1] ?? 0, b = y[i] ?? 0, c = y[i + 1] ?? 0, d = y[i + 2] ?? 0;
    return b + 0.5 * x * (c - a + x * (2 * a - 5 * b + 4 * c - d + x * (3 * (b - c) + d - a)));
}

/** The recording that plays each General MIDI program, if any */
export function recordingOf(program: number): "piano" | "strings" | undefined {
    if (program >= 0 && program <= 2) return "piano";
    if (program === 48 || program === 49) return "strings";
}
