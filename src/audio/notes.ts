/** The piano and the strings of the Rust engine: a few recorded notes that reach the ones between them. */
import { midiOf } from "@/shared/music/pitch.ts";
import { NOTE_TAKES } from "./note-takes.ts";
import { between, type RecordedVoice, type Recording, RECORDING_RATE } from "./recordings.ts";

interface Character {
    level: number;
    /** From this strength on, the hard layer */
    hard: number;
    /** Seconds that the note takes to go quiet after its end */
    release: (midi: number) => number;
    /** How much the strength changes the loudness */
    range: number;
}

const CHARACTERS: Record<"piano" | "strings", Character> = {
    // The highest strings of a piano have no dampers
    piano: { level: 1, hard: 0.6, range: 1.5, release: (midi) => midi >= 89 ? 1.2 : 0.07 + 0.09 * Math.max(0, 60 - midi) / 36 },
    strings: { level: 0.6, hard: 0.7, range: 1.1, release: () => 0.14 },
};

/** Seconds that a loop takes to go from its end to its start */
const CROSS = 0.6;

export class Notes {
    constructor(private name: "piano" | "strings", private recording: Recording, private rate: number) {}

    /** @param wait Seconds until it sounds */
    start(hz: number, velocity: number, wait: number): NoteVoice {
        const { level, hard, range, release } = CHARACTERS[this.name];
        const midi = midiOf(hz);
        const takes = NOTE_TAKES[this.name][velocity < hard ? 0 : 1];
        const take = takes.reduce((best, other) => Math.abs(other[2] - midi) < Math.abs(best[2] - midi) ? other : best);
        return new NoteVoice(this.recording, take, level * Math.min(1.4, (velocity / 0.75) ** range), velocity, Math.max(0, Math.round(wait * this.rate)), release(midi), this.rate);
    }
}

export class NoteVoice implements RecordedVoice {
    private position = 0;
    private fade = 1;
    private loss = 1;
    private readonly base: number;

    constructor(
        private recording: Recording,
        private take: [at: number, length: number, midi: number, loop?: number],
        private level: number,
        readonly velocity: number,
        private wait: number,
        private release: number,
        private rate: number,
    ) {
        this.base = 440 * 2 ** ((take[2] - 69) / 12);
    }

    end(isChoked: boolean): void {
        this.loss = Math.min(this.loss, Math.exp(-1 / ((isChoked ? 0.008 : this.release) * this.rate)));
    }

    render(out: Float32Array, frames: number, gain: number, hz: number): boolean {
        const { recording: { left, right }, take: [at, length, , loop] } = this;
        const step = hz / this.base * RECORDING_RATE / this.rate;
        const scale = gain * this.level / 32768;
        const cross = CROSS * RECORDING_RATE;
        for (let i = 0; i < frames; i++) {
            if (this.wait > 0) {
                this.wait--;
                out[2 * i] = out[2 * i + 1] = 0;
                continue;
            }
            if (loop !== undefined && this.position >= length - 4) this.position -= length - 4 - cross - loop;
            if (this.position >= length || this.fade < 1e-4) {
                out.fill(0, 2 * i, 2 * frames);
                return false;
            }
            const whole = Math.floor(this.position), x = this.position - whole;
            let l = between(left, at + whole, x), r = between(right, at + whole, x);
            // Near the end, the place where the loop starts comes in under it
            const near = loop === undefined ? 0 : (this.position - (length - 4 - cross)) / cross;
            if (near > 0) {
                const from = this.position - (length - 4 - cross - loop!);
                const w = Math.floor(from), y = from - w;
                const [away, back] = [Math.cos(near * Math.PI / 2), Math.sin(near * Math.PI / 2)];
                l = l * away + back * between(left, at + w, y);
                r = r * away + back * between(right, at + w, y);
            }
            const amount = scale * this.fade;
            out[2 * i] = amount * l;
            out[2 * i + 1] = amount * r;
            this.fade *= this.loss;
            this.position += step;
        }
        return true;
    }
}
