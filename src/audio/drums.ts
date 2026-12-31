/** Drums of the Rust engine: blows of a real kit, placed as in front of it. See `audio-engine/pack-drums.ts`. */
import { KIT_TAKES } from "./drum-kit.ts";
import { between, type RecordedVoice, type Recording, RECORDING_RATE as KIT_RATE } from "./recordings.ts";

interface Blow {
    piece: string;
    level: number;
    /** How much faster it is played */
    speed?: number;
    /** Seconds until it is quiet, when it has to be shorter than the recording */
    seconds?: number;
}

const KEYS: Record<number, Blow> = {
    35: { piece: "kick", level: 0.8, speed: 0.96 },
    36: { piece: "kick", level: 0.8 },
    37: { piece: "stick", level: 0.4 },
    38: { piece: "snare", level: 0.43 },
    40: { piece: "snare", level: 0.45, speed: 1.03 },
    41: { piece: "tom4", level: 0.62, speed: 0.92 },
    43: { piece: "tom4", level: 0.62 },
    45: { piece: "tom3", level: 0.6 },
    47: { piece: "tom2", level: 0.6 },
    48: { piece: "tom1", level: 0.57 },
    50: { piece: "tom1", level: 0.57, speed: 1.12 },
    42: { piece: "closed", level: 0.2 },
    // With the foot, the two cymbals only touch
    44: { piece: "closed", level: 0.12, speed: 0.94, seconds: 0.12 },
    46: { piece: "open", level: 0.23 },
    49: { piece: "crash1", level: 0.36 },
    57: { piece: "crash2", level: 0.36 },
    55: { piece: "crash1", level: 0.26, speed: 1.45, seconds: 0.9 },
    52: { piece: "china", level: 0.32 },
    51: { piece: "ride", level: 0.21 },
    59: { piece: "ride", level: 0.21, speed: 1.05 },
    53: { piece: "bell", level: 0.23 },
};

/** Kits of the sound font that are not a drum kit played with sticks */
const OTHERS = new Set([24, 25, 40, 48]);
const HATS = new Set([42, 44, 46]);
const OPEN_HAT = 46;

export class DrumKit {
    /** The open hi-hat of each track, until the pedal closes it */
    private open = new Map<number, KitVoice>();

    constructor(private recording: Recording, readonly rate: number) {}

    plays(program: number, key: number): boolean {
        return key in KEYS && !OTHERS.has(program);
    }

    /** @param wait Seconds until it sounds */
    start(track: number, key: number, velocity: number, tick: number, wait: number): KitVoice {
        const { piece, level, speed = 1, seconds } = KEYS[key];
        const layers = KIT_TAKES[piece];
        // The loudness that Guitar Pro writes by default is a firm blow
        const layer = layers.length === 3 ? velocity < 0.5 ? 0 : velocity < 0.7 ? 1 : 2 : layers.length === 2 && velocity >= 0.6 ? 1 : 0;
        const takes = layers[layer];
        // Another take each time, and the same one again when a bar is repeated
        const turn = Math.round(Math.max(0, tick) / 120);
        const [at, length] = takes[(turn + (turn >> 2) + (turn >> 4)) % takes.length];
        const { left, right } = this.recording;
        const end = seconds ? Math.min(length, seconds * KIT_RATE * speed) : length;
        const voice = new KitVoice(
            left,
            right,
            at,
            end,
            speed * KIT_RATE / this.rate,
            level * Math.min(1.25, (velocity / 0.75) ** 1.4),
            velocity,
            Math.max(0, Math.round(wait * this.rate)),
            this.rate,
        );
        if (HATS.has(key)) {
            this.open.get(track)?.end(true);
            this.open.delete(track);
            if (key === OPEN_HAT) this.open.set(track, voice);
        }
        return voice;
    }
}

/** One blow. It sounds until its end, whatever the length of the note. */
export class KitVoice implements RecordedVoice {
    private position = 0;
    private fade = 1;
    private isChoked = false;

    constructor(
        private left: Int16Array,
        private right: Int16Array,
        private at: number,
        private length: number,
        private step: number,
        private level: number,
        readonly velocity: number,
        private wait: number,
        private rate: number,
    ) {}

    end(isChoked: boolean): void {
        this.isChoked ||= isChoked;
    }

    /** Fills a stereo block. False once it is over. */
    render(out: Float32Array, frames: number, gain: number): boolean {
        const { left, right, at, length, step } = this;
        const scale = gain * this.level / 32768;
        const loss = Math.exp(-1 / (0.018 * this.rate));
        // The end of a blow cut short is not a click
        const tail = 0.02 * KIT_RATE;
        for (let i = 0; i < frames; i++) {
            if (this.wait > 0) {
                this.wait--;
                out[2 * i] = out[2 * i + 1] = 0;
                continue;
            }
            const whole = Math.floor(this.position);
            if (whole >= length || this.fade < 1e-4) {
                out.fill(0, 2 * i, 2 * frames);
                return false;
            }
            if (this.isChoked) this.fade *= loss;
            const x = this.position - whole;
            const amount = scale * this.fade * Math.min(1, (length - this.position) / tail);
            out[2 * i] = amount * between(left, at + whole, x);
            out[2 * i + 1] = amount * between(right, at + whole, x);
            this.position += step;
        }
        return true;
    }
}
