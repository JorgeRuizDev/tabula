/**
 * Plays the cues with the audio clock (R51, R52, R56, R63). It follows a position that somebody else projects,
 * schedules the sounds of the next moments, and cancels them when that position no longer holds.
 */
import type { TickRange } from "../player/bar-map.ts";
import type { BarMap } from "../player/bar-map.ts";
import { chooseSound, type CueSound, type Plan, planCues, type PlannedCue, type SoundChoice, type Timeline } from "./cue-plan.ts";
import type { Cue } from "./cues.ts";
import { MusicClock, type MusicPosition } from "../../audio/music-clock.ts";

export type CuePosition = MusicPosition;

export const POLL_MS = 25;
const LOOKAHEAD_MS = 200;
/** A target that just went by still counts */
const PAST_MS = 60;
/** The audio clock can take this long to wake up when the music starts. What came meanwhile is still shown. */
const LATE_START_MS = 1000;
/** A shown cue stays at least this long, and this long after its target */
const SHOWN_MS = 1500;
const SHOWN_AFTER_MS = 600;
const LOG_SIZE = 500;
/** A click later than this is off the beat */
const LATE_CLICK_MS = 30;
/** Clicks of two cues on the same beat are one */
const SAME_BEAT_MS = 20;

/** Where the sounds go. Times in milliseconds of the audio clock. */
export interface CueClock {
    now(): number;
    /** @returns A function that cancels it, or silences it when it already sounds */
    tone(at: number, level: number): () => void;
    voice(buffer: unknown, at: number, level: number): () => void;
    /** One of the beats before a cue */
    beat(at: number, level: number, accent: boolean): () => void;
}

export interface CueVoice {
    durationMs: number;
    buffer: unknown;
}

export interface PlayerScore {
    map: BarMap;
    timeline: Timeline;
    /** Why it can only show cues, empty when it can also play them */
    silent: string;
    /** It never stops to load: between two known positions it goes on at the same pace */
    isSteady: boolean;
    /** The sound that goes with the position is heard this much later than the clock, or 0 when both go together */
    latency: () => number;
}

export interface EmittedCue {
    id: string;
    key: string;
    label: string;
    lap: number;
    pass: number;
    /** When it starts and when its target comes, on the clock */
    at: number;
    targetAt: number;
    sound: CueSound;
    reason: SoundChoice["reason"];
    durationMs: number;
}

interface Emitted extends EmittedCue {
    cue: Cue;
    isShown: boolean;
    cancel: () => void;
}

export interface ShownCue {
    key: string;
    cue: Cue;
    /** It should have sounded and could not */
    isFallback: boolean;
}

export class CuePlayer {
    /** What sounded or was shown, for checking CA-R52 and CA-R63 */
    readonly log: EmittedCue[] = [];
    private cues: Cue[] = [];
    private score: PlayerScore | null = null;
    private range: TickRange | null = null;
    /** Where the music is, and its laps */
    readonly music: MusicClock;
    private plans: Plan[] | null = null;
    private emitted = new Map<string, Emitted>();
    /** Beats clicked before the cues, by cue, pass, lap and beat */
    private clicks = new Map<string, { at: number; cancel: () => void }>();
    private shown: { item: ShownCue; until: number }[] = [];
    private timer: ReturnType<typeof setTimeout> | undefined;

    /**
     * @param position Null when the music does not play or its position is not steady
     * @param voiceOf Null when the voice of the cue is not ready
     */
    constructor(
        private clock: CueClock,
        position: () => CuePosition | null,
        private voiceOf: (cue: Cue) => CueVoice | null,
        private onShown: (cues: ShownCue[]) => void = () => {},
    ) {
        this.music = new MusicClock(clock, position, () => this.getPlans()[0]);
        this.music.watch({ onStop: () => this.silence(), onMove: () => this.clear(), onLap: () => this.forgetOldLaps() });
    }

    /** Counting in, or waiting for the first position. */
    get isStarting(): boolean {
        return this.music.start !== null;
    }

    get lap(): number {
        return this.music.lap;
    }

    setCues(cues: Cue[]): void {
        this.cues = cues;
        this.replan();
        this.shown = this.shown.filter(({ item }) => cues.some(({ id, enabled }) => id === item.cue.id && enabled));
        this.tellShown();
    }

    setScore(score: PlayerScore | null): void {
        this.score = score;
        this.music.isSteady = !!score?.isSteady;
        this.replan();
    }

    /** Selected bars, and whether the player goes from the last one to the first without a stop. */
    setRange(range: TickRange | null, isLooping: boolean): void {
        this.range = range && { ...range };
        this.music.isLooping = isLooping;
        this.replan();
    }

    setSpeed(speed: number): void {
        if (speed !== this.music.speed && speed > 0) {
            this.music.speed = speed;
            this.replan();
        }
    }

    run(): void {
        clearTimeout(this.timer);
        const next = () => {
            this.poll();
            this.timer = setTimeout(next, POLL_MS);
        };
        next();
    }

    stop(): void {
        clearTimeout(this.timer);
        this.timer = undefined;
        this.moved();
    }

    /**
     * The music starts, now or after a count.
     * @param tick Where
     * @param at When, on the clock
     * @param isExact The projection holds after the start, because nothing has to load
     */
    starting(tick: number, at: number, isExact: boolean): void {
        const ms = this.score?.timeline.msAt(tick);
        this.music.starting(ms ?? null, at, isExact);
        this.poll();
    }

    /** Silence everything. What already started does not start again when the music goes on. */
    pause(): void {
        this.music.pause();
    }

    private silence(): void {
        const now = this.clock.now();
        this.cancelClicks(now);
        for (const [key, item] of this.emitted) {
            item.cancel();
            if (item.at > now) {
                this.forget(key);
            }
        }
    }

    /** The musician chose another position: every cue can come again. */
    moved(resetLap = true): void {
        this.music.moved(resetLap);
    }

    private clear(): void {
        this.emitted.clear();
        this.clicks.clear();
        this.shown = [];
        this.tellShown();
        this.plans = null;
    }

    /** The music starts again from the first selected bar. */
    nextLap(): void {
        this.music.nextLap();
    }

    private forgetOldLaps(): void {
        this.plans = null;
        for (const [key, { lap }] of this.emitted) {
            if (lap < this.lap - 1) {
                this.emitted.delete(key);
            }
        }
    }

    /** One step. Public so that it can run without timers. */
    poll(): void {
        const now = this.clock.now();
        const position = this.score ? this.music.project(now) : null;
        if (position) {
            this.setSpeed(position.speed);
            for (const plan of this.getPlans()) {
                for (const planned of plan.cues) {
                    this.consider(planned, position.ms, now);
                    this.considerClicks(planned, position.ms, now);
                }
            }
        }
        for (const [key, { at }] of this.clicks) {
            if (at < now - 1000) {
                this.clicks.delete(key);
            }
        }
        let hasChanged = false;
        for (const item of this.emitted.values()) {
            if (!item.isShown && item.at <= now) {
                item.isShown = true;
                const isFallback = item.sound === "none" && (item.cue.voice || item.cue.tone || item.reason === "no clock");
                if (item.cue.visual || isFallback) {
                    this.shown.push({ item: { key: item.key, cue: item.cue, isFallback }, until: Math.max(item.at + SHOWN_MS, item.targetAt + SHOWN_AFTER_MS) });
                    hasChanged = true;
                }
            }
        }
        const isOver = ({ until }: { until: number }) => position !== null && until <= now;
        if (hasChanged || this.shown.some(isOver)) {
            this.shown = this.shown.filter((item) => !isOver(item));
            this.tellShown();
        }
    }

    private consider(planned: PlannedCue, ms: number, now: number): void {
        const { key, cue, leadMs } = planned;
        if (this.emitted.has(key)) {
            return;
        }
        const latency = this.score!.latency();
        const due = now + (planned.fireMs - ms) / this.music.speed - latency;
        const targetAt = due + leadMs;
        const { startedAt } = this.music;
        const isAtStart = startedAt !== null && targetAt >= startedAt - PAST_MS && targetAt > now - LATE_START_MS;
        if ((targetAt < now - PAST_MS && !isAtStart) || due > now + LOOKAHEAD_MS) {
            return;
        }
        const at = Math.max(now, due);
        const voice = cue.voice && !this.score!.silent ? this.voiceOf(cue) : null;
        const choice: SoundChoice = this.score!.silent
            ? { sound: "none", reason: cue.voice || cue.tone || cue.clicks ? "no clock" : "" }
            : chooseSound(cue, { room: targetAt - at, late: at - due, voiceMs: voice?.durationMs ?? null, isBusy: this.isSpeaking(at) });
        const level = cue.volume / 100;
        const cancel = choice.sound === "voice" ? this.clock.voice(voice!.buffer, at, level) : choice.sound === "tone" ? this.clock.tone(at, level) : () => {};
        const event: EmittedCue = {
            id: cue.id,
            key,
            label: cue.label,
            lap: planned.lap,
            pass: planned.pass,
            at,
            targetAt,
            sound: choice.sound,
            reason: choice.reason,
            durationMs: choice.sound === "voice" ? voice!.durationMs : 0,
        };
        this.emitted.set(key, { ...event, cue, isShown: false, cancel });
        this.log.push(event);
        this.log.splice(0, this.log.length - LOG_SIZE);
    }

    private considerClicks({ key, cue, clicks }: PlannedCue, ms: number, now: number): void {
        if (this.score!.silent) {
            return;
        }
        const isCounting = this.music.isCounting(now);
        clicks.forEach((click, i) => {
            const at = now + (click.ms - ms) / this.music.speed - this.score!.latency();
            const id = `${key}|${i}`;
            // The count-in already clicks those beats
            if (this.clicks.has(id) || at < now - LATE_CLICK_MS || at > now + LOOKAHEAD_MS || (isCounting && click.isBefore)) {
                return;
            }
            const isRepeated = [...this.clicks.values()].some((other) => Math.abs(other.at - at) < SAME_BEAT_MS);
            this.clicks.set(id, { at, cancel: isRepeated ? () => {} : this.clock.beat(Math.max(now, at), cue.volume / 100, click.accent) });
        });
    }

    /** Those that did not sound yet */
    private cancelClicks(now: number): void {
        for (const [key, { at, cancel }] of this.clicks) {
            if (at > now) {
                cancel();
                this.clicks.delete(key);
            }
        }
    }

    private isSpeaking(at: number): boolean {
        return [...this.emitted.values()].some((item) => item.sound === "voice" && item.at + item.durationMs > at);
    }

    private getPlans(): Plan[] {
        if (!this.plans) {
            const context = { map: this.score!.map, timeline: this.score!.timeline, range: this.range, speed: this.music.speed };
            const plan = planCues(this.cues, { ...context, lap: this.lap });
            this.plans = [plan];
            if (this.music.isLooping && Number.isFinite(plan.endMs)) {
                // The cues at the start of the next lap may begin at the end of this one
                const next = planCues(this.cues, { ...context, lap: this.lap + 1 });
                const length = plan.endMs - plan.startMs;
                this.plans.push({
                    ...next,
                    cues: next.cues.map((planned) => ({
                        ...planned,
                        fireMs: planned.fireMs + length,
                        targetMs: planned.targetMs + length,
                        clicks: planned.clicks.map((click) => ({ ...click, ms: click.ms + length })),
                    })),
                });
            }
        }
        return this.plans;
    }

    /** What has not started is worked out again. */
    private replan(): void {
        this.plans = null;
        const now = this.clock.now();
        this.cancelClicks(now);
        for (const [key, item] of this.emitted) {
            if (item.at > now) {
                item.cancel();
                this.forget(key);
            }
        }
    }

    private forget(key: string): void {
        this.emitted.delete(key);
        const i = this.log.findLastIndex((event) => event.key === key);
        if (i >= 0) {
            this.log.splice(i, 1);
        }
    }

    private tellShown(): void {
        this.onShown(this.shown.map(({ item }) => item));
    }
}
