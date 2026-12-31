/// <reference lib="dom" />
/**
 * Count-in (R14).
 *
 * alphaTab only counts one bar, and only with the synthesizer, so every source
 * uses this one. The clicks are scheduled on the audio clock, not with timers.
 */
import { audioContext } from "@/audio/context.ts";
import { clamp } from "@/shared/math.ts";

export const MAX_COUNT_IN_BARS = 8;

export interface CountInSettings {
    enabled: boolean;
    /** Last positive value, 1 to 8 */
    bars: number;
    /** Whether the same count comes back on every lap of a loop */
    lapMode: "same" | "none";
}

/** Saved settings of any version. The clicks and the lap bars that older ones had are no longer used. */
export function readCountIn(enabled: unknown, saved: { bars?: unknown; lapMode?: unknown } | null | undefined): CountInSettings {
    return { enabled: enabled === true, bars: clampCountInBars(saved?.bars ?? 1), lapMode: saved?.lapMode === "none" ? "none" : "same" };
}

export function clampCountInBars(value: unknown): number {
    const bars = Math.round(Number(value));
    return Number.isFinite(bars) ? clamp(bars, 1, MAX_COUNT_IN_BARS) : 1;
}

/** Resolve the settings to bars. Without an initial count-in there is none between laps. */
export function resolveCountInBars(settings: CountInSettings): { initial: number; lap: number } {
    if (!settings.enabled) {
        return { initial: 0, lap: 0 };
    }
    return { initial: settings.bars, lap: settings.lapMode === "same" ? settings.bars : 0 };
}

export interface CountInBeat {
    /** Milliseconds from the first click */
    at: number;
    /** One-based */
    bar: number;
    /** One-based */
    beat: number;
    accent: boolean;
}

export interface CountInPlan {
    bars: number;
    beatsPerBar: number;
    beats: CountInBeat[];
    durationMs: number;
}

export interface CountInMeter {
    numerator: number;
    denominator: number;
    /** Written tempo at the destination, in quarter notes per minute */
    bpm: number;
    /** Playback speed, 1 is normal */
    speed: number;
    /** Part of the bar, from 0 to 1, that is already over where the music starts */
    into?: number;
}

/** A start this close to a click is on it, in clicks */
const ON_CLICK = 0.05;

/**
 * Always whole bars. In 6/8, 9/8 and 12/8 it counts dotted quarters (Q07).
 * Before a note in the middle of a bar, the accents stay on the first beat.
 */
export function planCountIn(bars: number, meter: CountInMeter): CountInPlan {
    const { numerator, denominator, into = 0 } = meter;
    const isCompound = denominator >= 8 && numerator > 3 && numerator % 3 === 0;
    const beatsPerBar = isCompound ? numerator / 3 : numerator;
    const barMs = (60000 / (meter.bpm * meter.speed)) * (4 / denominator) * numerator;
    const beatMs = barMs / beatsPerBar;
    const total = bars * beatsPerBar;

    const exact = into * beatsPerBar;
    const nearest = Math.round(exact);
    const target = Math.abs(exact - nearest) < ON_CLICK ? nearest : exact;
    const first = Math.ceil(target);

    const beats: CountInBeat[] = [];
    for (let i = 0; i < total; i++) {
        const beat = (first + i) % beatsPerBar;
        beats.push({ at: (first - target + i) * beatMs, bar: Math.floor(i / beatsPerBar) + 1, beat: beat + 1, accent: beat === 0 });
    }
    return { bars, beatsPerBar, beats, durationMs: bars * barMs };
}

/** Where the clicks sound and what time it is there, in milliseconds. */
export interface ClickClock {
    ready(): Promise<void>;
    now(): number;
    /** Schedule a click. Returns a function that cancels it. A soft one goes between beats. */
    click(at: number, accent: boolean, soft?: boolean): () => void;
    /** The selected sync mark during a preview. */
    mark?(at: number): () => void;
    /** Time from the clock to the ears, in milliseconds */
    latency(): number;
}

export interface CountInCallbacks {
    /** The count is scheduled and the music starts at that time of the clock */
    onScheduled?: (musicAt: number) => void;
    onBeat?: (beat: CountInBeat) => void;
    /** The last beat is over: the music starts now */
    onFinished: () => void;
}

/** Room for the first click to be scheduled in time */
const LEAD_MS = 40;

export class CountIn {
    private run = 0;
    private timers = new Set<ReturnType<typeof setTimeout>>();
    private clicks: (() => void)[] = [];
    private active = false;

    constructor(private clock: ClickClock) {}

    /** Between the start and the last click, or a cancel */
    get isCountingIn() {
        return this.active;
    }

    /** Does nothing while another count-in is running: cancel that one first. */
    async start(plan: CountInPlan, callbacks: CountInCallbacks): Promise<void> {
        if (this.active) {
            return;
        }
        this.active = true;
        const run = ++this.run;

        await this.clock.ready();
        if (run !== this.run) {
            return;
        }

        const start = this.clock.now() + LEAD_MS;
        callbacks.onScheduled?.(start + plan.durationMs);
        for (const beat of plan.beats) {
            this.clicks.push(this.clock.click(start + beat.at, beat.accent));
            this.at(start + beat.at, () => callbacks.onBeat?.(beat));
        }
        this.at(start + plan.durationMs, () => {
            this.reset();
            callbacks.onFinished();
        });
    }

    /** Stop counting. Clicks that have not sounded yet never will. */
    cancel(): void {
        this.run++;
        this.clicks.forEach((cancelClick) => cancelClick());
        this.reset();
    }

    private reset(): void {
        this.timers.forEach(clearTimeout);
        this.timers.clear();
        this.clicks = [];
        this.active = false;
    }

    /** Run at a time of the clock. Timers can fire early, so check and wait for the rest. */
    private at(time: number, action: () => void): void {
        const timer = setTimeout(() => {
            this.timers.delete(timer);
            if (time - this.clock.now() > 1) {
                this.at(time, action);
            } else {
                action();
            }
        }, Math.max(0, time - this.clock.now()));
        this.timers.add(timer);
    }
}

/** The click of the metronome of alphaTab, taken from Sonivox, so that both sound the same */
const CLICK_URL = new URL("../../audio/metronome.wav", import.meta.url).href;

class WebAudioClock implements ClickClock {
    private sound: AudioBuffer | null = null;
    private loading: Promise<void> | null = null;
    private context: AudioContext | null = null;
    private output: GainNode | null = null;
    private guide: GainNode | null = null;
    private level = 1;
    private guideLevel = 1;
    private isRunning = false;
    private keptAwakeBy = new Set<string>();
    private hum: ConstantSourceNode | null = null;

    /**
     * After 30 s of pure silence Chromium leaves the speakers and its clock loses seconds, while the music goes on.
     * A signal that nobody can hear prevents it. Only while it is needed, because it also keeps the computer awake.
     */
    keepAwake(who: "music" | "listening", isKept: boolean): void {
        if (isKept) {
            this.keptAwakeBy.add(who);
        } else {
            this.keptAwakeBy.delete(who);
        }
        this.hold();
    }

    /** For the microphone, which has to share the clock. Null before the first sound. */
    get audio(): AudioContext | null {
        return this.context;
    }

    private hold(): void {
        if (!this.keptAwakeBy.size) {
            this.hum?.stop();
            this.hum?.disconnect();
            this.hum = null;
        } else if (this.context && !this.hum) {
            this.hum = this.context.createConstantSource();
            this.hum.offset.value = 0.00001;
            this.hum.connect(this.context.destination);
            this.hum.start();
        }
    }

    async ready(): Promise<void> {
        try {
            if (!this.context) {
                this.context = audioContext();
                this.output = this.context.createGain();
                this.output.gain.value = this.level;
                this.output.connect(this.context.destination);
                this.guide = this.context.createGain();
                this.guide.gain.value = this.guideLevel;
                this.guide.connect(this.context.destination);
                this.hold();
            }
            // Without a user gesture yet, resume() may never settle
            await Promise.race([this.context.resume(), new Promise((resolve) => setTimeout(resolve, 300))]);
            await (this.loading ??= this.load(this.context));
        } catch (e) {
            console.error("The count-in has no sound", e);
        }
        this.isRunning = this.context?.state === "running";
    }

    private async load(context: AudioContext): Promise<void> {
        try {
            this.sound = await context.decodeAudioData(await (await fetch(CLICK_URL)).arrayBuffer());
        } catch (e) {
            this.loading = null;
            throw e;
        }
    }

    /** Amplitude of the clicks, 0 to 1. Also of the ones already scheduled. */
    setLevel(level: number): void {
        this.level = level;
        this.output?.gain.setTargetAtTime(level, this.context!.currentTime, 0.003);
    }

    /** Amplitude of the cues, 0 to 1. Also of the ones that are sounding. */
    setGuideLevel(level: number): void {
        this.guideLevel = level;
        this.guide?.gain.setTargetAtTime(level, this.context!.currentTime, 0.003);
    }

    /** Short sound of a cue, unlike the clicks. */
    tone(at: number, level: number): () => void {
        if (!this.isRunning) {
            return () => {};
        }
        const oscillator = this.context!.createOscillator();
        oscillator.type = "triangle";
        oscillator.frequency.setValueAtTime(660, at / 1000);
        oscillator.frequency.setValueAtTime(990, at / 1000 + 0.06);
        return this.playGuide(oscillator, at, 0.12, 0.5 * level);
    }

    /** A beat before a cue: drier than the tone, lower than the metronome. The last one is an octave higher and longer. */
    beat(at: number, level: number, accent: boolean): () => void {
        if (!this.isRunning) {
            return () => {};
        }
        const oscillator = this.context!.createOscillator();
        oscillator.type = "square";
        oscillator.frequency.value = accent ? 1500 : 750;
        return this.playGuide(oscillator, at, accent ? 0.09 : 0.04, 0.4 * level);
    }

    /** A knock at full level whatever the volumes are, to measure the delay of the equipment. */
    knock(at: number): () => void {
        if (!this.isRunning) {
            return () => {};
        }
        const oscillator = this.context!.createOscillator();
        oscillator.type = "square";
        oscillator.frequency.value = 1500;
        return this.playGuide(oscillator, at, 0.04, 0.5, this.context!.destination);
    }

    voice(buffer: unknown, at: number, level: number): () => void {
        if (!this.isRunning) {
            return () => {};
        }
        const source = this.context!.createBufferSource();
        source.buffer = buffer as AudioBuffer;
        return this.playGuide(source, at, source.buffer.duration, level);
    }

    /**
     * A low, buzzing horn that holds a fifth. The metronome is a dry knock at 2000
     * and 3200 Hz, so register, timbre and length all tell this one apart.
     */
    mark(at: number): () => void {
        if (!this.isRunning) return () => {};
        const stops = [440, 660].map((frequency) => {
            const horn = this.context!.createOscillator();
            horn.type = "square";
            horn.frequency.value = frequency;
            return this.playGuide(horn, at, 0.45, 0.25, this.output!);
        });
        return () => stops.forEach((stop) => stop());
    }

    private playGuide(source: AudioScheduledSourceNode, at: number, duration: number, level: number, output: AudioNode = this.guide!): () => void {
        const context = this.context!;
        const gain = context.createGain();
        const start = Math.max(at / 1000, context.currentTime);
        // Short ramps: a sound that starts or ends at once clicks
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(level, start + 0.004);
        gain.gain.setValueAtTime(level, Math.max(start + 0.004, start + duration - 0.01));
        gain.gain.linearRampToValueAtTime(0, start + duration);
        source.connect(gain).connect(output);
        source.start(start);
        source.stop(start + duration + 0.01);
        source.onended = () => gain.disconnect();
        return () => {
            const now = context.currentTime;
            if (now >= start + duration) {
                return;
            }
            gain.gain.cancelScheduledValues(now);
            gain.gain.setTargetAtTime(0, now, 0.004);
            source.stop(now + 0.03);
        };
    }

    now(): number {
        return this.isRunning ? this.context!.currentTime * 1000 : performance.now();
    }

    latency(): number {
        return this.isRunning ? (this.context!.outputLatency || this.context!.baseLatency || 0) * 1000 : 0;
    }

    /** The first beat of a bar is louder and a bit higher, the clicks between beats quieter. */
    click(at: number, accent: boolean, soft = false): () => void {
        if (!this.isRunning || !this.sound) {
            return () => {};
        }
        const context = this.context!;
        const source = context.createBufferSource();
        const gain = context.createGain();
        source.buffer = this.sound;
        source.playbackRate.value = accent ? 1.2 : 1;
        gain.gain.value = accent ? 1.5 : soft ? 0.45 : 1;
        source.connect(gain).connect(this.output!);
        source.start(at / 1000);
        return () => {
            source.stop();
            source.disconnect();
        };
    }
}

/** Shared by the count-in and the click over recordings: one level for both. */
export const clickClock = new WebAudioClock();

export const countIn = new CountIn(clickClock);

export function setGuideLevel(level: number): void {
    clickClock.setGuideLevel(level);
}

export function setCountInLevel(level: number): void {
    clickClock.setLevel(level);
}
