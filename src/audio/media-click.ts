/**
 * Metronome over a recording or video (R15, R55, N12).
 *
 * The media keeps its own time and only tells where it is now and then. Several
 * readings that agree fix the relation between that time and the audio clock,
 * and the clicks of the next moments are scheduled from it. Whatever breaks the
 * relation cancels the clicks that have not sounded.
 */
import type { ClickClock } from "../features/player/count-in.ts";
import type { TickRange } from "../features/player/bar-map.ts";
import type { MediaMap } from "../features/sync/media-map.ts";

export interface MediaReading {
    /** Position in the recording */
    ms: number;
    /** Real speed, 1 is normal */
    rate: number;
    /** "waiting" is loading or seeking: it is meant to play but does not advance */
    state: "playing" | "waiting" | "stopped";
}

export type ClickState =
    /** No confirmed marks */
    | "none"
    | "stopped"
    /** Playing, before the first steady readings */
    | "preparing"
    | "stable"
    /** Steady, but outside the marks */
    | "uncovered"
    | "waiting"
    | "realigning"
    /** Realigning for too long */
    | "lost";

export interface Suspension {
    /** Position where the click stopped */
    ms: number;
    reason: "waiting" | "jump" | "speed";
    /** Real time without click, null while it lasts */
    durationMs: number | null;
}

export const POLL_MS = 50;
/** Faster until it is steady, to be in time for the first beat */
export const PREPARE_POLL_MS = 10;
const LOOKAHEAD_MS = 200;
/** N12: beyond this error the click stops */
export const MAX_ERROR_MS = 100;
/** A beat that just went by still clicks, later than this it does not */
const LATE_MS = 60;
/** Without advancing for this long, it is waiting even if it says it plays */
const STALLED_MS = { exact: 200, stepped: 500 };
const LOST_MS = 2000;
const WINDOW = 8;

interface Sample {
    /** Clock time */
    at: number;
    /** Clock time at which the recording was, or would be, at zero */
    origin: number;
}

interface ScheduledClick {
    beat: number;
    at: number;
    cancel: () => void;
}

export class MediaClick {
    /** For checking N12 */
    readonly suspensions: Suspension[] = [];
    private map: MediaMap | null = null;
    private range: TickRange | null = null;
    private enabled = false;
    private current: ClickState = "none";
    private samples: Sample[] = [];
    private rate = 1;
    private origin: number | null = null;
    private lastMs: number | null = null;
    private lastMoveAt = 0;
    private suspendedAt = 0;
    private hasBeenStable = false;
    private clicks: ScheduledClick[] = [];
    private previewMark: number | null = null;
    private bell: { at: number; cancel: () => void } | null = null;
    private timer: ReturnType<typeof setTimeout> | undefined;

    /**
     * @param isExact The position is updated all the time, as in an audio file.
     *   A video tells it in steps and needs more readings.
     */
    constructor(
        private clock: ClickClock,
        private read: () => MediaReading | null,
        private isExact: boolean,
        private onState: (state: ClickState) => void = () => {},
    ) {}

    get state(): ClickState {
        return this.current;
    }

    /** Speed of the recording, 1 is normal */
    get speed(): number {
        return this.rate;
    }

    /** Position of the recording now, projected. Null when it is not steady. */
    get position(): number | null {
        return this.origin === null ? null : (this.clock.now() - this.origin) * this.rate;
    }

    setMap(map: MediaMap | null, previewMark: number | null = null): void {
        this.map = map;
        this.cancelPending();
        this.previewMark = previewMark;
        this.bell = null;
        this.poll();
    }

    /** Selected bars. There are no clicks outside of them. */
    setRange(range: TickRange | null): void {
        this.range = range;
        this.cancelPending();
    }

    setEnabled(enabled: boolean): void {
        this.enabled = enabled;
        if (!enabled) {
            this.cancelPending();
        }
    }

    run(): void {
        this.stop();
        const next = () => {
            this.poll();
            this.timer = setTimeout(next, ["preparing", "realigning"].includes(this.current) ? PREPARE_POLL_MS : POLL_MS);
        };
        next();
    }

    stop(): void {
        clearTimeout(this.timer);
        this.timer = undefined;
        this.forget();
        this.hasBeenStable = false;
    }

    /** Playback starts now: look for the first beat right away. */
    async starting(): Promise<void> {
        await this.clock.ready();
        if (this.timer !== undefined) {
            this.run();
        }
    }

    /** One step. Public so that it can run without timers. */
    poll(): void {
        const reading = this.read();
        const now = this.clock.now();
        if (!reading || reading.state === "stopped") {
            this.forget();
            this.hasBeenStable = false;
            this.endSuspension(now);
            this.set(this.map ? "stopped" : "none");
            return;
        }
        if (reading.state === "waiting") {
            this.suspend("waiting", now);
            this.set("waiting");
            return;
        }
        if (reading.rate !== this.rate) {
            this.suspend("speed", now);
            this.rate = reading.rate;
        }
        if (reading.ms !== this.lastMs) {
            // Where it waits before it starts tells nothing of when it does
            const isAtRest = this.lastMs === null && !this.isExact;
            this.lastMs = reading.ms;
            this.lastMoveAt = now;
            if (!isAtRest) this.addSample({ at: now, origin: now - reading.ms / this.rate });
        } else if (now - this.lastMoveAt > STALLED_MS[this.isExact ? "exact" : "stepped"]) {
            this.suspend("waiting", now);
            this.set("waiting");
            return;
        }

        if (this.origin === null) {
            // A mark on the first beat can arrive before the clock has enough samples.
            if (this.enabled && this.previewMark !== null && !this.bell && Math.abs(reading.ms - this.previewMark) <= LATE_MS) {
                this.scheduleBell(now);
            }
            this.set(!this.hasBeenStable ? "preparing" : now - this.suspendedAt > LOST_MS ? "lost" : "realigning");
        } else if (!this.map) {
            this.set("none");
        } else {
            this.set(this.map.covers(this.position!) ? "stable" : "uncovered");
            this.schedule(now);
        }
    }

    private addSample(sample: Sample): void {
        if (this.origin !== null && Math.abs(sample.origin - this.origin) * this.rate > MAX_ERROR_MS) {
            this.suspend("jump", sample.at);
        }
        // Readings from before a jump do not agree with the ones after it
        if (this.samples.some(({ origin }) => Math.abs(origin - sample.origin) > MAX_ERROR_MS)) {
            this.samples = [];
        }
        this.samples = [...this.samples, sample].slice(-WINDOW);

        if (this.origin !== null) {
            this.origin = this.estimate(this.samples);
            return;
        }
        const recent = this.samples.slice(this.isExact ? -2 : -4);
        const spread = Math.max(...recent.map(({ origin }) => origin)) - Math.min(...recent.map(({ origin }) => origin));
        if (recent.length === (this.isExact ? 2 : 4) && spread <= (this.isExact ? 25 : 70)) {
            this.samples = recent;
            this.origin = this.estimate(recent);
            this.hasBeenStable = true;
            this.endSuspension(sample.at);
        }
    }

    private estimate(samples: Sample[]): number {
        const origins = samples.map(({ origin }) => origin).sort((a, b) => a - b);
        // A position told in steps is only ever late, which makes the origin later: the earliest is the best one.
        // An exact one has errors both ways, mostly while it starts.
        return this.isExact ? origins[origins.length >> 1] : origins[0];
    }

    private scheduleBell(at: number): void {
        this.bell = { at, cancel: this.clock.mark?.(at) ?? this.clock.click(at, true) };
    }

    private schedule(now: number): void {
        this.clicks = this.clicks.filter(({ at }) => at > now - 1000);
        if (!this.enabled) {
            return;
        }
        const position = this.position!;
        const latency = this.clock.latency();
        const last = position + (LOOKAHEAD_MS + latency) * this.rate;
        if (this.previewMark !== null && !this.bell && this.previewMark <= last && this.previewMark >= position - LATE_MS * this.rate) {
            this.scheduleBell(Math.max(now, this.origin! + this.previewMark / this.rate - latency));
        }
        const beats = this.map!.beats;
        for (let i = firstBeatFrom(beats, position - LATE_MS * this.rate); i < beats.length && beats[i].ms <= last; i++) {
            const beat = beats[i];
            if (this.previewMark !== null && Math.abs(beat.ms - this.previewMark) <= LATE_MS * this.rate) continue;
            if (this.range && (beat.tick < this.range.startTick || beat.tick >= this.range.endTick)) {
                continue;
            }
            const at = Math.max(now, this.origin! + beat.ms / this.rate - latency);
            // The same beat again soon is a correction, much later it is another lap
            if (!this.clicks.some((click) => click.beat === i && Math.abs(click.at - at) < 2 * LOOKAHEAD_MS)) {
                this.clicks.push({ beat: i, at, cancel: this.clock.click(at, beat.accent, beat.soft) });
            }
        }
    }

    private cancelPending(): void {
        const now = this.clock.now();
        if (this.bell && this.bell.at > now) {
            this.bell.cancel();
            this.bell = null;
        }
        this.clicks.filter(({ at }) => at > now).forEach(({ cancel }) => cancel());
        this.clicks = this.clicks.filter(({ at }) => at <= now);
    }

    private forget(): void {
        this.cancelPending();
        this.samples = [];
        this.origin = null;
        this.lastMs = null;
    }

    private suspend(reason: Suspension["reason"], now: number): void {
        const wasStable = this.origin !== null;
        const ms = this.lastMs ?? 0;
        this.forget();
        this.lastMs = ms;
        if (wasStable) {
            this.suspendedAt = now;
            this.suspensions.push({ ms, reason, durationMs: null });
            this.suspensions.splice(0, this.suspensions.length - 100);
        }
    }

    private endSuspension(now: number): void {
        const last = this.suspensions.at(-1);
        if (last?.durationMs === null) {
            last.durationMs = now - this.suspendedAt;
        }
    }

    private set(state: ClickState): void {
        if (state !== this.current) {
            this.current = state;
            this.onState(state);
        }
    }
}

function firstBeatFrom(beats: { ms: number }[], ms: number): number {
    let low = 0;
    let high = beats.length;
    while (low < high) {
        const middle = (low + high) >> 1;
        if (beats[middle].ms < ms) {
            low = middle + 1;
        } else {
            high = middle;
        }
    }
    return low;
}
