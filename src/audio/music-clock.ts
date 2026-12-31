/**
 * Where the music is at each moment of the audio clock, its jumps and its laps (R51, R56). The cues and the listening
 * share it. No player here: somebody else projects the position, and this fills in what is missing around it.
 */

/** After the count, the projection of the count is good until the player tells its position */
const HANDOVER_MS = 1500;
/** The synthesizer tells its position in steps, and starts them again on each lap. It goes on meanwhile. */
const BRIDGE_MS = 1000;

export interface MusicPosition {
    /** On the timeline */
    ms: number;
    /** 1 is normal */
    speed: number;
}

export interface MusicWatcher {
    /** It paused or ended. Also before every `onMove`. */
    onStop?(): void;
    /** It goes on from another place. `isNew` when the musician chose it: the laps start again. */
    onMove?(isNew: boolean): void;
    onLap?(): void;
    /** Every time that somebody asks. Null while nobody knows where the music is. */
    onPlace?(position: MusicPosition | null, now: number): void;
}

export class MusicClock {
    /** 1 is normal */
    speed = 1;
    /** The player goes from the end to the start without a stop */
    isLooping = false;
    /** It never stops to load: between two known positions it goes on at the same pace */
    isSteady = false;
    /** The music starts at a known time */
    start: { at: number; ms: number; isExact: boolean } | null = null;
    /** When the music started, until it stops or jumps */
    startedAt: number | null = null;
    private currentLap = 1;
    private lastMs: number | null = null;
    /** When that was */
    private lastAt = 0;
    private watchers: MusicWatcher[] = [];

    /**
     * @param position Null when the music does not play or its position is not steady
     * @param bounds What repeats, on the timeline
     */
    constructor(private clock: { now(): number }, private position: () => MusicPosition | null, private bounds: () => { startMs: number; endMs: number }) {}

    /** One-based */
    get lap(): number {
        return this.currentLap;
    }

    watch(watcher: MusicWatcher): () => void {
        this.watchers.push(watcher);
        return () => this.watchers = this.watchers.filter((other) => other !== watcher);
    }

    /** Before the music, during the count-in. */
    isCounting(now: number): boolean {
        return this.start !== null && now < this.start.at;
    }

    /**
     * The music starts, now or after a count.
     * @param ms Where, null when that place has no known time
     * @param at When, on the clock
     * @param isExact The projection holds after the start, because nothing has to load
     */
    starting(ms: number | null, at: number, isExact: boolean): void {
        this.start = ms === null ? null : { at, ms, isExact };
        this.startedAt = this.start && at;
        this.lastMs = null;
    }

    pause(): void {
        this.start = null;
        this.startedAt = null;
        this.lastMs = null;
        this.watchers.forEach((watcher) => watcher.onStop?.());
    }

    /** It goes on from another position. */
    moved(isNew = true): void {
        this.pause();
        if (isNew) {
            this.currentLap = 1;
        }
        this.watchers.forEach((watcher) => watcher.onMove?.(isNew));
    }

    nextLap(): void {
        this.currentLap++;
        this.lastMs = null;
        this.watchers.forEach((watcher) => watcher.onLap?.());
    }

    /** Where it is now, null when it is not known. It also notices the jumps and the laps. */
    project(now: number): MusicPosition | null {
        const position = this.find(now);
        this.watchers.forEach((watcher) => watcher.onPlace?.(position, now));
        return position;
    }

    private find(now: number): MusicPosition | null {
        const position = this.position();
        if (position && (!this.start || now >= this.start.at)) {
            this.start = null;
            this.noticeJump(position.ms);
            this.lastAt = now;
            return position;
        }
        if (this.start && (now < this.start.at || (this.start.isExact && now - this.start.at < HANDOVER_MS))) {
            return { ms: this.start.ms + (now - this.start.at) * this.speed, speed: this.speed };
        }
        if (!position && !this.start && this.lastMs !== null && this.isSteady && now - this.lastAt < BRIDGE_MS) {
            return { ms: this.lastMs + (now - this.lastAt) * this.speed, speed: this.speed };
        }
        return null;
    }

    /** The player repeats by itself, and a recording has its own controls. */
    private noticeJump(ms: number): void {
        const last = this.lastMs;
        this.lastMs = ms;
        // The musician hears no difference below this
        if (last === null || (ms > last - 100 && ms < last + (this.clock.now() - this.lastAt + 1000) * this.speed)) {
            return;
        }
        const { startMs, endMs } = this.bounds();
        const near = Math.min(1000, (endMs - startMs) / 2);
        if (this.isLooping && ms < last && last > endMs - near && ms < startMs + near) {
            this.nextLap();
        } else {
            this.moved(false);
        }
        this.lastMs = ms;
    }
}
