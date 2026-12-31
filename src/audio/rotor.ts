import { Biquad } from "./filters.ts";

/**
 * The rotating speaker of a tonewheel organ: a horn for the highs and a drum for the
 * lows that turn in front of two microphones. All the keys go through the same one.
 */
const CROSSOVER = 800;
/** Turns per second of the horn and of the drum, slow and fast */
const HORN = [0.8, 6.7], DRUM = [0.66, 5.8];
/** Seconds that each one takes to change its speed */
const INERTIA = [0.7, 1.8];
/** A chord held this long makes the player speed it up */
const HELD = 1.3;

export class Rotor {
    private lows: Biquad;
    private highs: Biquad;
    private horn = 0;
    private drum = 0.3;
    private speeds = [HORN[0], DRUM[0]];
    private delay: Float32Array;
    private at = 0;
    private since = 0;

    constructor(private rate: number) {
        this.lows = Biquad.lowPass(rate, CROSSOVER);
        this.highs = Biquad.highPass(rate, CROSSOVER);
        this.delay = new Float32Array(Math.ceil(0.004 * rate));
    }

    /** A key goes down */
    strike(): void {
        this.since = 0;
    }

    /** @param drive From 0 to 1 */
    process(mono: Float32Array, out: Float32Array, frames: number, drive: number): void {
        const { rate, delay } = this;
        const push = 1 + 5 * drive;
        this.since += frames / rate;
        const isFast = Number(this.since > HELD);
        this.speeds[0] += (HORN[isFast] - this.speeds[0]) * (1 - Math.exp(-frames / (INERTIA[0] * rate)));
        this.speeds[1] += (DRUM[isFast] - this.speeds[1]) * (1 - Math.exp(-frames / (INERTIA[1] * rate)));
        for (let i = 0; i < frames; i++) {
            const x = Math.tanh(push * mono[i]) / push ** 0.75;
            const low = this.lows.process(x);
            // Turned over, as both halves are opposite where they meet
            delay[this.at] = -this.highs.process(x);
            this.horn = (this.horn + this.speeds[0] / rate) % 1;
            this.drum = (this.drum + this.speeds[1] / rate) % 1;
            for (let side = 0; side < 2; side++) {
                const turn = 2 * Math.PI * (this.horn + 0.31 * side);
                // The mouth of the horn comes closer and goes away: it changes the pitch, and is louder in front
                const late = (0.0011 + 0.00045 * Math.sin(turn)) * rate;
                const from = this.at - late + delay.length, whole = Math.floor(from), part = from - whole;
                const high = delay[whole % delay.length] * (1 - part) + delay[(whole + 1) % delay.length] * part;
                out[2 * i + side] = high * (0.86 - 0.34 * Math.sin(turn + 0.5)) + low * (0.95 + 0.13 * Math.sin(2 * Math.PI * (this.drum + 0.27 * side)));
            }
            this.at = (this.at + 1) % delay.length;
        }
    }
}
