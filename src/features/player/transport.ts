/**
 * Transport rules (R11, R14, R56): when to count in, when to resume and where to go.
 * The player itself is behind `TransportDriver`, so the rules run without audio.
 */
export type TransportState = "ready" | "waiting" | "counting" | "playing" | "paused";

export interface TransportDriver {
    /** Position where the next start begins. Called once per start, before any count-in. */
    prepare(): number;
    /** Start the music. `from` is null when resuming, to keep the exact position. */
    play(from: number | null): void;
    pause(): void;
    /** Call `onSettled` when the source is stopped at `from` and can start. Without it, it always is. */
    settle?(from: number, onSettled: () => void): void;
    countIn(bars: number, from: number, onFinished: () => void): void;
    cancelCountIn(): void;
    /** Move to the start of the loop, or of the score without one. */
    seekToStart(): void;
}

export interface CountInBars {
    /** Bars before a start, 0 for none */
    initial: number;
    /** Bars before each lap, 0 for none */
    lap: number;
}

export class Transport {
    private current: TransportState = "ready";
    /** Answers to an older start are ignored */
    private run = 0;

    constructor(
        private driver: TransportDriver,
        private countInBars: () => CountInBars,
        private onChange: (state: TransportState) => void = () => {},
    ) {}

    get state(): TransportState {
        return this.current;
    }

    /** Playing or about to: what the play button shows as active. */
    get isActive(): boolean {
        return this.current === "playing" || this.isPreparing;
    }

    /** Before the music: waiting for the source, or counting in. */
    get isPreparing(): boolean {
        return this.current === "waiting" || this.current === "counting";
    }

    /** Play. Resuming an ordinary pause does not count in again. */
    start(): void {
        if (this.isActive) {
            return;
        }
        if (this.current === "paused") {
            this.driver.prepare();
            this.set("playing");
            this.driver.play(null);
        } else {
            this.begin(this.countInBars().initial);
        }
    }

    /** Start again from the current position, counting in, even while playing. */
    restart(): void {
        const bars = this.countInBars().initial;
        if (this.isPreparing) {
            this.driver.cancelCountIn();
        } else if (this.current === "playing") {
            if (bars === 0) {
                return;
            }
            // Leave "playing" first: some sources report the pause right away
            this.set("counting");
            this.driver.pause();
        }
        this.begin(bars);
    }

    pause(): void {
        this.run++;
        if (this.isPreparing) {
            this.driver.cancelCountIn();
            this.set("ready");
        } else if (this.current === "playing") {
            this.set("paused");
            this.driver.pause();
        }
    }

    toggle(): void {
        if (this.isActive) {
            this.pause();
        } else {
            this.start();
        }
    }

    /** While playing with a count-in it is another try: it counts and plays again. */
    returnToStart(): void {
        const bars = this.isActive ? this.countInBars().initial : 0;
        this.pause();
        this.set("ready");
        this.driver.seekToStart();
        if (bars > 0) {
            this.begin(bars);
        }
    }

    /** The musician chose another position. The next start is a new one, not a resume. */
    moved(): void {
        if (this.current === "paused") {
            this.set("ready");
        }
    }

    /**
     * The music reached the end of the loop or of the score. Laps without a
     * count-in are repeated by the player and need nothing from here.
     */
    finished(isLooping: boolean): void {
        if (this.isPreparing) {
            return;
        }
        if (!isLooping) {
            this.set("ready");
            return;
        }
        const bars = this.countInBars().lap;
        if (bars > 0 && this.current === "playing") {
            this.set("counting");
            this.driver.seekToStart();
            this.begin(bars);
        }
    }

    /** The media element or video started by itself. */
    mediaPlaying(): void {
        if (!this.isPreparing) {
            this.set("playing");
        }
    }

    /** The media element or video stopped by itself. */
    mediaPaused(): void {
        // While counting, it is our own pause arriving late
        if (this.current === "playing") {
            this.set("paused");
        }
    }

    private begin(bars: number): void {
        const from = this.driver.prepare();
        const run = ++this.run;
        if (bars <= 0) {
            this.set("playing");
            this.driver.play(from);
            return;
        }
        const count = () => {
            if (run !== this.run) {
                return;
            }
            this.set("counting");
            this.driver.countIn(bars, from, () => {
                this.set("playing");
                this.driver.play(from);
            });
        };
        if (this.driver.settle) {
            this.set("waiting");
            this.driver.settle(from, count);
        } else {
            count();
        }
    }

    private set(state: TransportState): void {
        if (state !== this.current) {
            this.current = state;
            this.onChange(state);
        }
    }
}
