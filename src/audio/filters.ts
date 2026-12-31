/** Small filters for the sound of the synthesizer. They work sample by sample and keep their state. */

/** Second order section, from the Audio EQ Cookbook of R. Bristow-Johnson. */
export class Biquad {
    private b0 = 1;
    private b1 = 0;
    private b2 = 0;
    private a1 = 0;
    private a2 = 0;
    private x1 = 0;
    private x2 = 0;
    private y1 = 0;
    private y2 = 0;

    static lowPass(rate: number, hz: number, q = Math.SQRT1_2): Biquad {
        return new Biquad().set(rate, hz, q, 0, "lowPass");
    }

    static highPass(rate: number, hz: number, q = Math.SQRT1_2): Biquad {
        return new Biquad().set(rate, hz, q, 0, "highPass");
    }

    static peak(rate: number, hz: number, q: number, db: number): Biquad {
        return new Biquad().set(rate, hz, q, db, "peak");
    }

    static lowShelf(rate: number, hz: number, db: number): Biquad {
        return new Biquad().set(rate, hz, Math.SQRT1_2, db, "lowShelf");
    }

    static highShelf(rate: number, hz: number, db: number): Biquad {
        return new Biquad().set(rate, hz, Math.SQRT1_2, db, "highShelf");
    }

    /** With a peak of 1 at its center */
    static bandPass(rate: number, hz: number, q: number): Biquad {
        return new Biquad().set(rate, hz, q, 0, "bandPass");
    }

    set(rate: number, hz: number, q: number, db: number, kind: "lowPass" | "highPass" | "peak" | "lowShelf" | "highShelf" | "bandPass"): this {
        const w = 2 * Math.PI * Math.min(hz, rate * 0.49) / rate;
        const cos = Math.cos(w);
        const alpha = Math.sin(w) / (2 * q);
        const a = 10 ** (db / 40);
        let [b0, b1, b2, a0, a1, a2] = [1, 0, 0, 1, 0, 0];
        if (kind === "lowPass") {
            [b0, b1, b2, a0, a1, a2] = [(1 - cos) / 2, 1 - cos, (1 - cos) / 2, 1 + alpha, -2 * cos, 1 - alpha];
        } else if (kind === "highPass") {
            [b0, b1, b2, a0, a1, a2] = [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2, 1 + alpha, -2 * cos, 1 - alpha];
        } else if (kind === "bandPass") {
            [b0, b1, b2, a0, a1, a2] = [alpha, 0, -alpha, 1 + alpha, -2 * cos, 1 - alpha];
        } else if (kind === "peak") {
            [b0, b1, b2, a0, a1, a2] = [1 + alpha * a, -2 * cos, 1 - alpha * a, 1 + alpha / a, -2 * cos, 1 - alpha / a];
        } else {
            const root = 2 * Math.sqrt(a) * alpha;
            const sign = kind === "lowShelf" ? 1 : -1;
            const [p, m] = [a + 1, a - 1];
            b0 = a * (p - sign * m * cos + root);
            b1 = 2 * sign * a * (m - sign * p * cos);
            b2 = a * (p - sign * m * cos - root);
            a0 = p + sign * m * cos + root;
            a1 = -2 * sign * (m + sign * p * cos);
            a2 = p + sign * m * cos - root;
        }
        this.b0 = b0 / a0;
        this.b1 = b1 / a0;
        this.b2 = b2 / a0;
        this.a1 = a1 / a0;
        this.a2 = a2 / a0;
        return this;
    }

    process(x: number): number {
        const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
        this.x2 = this.x1;
        this.x1 = x;
        this.y2 = this.y1;
        // Below this the numbers get slow and nothing is heard
        this.y1 = Math.abs(y) < 1e-20 ? 0 : y;
        return this.y1;
    }

    clear(): void {
        this.x1 =
            this.x2 =
            this.y1 =
            this.y2 =
                0;
    }
}

/** Takes away what does not move, without touching the lowest notes. */
export class DcBlocker {
    private x1 = 0;
    private y1 = 0;
    private r: number;

    constructor(rate: number, hz = 12) {
        this.r = Math.exp(-2 * Math.PI * hz / rate);
    }

    process(x: number): number {
        const y = x - this.x1 + this.r * this.y1;
        this.x1 = x;
        this.y1 = Math.abs(y) < 1e-20 ? 0 : y;
        return this.y1;
    }

    clear(): void {
        this.x1 = this.y1 = 0;
    }
}

/** ln(cosh(x)), which keeps its precision for large values */
function logCosh(x: number): number {
    const size = Math.abs(x);
    return size + Math.log1p(Math.exp(-2 * size)) - Math.LN2;
}

/**
 * tanh with first-order antiderivative anti-aliasing (Parker et al., 2016).
 * A clipper with much gain makes harmonics above what the output can hold; these come back as noise if they are not taken out.
 */
export class SoftClipper {
    private x1 = 0;
    private f1 = 0;

    constructor(private bias = 0) {}

    process(input: number): number {
        const x = input + this.bias;
        const f = logCosh(x);
        const dx = x - this.x1;
        const y = Math.abs(dx) > 1e-5 ? (f - this.f1) / dx : Math.tanh((x + this.x1) / 2);
        this.x1 = x;
        this.f1 = f;
        return y - Math.tanh(this.bias);
    }

    clear(): void {
        this.x1 = this.f1 = 0;
    }
}

/** Numbers that come out the same for the same seed, so that a note sounds alike each time it is rendered. */
export function randomFrom(seed: number): () => number {
    return () => {
        seed = (seed + 0x6D2B79F5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
