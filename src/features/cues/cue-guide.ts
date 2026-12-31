/**
 * The guide of cues of an open score (F23): joins its cues, their voices, the position of the music and the player.
 * The page only tells it what changes.
 */
import { clickClock } from "../player/count-in.ts";
import type { BarMap, TickRange } from "../player/bar-map.ts";
import { chooseSound, clicksOf, leadOf, type SoundChoice, type Timeline } from "./cue-plan.ts";
import { CuePlayer, type ShownCue } from "./cue-player.ts";
import { beatLength, type Cue, placeProblem, positionTicks } from "./cues.ts";
import { MediaClick } from "../../audio/media-click.ts";
import { writtenClock } from "../sync/media-map.ts";
import { CueVoices, type VoiceStatus } from "../voice/voice.ts";

export interface GuideScore {
    map: BarMap;
    range: TickRange | null;
    /** The player goes from the last bar to the first without a stop */
    isLooping: boolean;
    /** Recording in use, null with the synthesizer. The cue timeline can extend beyond recorded marks. */
    media: { click: MediaClick; map: Timeline | null; marks: Timeline | null; reason: string } | null;
}

/** What plays and how to know its times, for listening. */
export interface Scene {
    map: BarMap;
    range: TickRange | null;
    /** Null without confirmed marks: a time that is a guess cannot blame anybody */
    judged: Timeline | null;
    /** The music is heard this much before what the clock plays at the same time */
    latency: () => number;
}

export interface GuideDriver {
    tick(): number;
    /** 1 is normal */
    speed(): number;
    isPlaying(): boolean;
    clipOf(key: string): Blob | undefined;
    onShown(cues: ShownCue[]): void;
    /** A voice is ready, or cannot be */
    onVoices(): void;
}

export interface CueTiming {
    problem: string;
    /** Where it starts to sound, one-based. Null before the first bar. */
    startBar: number | null;
    startBeat: number;
    leadMs: number;
    voiceMs: number | null;
    status: VoiceStatus;
    error: string;
    choice: SoundChoice;
}

const SILENT_CLOCK = { ready: () => clickClock.ready(), now: () => clickClock.now(), latency: () => 0, click: () => () => {} };

export class CueGuide {
    readonly player: CuePlayer;
    readonly voices: CueVoices;
    private cues: Cue[] = [];
    private score: GuideScore | null = null;
    private currentScene: Scene | null = null;
    private written: ((tick: number) => number) | null = null;
    /** Follows the synthesizer, which tells its position in steps */
    private synth: MediaClick;
    private stopPreview: () => void = () => {};
    /** Before the first start the clock counts from another origin */
    private isAwake = false;

    constructor(private driver: GuideDriver) {
        this.voices = new CueVoices((key) => driver.clipOf(key), () => driver.onVoices());
        this.synth = new MediaClick(
            SILENT_CLOCK,
            () => this.written && !this.score?.media ? { ms: this.written(driver.tick()), rate: driver.speed(), state: driver.isPlaying() ? "playing" : "stopped" } : null,
            false,
        );
        this.player = new CuePlayer(clickClock, () => this.position(), (cue) => this.voices.get(cue), (cues) => driver.onShown(cues));
        this.synth.run();
        this.player.run();
        // For checking CA-R52 and CA-R63
        (window as unknown as { cuePlayer?: CuePlayer }).cuePlayer = this.player;
    }

    dispose(): void {
        this.stopPreview();
        this.synth.stop();
        this.player.stop();
    }

    setCues(cues: Cue[]): void {
        this.cues = JSON.parse(JSON.stringify(cues));
        this.player.setCues(this.cues);
        this.prepare();
    }

    prepare(): Promise<void> {
        return this.voices.prepare(this.cues.filter(({ enabled }) => enabled));
    }

    setScore(score: GuideScore): void {
        const isNewMap = this.score?.map !== score.map;
        this.score = score;
        if (isNewMap) {
            this.written = writtenClock(score.map);
        }
        const { map, media } = score;
        const timeline = media?.map ?? { msAt: this.written! };
        const latency = () => media ? clickClock.latency() : 0;
        this.currentScene = { map, range: score.range && { ...score.range }, judged: media ? media.marks : timeline as Timeline, latency };
        this.player.setScore({ map, timeline, silent: media && !media.map ? media.reason : "", isSteady: !media, latency });
        this.player.setRange(score.range, score.isLooping);
    }

    get scene(): Scene | null {
        return this.currentScene;
    }

    /** The clock needs a gesture of the musician. */
    async wake(): Promise<void> {
        await clickClock.ready();
        if (!this.isAwake) {
            this.isAwake = true;
            this.synth.run();
        }
    }

    /** The music starts at a tick now. */
    async starting(tick: number): Promise<void> {
        const asked = performance.now();
        await this.wake();
        if (this.driver.isPlaying()) {
            this.startingAt(tick, clickClock.now() - (performance.now() - asked));
        }
    }

    /** The music starts at a time of the clock, after a count. */
    startingAt(tick: number, at: number): void {
        this.isAwake = true;
        this.player.setSpeed(this.driver.speed());
        this.player.starting(tick, at, !this.score?.media);
    }

    private position() {
        if (!this.score || !this.isAwake || !this.driver.isPlaying()) {
            return null;
        }
        const { media } = this.score;
        if (media && !media.map) {
            // Without marks only the cursor tells where the music is
            return { ms: this.written!(this.driver.tick()), speed: this.driver.speed() };
        }
        const source = media?.click ?? this.synth;
        return source.position === null ? null : { ms: source.position, speed: source.speed };
    }

    /** Where a cue sounds at the present speed, and whether its voice fits. */
    timing(cue: Cue, speed = this.driver.speed()): CueTiming {
        const { map, media } = this.score!;
        const { status, error } = this.voices.statusOf(cue);
        const voiceMs = this.voices.get(cue)?.durationMs ?? null;
        const bar = map.first(cue.bar);
        const problem = placeProblem(cue, map);
        if (!bar || problem) {
            return { problem, startBar: null, startBeat: 1, leadMs: 0, voiceMs, status, error, choice: { sound: "none", reason: "" } };
        }
        const timeline = media?.map ?? { msAt: this.written! };
        const target = bar.start + positionTicks(cue.position);
        const leadMs = leadOf(cue, target, { map, timeline, range: null, speed });
        // The written tempo tells the place well enough to read it
        const fireMs = this.written!(target) - leadMs * speed;
        const start = map.bars.findLast(({ start }) => this.written!(start) <= fireMs + 0.5);
        const startTick = start ? start.start + ((fireMs - this.written!(start.start)) / (this.written!(start.end) - this.written!(start.start))) * (start.end - start.start) : 0;
        return {
            problem,
            startBar: start ? start.index + 1 : null,
            startBeat: start ? 1 + (startTick - start.start) / beatLength(start) : 1,
            leadMs,
            voiceMs,
            status,
            error,
            choice: media && !media.map ? { sound: "none", reason: "no clock" } : chooseSound(cue, { room: leadMs, late: 0, voiceMs, isBusy: false }),
        };
    }

    /** Real time from the cue and from each click to its place, at the present speed. */
    private shape(cue: Cue): { leadMs: number; clicks: { before: number; accent: boolean }[] } {
        const { map, media } = this.score!;
        const bar = map.first(cue.bar);
        if (!bar) {
            return { leadMs: 0, clicks: [] };
        }
        const context = { map, timeline: media?.map ?? { msAt: this.written! }, range: null, speed: this.driver.speed() };
        const target = bar.start + positionTicks(cue.position);
        const targetMs = context.timeline.msAt(target);
        return {
            leadMs: leadOf(cue, target, context),
            clicks: targetMs === null ? [] : clicksOf(cue, target, context).map(({ ms, accent }) => ({ before: (targetMs - ms) / context.speed, accent })),
        };
    }

    /** Hear a cue now. @returns Why it cannot be heard as asked, empty when it can */
    async preview(cue: Cue): Promise<string> {
        this.stopPreview();
        await this.wake();
        await this.voices.prepare([cue]);
        const voice = cue.voice ? this.voices.get(cue) : null;
        const level = cue.volume / 100;
        const { leadMs, clicks } = this.shape(cue);
        // As in the music: the clicks count to the place of the cue
        const target = clickClock.now() + 20 + Math.max(leadMs, ...clicks.map(({ before }) => before));
        const stops = clicks.map(({ before, accent }) => clickClock.beat(target - before, level, accent));
        if (voice) {
            stops.push(clickClock.voice(voice.buffer, target - leadMs, level));
        } else if (cue.tone) {
            stops.push(clickClock.tone(target - leadMs, level));
        }
        this.stopPreview = () => stops.forEach((stop) => stop());
        return cue.voice && !voice ? this.voices.statusOf(cue).error || "The voice is not ready" : !cue.voice && !cue.tone && !cue.clicks ? "This cue is only shown" : "";
    }
}
