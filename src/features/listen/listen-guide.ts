/// <reference lib="dom" />
/**
 * Listens to the musician while the music plays (F22): joins the input, what the score asks for and where the music is.
 * The page gives the score and draws the results.
 */
import { clamp } from "@/shared/math.ts";
import type { model } from "@coderline/alphatab";
import { clickClock } from "../player/count-in.ts";
import { chooseAudioInput, readAudioInput, watchAudioInput } from "../../audio/audio-input.ts";
import type { CueGuide, Scene } from "../cues/cue-guide.ts";
import { Capture, type Input, ListenError, listInputs, outputName } from "./listen-capture.ts";
import { BEATS, CLICKS, COUNT, type Equipment, findDelay, findPlayedDelay, MAX_DELAY_MS, PLAYED, readEquipment, saveEquipment } from "./listen-delay.ts";
import { type Comparison, DEFAULT_MARGINS, type Margins, Matcher, REACH_MS, type Target } from "./listen-match.ts";
import { type Judged, type LapSummary, summarize } from "./listen-summary.ts";
import { placeTargets, readSounds, type TargetPlace } from "./listen-targets.ts";
import { AROUND_MS, attackCents, judgeTechnique, MOST_MS, noteFor } from "./listen-technique.ts";
import { PitchClient } from "../pitch/pitch-client.ts";
import type { MusicPosition } from "../../audio/music-clock.ts";

/** Around the music, in real time: far enough for an early note, and for a slow equipment */
const AHEAD_MS = 700;
const BEHIND_MS = 500;
/** The detector can date an attack this much before the last sample */
const DETECTOR_MS = 40;
/** A stop this close to the end is the end */
const END_MS = 300;
/** A note of the app is still heard this long after it, and can be heard a bit before */
const TAIL_MS = 300;
const EARLY_MS = 60;
const SILENT = 0.003;
const CLIPPING = 0.985;
const SIGNAL_MS = 3000;
/** An analysis takes up to this long, and starts this long after an attack, once the mark is drawn */
const QUIET_MS = 220;
const AFTER_ATTACK_MS = 60;
const SUMMARY_MS = 250;
const MOST_LAPS = 50;
/** Clicks of the app that are heard through the headphones are not a coincidence from here on */
const LEAST_LEAKED = 3;

/** The app hears its own clicks, the musician plays with them, or are they heard with headphones */
export type Measure = "delay" | "play" | "leak";

const UNHEARD = {
    "too few": "Too few notes were heard. Check the level, and play one note with each click.",
    "uneven": "Your notes were too uneven to know the delay. Try again with one open string, right on each click.",
};

/** A measure of the delay as it goes, to be seen: when each click sounds and each note was heard */
export interface MeasureTrace {
    what: Measure;
    /** On the clock of the audio, in ms, as scheduled */
    clicks: number[];
    /** The first clicks are only heard */
    count: number;
    /** Heard, on the same clock */
    attacks: number[];
    /** Until a click comes out of the speakers */
    latency: number;
    /** The delay found when it is over, null without one. Undefined while it goes on. */
    result?: number | null;
}

export interface ListenState {
    status: "off" | "opening" | "on";
    /** Why it does not listen or judge, empty when it does */
    problem: string;
    inputs: Input[];
    /** The chosen one, empty for the one of the browser */
    inputId: string;
    channel: number;
    channels: number;
    /** In use */
    input: string;
    output: string;
    /** 0 to 1 */
    level: number;
    signal: "silent" | "good" | "clipping";
    /** Null until this input and output are measured together */
    equipment: Equipment | null;
    measuring: "" | Measure;
    /** What to do now while playing with the clicks */
    prompt: string;
    /** The last measure, kept until another one or until listening stops */
    trace: MeasureTrace | null;
    /** What came of the last measure */
    notice: string;
    margins: Margins;
    laps: LapSummary[];
}

const KEY = "listen-settings";

function readSettings(): { inputId: string; channel: number; margins: Margins } {
    let saved: { inputId?: unknown; channel?: unknown; margins?: Partial<Margins> } = {};
    try {
        saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") ?? {};
    } catch {
        // The usual ones
    }
    const { ms, cents, share } = saved.margins ?? {};
    return {
        // Shared with the Tuner
        ...readAudioInput(),
        margins: { ms: numberWithin(ms, 10, 120, DEFAULT_MARGINS.ms), cents: numberWithin(cents, 5, 50, DEFAULT_MARGINS.cents), share: numberWithin(share, 10, 50, DEFAULT_MARGINS.share) },
    };
}

/** A stored number kept in its range, or the usual one if it is not a number */
function numberWithin(value: unknown, min: number, max: number, usual: number): number {
    const number = Math.round(Number(value));
    return value !== undefined && Number.isFinite(number) ? clamp(number, min, max) : usual;
}

export function newListenState(): ListenState {
    return {
        ...readSettings(),
        status: "off",
        problem: "",
        inputs: [],
        channels: 1,
        input: "",
        output: "",
        level: 0,
        signal: "silent",
        equipment: null,
        measuring: "",
        prompt: "",
        trace: null,
        notice: "",
        laps: [],
    };
}

export interface ListenDriver {
    /** The one that the musician plays */
    track(): model.Track | undefined;
    /** Semitones added to what is heard */
    transpose(): number;
    /** Tracks of the synthesizer that sound. Null when a recording sounds, which can be anything. */
    audible(): model.Track[] | null;
    pause(): void;
    onResult(place: TargetPlace, comparison: Comparison): void;
    /** The results on the score are of another try */
    onClear(): void;
}

interface Timed<T> {
    ms: number;
    item: T;
}

interface Anchor {
    at: number;
    ms: number;
    speed: number;
    lap: number;
}

interface Lap {
    judged: Map<string, Judged>;
    extras: number[];
}

export class Listener {
    private capture: Capture;
    private matcher: Matcher;
    private unwatch: () => void;
    private scene: Scene | null = null;
    private targets: Timed<TargetPlace>[] = [];
    private sounds: { from: number; to: number; midi: number }[] | null = [];
    private isStale = true;
    private bounds = { startMs: 0, endMs: Infinity };
    /** By the key of its target */
    private places = new Map<string, { place: TargetPlace; lap: number }>();
    /** Keys expected since the music last started */
    private expected = new Set<string>();
    private laps = new Map<number, Lap>();
    /** Where the music was in the last seconds */
    private anchors: Anchor[] = [];
    /** The last one before a stop */
    private lastAnchor: Anchor | null = null;
    /** Stretches in which the musician was heard with music, on the clock */
    private spans: { from: number; to: number }[] = [];
    private speed = 1;
    /** The next start is another try */
    private isNew = true;
    private peaks: { at: number; peak: number }[] = [];
    /** Attacks heard while measuring the equipment */
    private measured: number[] | null = null;
    /** Silences the clicks of a measure, and its prompts */
    private endMeasure = () => {};
    private changedLaps = new Set<number>();
    private summaryTimer: ReturnType<typeof setTimeout> | undefined;
    private devicesChanged = () => this.checkDevices().catch(console.warn);
    /** Judges bends and vibratos, made with the first one */
    private analyzer: PitchClient | null = null;
    private unwatchInput: () => void;
    private techniqueTimers = new Set<ReturnType<typeof setTimeout>>();

    /** @param state Shown by the page. This one writes it. */
    constructor(private state: ListenState, private guide: CueGuide, private driver: ListenDriver) {
        this.matcher = new Matcher(state.margins, (comparison) => this.keep(comparison), (at) => this.keepExtra(at));
        this.capture = new Capture({
            onHeard: (heard, at) => {
                if (this.measured) {
                    if (heard.type === "attack") {
                        this.measured.push(at);
                    }
                } else if (this.isJudging) {
                    if (heard.type === "attack") {
                        this.matcher.attack(heard.id, at - this.delay);
                    } else {
                        this.matcher.pitch(heard.id, heard.hz, heard.isFinal);
                    }
                }
            },
            onUntil: (at, peak) => {
                this.showLevel(at, peak);
                if (this.isJudging) {
                    this.matcher.settle(at - this.delay - DETECTOR_MS);
                }
            },
            onGap: (from, to) => this.matcher.gap(from - this.delay, to - this.delay),
            onLost: () => {
                this.stop();
                this.state.problem = "The input was disconnected, so listening stopped. Nothing after that counts as missed.";
                this.devicesChanged();
            },
        });
        this.unwatch = guide.player.music.watch({
            onPlace: (position, now) => this.follow(position, now),
            onStop: () => this.cut(clickClock.now()),
            onMove: (isNew) => this.isNew ||= isNew,
        });
        this.unwatchInput = watchAudioInput((input) => this.followInput(input));
    }

    dispose(): void {
        this.unwatch();
        this.unwatchInput();
        this.stop();
        clearTimeout(this.summaryTimer);
        this.analyzer?.close();
        this.analyzer = null;
    }

    /** The track, its transposition, the mix or the bars changed. */
    refresh(): void {
        this.isStale = true;
    }

    /** Another track: what was judged is not of this one. */
    restart(): void {
        this.cut(-Infinity);
        this.isNew = true;
        this.laps.clear();
        this.places.clear();
        this.state.laps = [];
        this.refresh();
    }

    async toggle(): Promise<void> {
        if (this.state.status === "off") {
            await this.start();
        } else {
            this.stop();
        }
    }

    async start(): Promise<void> {
        const { state } = this;
        this.stop();
        state.problem = state.notice = "";
        state.status = "opening";
        try {
            if (!await this.capture.start(state.inputId, state.channel)) {
                return;
            }
            clickClock.keepAwake("listening", true);
            await this.guide.wake();
            navigator.mediaDevices.addEventListener("devicechange", this.devicesChanged);
            const { input, channels } = this.capture;
            if (!input) {
                return;
            }
            state.status = "on";
            state.input = input.name;
            state.channels = channels;
            await this.checkDevices();
        } catch (error) {
            this.stop();
            if (!(error instanceof ListenError)) {
                console.error(error);
            }
            state.problem = error instanceof Error ? error.message : String(error);
        }
    }

    stop(): void {
        this.capture.stop();
        this.techniqueTimers.forEach(clearTimeout);
        this.techniqueTimers.clear();
        clickClock.keepAwake("listening", false);
        navigator.mediaDevices?.removeEventListener("devicechange", this.devicesChanged);
        this.cut(-Infinity);
        this.matcher.clear();
        this.cancelMeasure();
        this.peaks = [];
        Object.assign(this.state, { status: "off", level: 0, signal: "silent", measuring: "", input: "", equipment: null, trace: null });
    }

    async choose(inputId: string): Promise<void> {
        this.state.inputId = inputId;
        chooseAudioInput({ inputId });
        if (this.state.status !== "off") {
            await this.start();
        }
    }

    setChannel(channel: number): void {
        this.state.channel = channel;
        this.capture.setChannel(channel);
        this.matcher.cancel();
        chooseAudioInput({ channel });
    }

    /** The Tuner chose another input or channel. */
    private followInput(input: { inputId: string; channel: number }): void {
        if (input.inputId !== this.state.inputId) {
            this.choose(input.inputId);
        }
        if (input.channel !== this.state.channel) {
            this.setChannel(input.channel);
        }
    }

    setMargins(margins: Partial<Margins>): void {
        const { ms, cents, share } = { ...this.state.margins, ...margins };
        this.state.margins = { ms: numberWithin(ms, 10, 120, DEFAULT_MARGINS.ms), cents: numberWithin(cents, 5, 50, DEFAULT_MARGINS.cents), share: numberWithin(share, 10, 50, DEFAULT_MARGINS.share) };
        this.matcher.margins = this.state.margins;
        this.save();
    }

    setDelay(ms: number): void {
        if (Number.isFinite(ms)) {
            this.setEquipment({ delayMs: clamp(Math.round(ms * 10) / 10, 0, MAX_DELAY_MS), leaks: this.state.equipment?.leaks ?? true });
        }
    }

    setLeaks(leaks: boolean): void {
        if (this.state.equipment) {
            this.setEquipment({ ...this.state.equipment, leaks });
        }
    }

    cancelMeasure(): void {
        this.finishMeasure();
        this.state.trace = null;
    }

    private finishMeasure(): void {
        this.endMeasure();
        this.measured = null;
        this.state.measuring = this.state.prompt = "";
    }

    /** The app clicks and listens. By itself it needs them loud, and the headphones on the microphone. */
    async measure(what: Measure): Promise<void> {
        const { state } = this;
        if (state.status !== "on" || state.measuring) {
            return;
        }
        this.driver.pause();
        this.cut(-Infinity);
        this.matcher.clear();
        state.measuring = what;
        state.notice = "";
        // Time to see the first bars come
        const lead = what === "play" ? 1600 : 1200;
        const start = clickClock.now() + lead;
        const times = what === "play" ? BEATS : CLICKS;
        const clicks = times.map((at) => start + at);
        state.trace = { what, clicks, count: what === "play" ? COUNT : 0, attacks: [], latency: clickClock.latency() };
        // The one of the state, so each note is seen as it is heard
        const attacks: number[] = this.measured = state.trace.attacks;
        const stops = clicks.map((at) => clickClock.knock(at));
        const timers: ReturnType<typeof setTimeout>[] = [];
        if (what === "play") {
            state.prompt = `Wait for ${COUNT} clicks…`;
            timers.push(...times.map((at, i) =>
                setTimeout(() => {
                    state.prompt = i < COUNT ? `Wait… ${i + 1} of ${COUNT}` : `Play! ${i - COUNT + 1} of ${PLAYED}`;
                }, lead + at)
            ));
        }
        const isDone = await new Promise<boolean>((resolve) => {
            timers.push(setTimeout(() => resolve(true), lead + times.at(-1)! + MAX_DELAY_MS + 100));
            this.endMeasure = () => {
                stops.forEach((stop) => stop());
                timers.forEach(clearTimeout);
                resolve(false);
            };
        });
        if (!isDone) {
            return;
        }
        this.finishMeasure();
        const trace = state.trace;
        if (what === "play") {
            const played = findPlayedDelay(clicks, attacks);
            if (trace) trace.result = typeof played === "string" ? null : played.ms;
            if (typeof played === "string") {
                state.notice = UNHEARD[played];
            } else {
                this.setEquipment({ delayMs: Math.round(played.ms * 10) / 10, leaks: played.leaks });
                state.notice = played.leaks
                    ? `The input hears the app, so the delay was taken from ${played.heard} of ${BEATS.length} clicks. Notes that the app plays too are not judged: mute that track, or stop the computer's sound from going into the input.`
                    : `Measured with ${played.heard} of ${PLAYED} notes.`;
            }
            return;
        }
        const delay = findDelay(clicks, attacks, what === "leak" ? LEAST_LEAKED : undefined);
        if (trace) trace.result = delay?.ms ?? null;
        if (what === "leak") {
            this.setLeaks(delay !== null);
            state.notice = delay ? "The input hears the app. Only notes that the app does not play can be judged." : "The input does not hear the app.";
        } else if (delay) {
            this.setEquipment({ delayMs: Math.round(delay.ms * 10) / 10, leaks: true });
            state.notice = `Heard ${delay.heard} of ${CLICKS.length} clicks.`;
        } else {
            state.notice = "The clicks were not heard well enough. Turn the volume up, or put the headphones on the microphone, and try again.";
        }
    }

    private get isJudging(): boolean {
        return this.state.status === "on" && this.state.equipment !== null && !this.measured;
    }

    private get delay(): number {
        return this.state.equipment?.delayMs ?? 0;
    }

    private save(): void {
        localStorage.setItem(KEY, JSON.stringify({ margins: this.state.margins }));
    }

    private setEquipment(equipment: Equipment | null): void {
        this.matcher.cancel();
        this.state.equipment = equipment;
        if (equipment && this.capture.input) {
            saveEquipment(this.capture.input.id, this.state.output, equipment);
        }
        this.matcher.leak = equipment?.leaks ? { pitches: (at) => this.pitchesAt(at) } : null;
    }

    /** Another input or output has another delay. */
    private async checkDevices(): Promise<void> {
        const [inputs, output] = [await listInputs(), await outputName()];
        const { state, capture } = this;
        state.inputs = inputs;
        if (state.status !== "on" || !capture.input) {
            return;
        }
        if (output !== state.output || !state.equipment) {
            state.output = output;
            const known = readEquipment(capture.input.id, output);
            this.matcher.cancel();
            this.state.equipment = known;
            this.matcher.leak = known?.leaks ? { pitches: (at) => this.pitchesAt(at) } : null;
        }
    }

    private showLevel(at: number, peak: number): void {
        this.peaks = [...this.peaks.filter((one) => one.at > at - SIGNAL_MS), { at, peak }];
        const top = Math.max(...this.peaks.map((one) => one.peak));
        this.state.level = peak;
        this.state.signal = top >= CLIPPING ? "clipping" : top < SILENT ? "silent" : "good";
    }

    /** Read again what the score asks for. */
    private prepare(scene: Scene): void {
        const track = this.driver.track();
        const { map, range } = scene;
        const timeline = scene.judged;
        this.scene = scene;
        this.isStale = false;
        this.targets = [];
        this.sounds = null;
        if (!track || !timeline) {
            return;
        }
        const transpose = this.driver.transpose();
        this.targets = placeTargets(track, map, transpose)
            .filter(({ tick }) => !range || (tick >= range.startTick && tick <= range.endTick))
            .flatMap((item) => {
                const ms = timeline.msAt(item.tick);
                return ms === null ? [] : [{ ms, item }];
            });
        this.bounds = {
            startMs: timeline.msAt(range?.startTick ?? 0) ?? 0,
            endMs: timeline.msAt(range ? range.endTick + 1 : map.bars.at(-1)?.end ?? 0) ?? Infinity,
        };
        const audible = this.driver.audible();
        this.sounds = audible && readSounds(audible, map, transpose).map(({ from, to, midi }) => ({ from: timeline.msAt(from) ?? 0, to: timeline.msAt(to) ?? 0, midi }));
    }

    /** The music is here now: the notes that come next are expected. */
    private follow(position: MusicPosition | null, now: number): void {
        const { scene, player: { music } } = this.guide;
        if (!this.isJudging || !scene) {
            return;
        }
        if (!position) {
            // It loads, or nobody knows where it is
            if (this.anchors.length) {
                this.cut(-Infinity);
            }
            return;
        }
        if (scene !== this.scene || this.isStale) {
            this.prepare(scene);
        }
        if (!scene.judged) {
            this.state.problem = "This recording has no confirmed sync marks, so there is nothing to compare with. Set them in Audio, or use the synthesizer.";
            return;
        }
        this.state.problem = "";
        if (this.isNew) {
            this.isNew = false;
            this.laps.clear();
            this.places.clear();
            this.state.laps = [];
            this.driver.onClear();
        }
        const { ms, speed } = position;
        if (speed !== this.speed) {
            this.cut(-Infinity);
            this.speed = speed;
        }
        const latency = scene.latency();
        const { lap, startedAt } = music;
        if (!this.anchors.length) {
            // From the first note, also when the count is still going on
            const from = startedAt !== null && now - startedAt < END_MS ? startedAt : now;
            this.spans = [...this.spans.slice(-9), { from: from - latency, to: Infinity }];
        }
        this.anchors = [...this.anchors.slice(-200), { at: now - latency, ms, speed, lap }];
        const since = this.spans.at(-1)!.from;
        // Marks that stop before the last bar do not say when it ends
        const length = Number.isFinite(this.bounds.endMs) ? this.bounds.endMs - this.bounds.startMs : 0;
        const next = music.isLooping && length ? [0, 1] : [0];
        this.matcher.expect(next.flatMap((more) =>
            this.between(ms - more * length - BEHIND_MS * speed, ms - more * length + AHEAD_MS * speed).flatMap(({ ms: target, item }): Target[] => {
                const at = now - latency + (target + more * length - ms) / speed;
                const key = `${lap + more}|${item.key}`;
                if (at < since - 5 && !this.expected.has(key)) {
                    return [];
                }
                this.expected.add(key);
                this.places.set(key, { place: item, lap: lap + more });
                const { midi, noPitch, noRhythm, isLoose } = item;
                return [{ key, at, midi, noPitch, noRhythm, isLoose }];
            })
        ));
    }

    private between(from: number, to: number): Timed<TargetPlace>[] {
        return this.targets.filter(({ ms }) => ms >= from && ms <= to);
    }

    /** The music stopped, jumped or is not known. At the end by itself, the last notes were still played. */
    private cut(now: number): void {
        const last = this.anchors.at(-1);
        this.anchors = [];
        this.expected.clear();
        if (!last) {
            return;
        }
        const at = now === -Infinity ? last.at : now;
        const isEnd = now !== -Infinity && last.ms + (at - last.at) * last.speed >= this.bounds.endMs - END_MS * last.speed;
        this.matcher.cancel(isEnd ? at + REACH_MS : undefined);
        this.spans.at(-1)!.to = at;
        this.lastAnchor = last;
    }

    /** Where the music was at a time of the clock. */
    private placeAt(at: number): { ms: number; lap: number } | null {
        const anchor = this.anchors.findLast((one) => one.at <= at) ?? this.anchors[0] ?? this.lastAnchor;
        if (!anchor) {
            return null;
        }
        const ms = anchor.ms + (at - anchor.at) * anchor.speed;
        const { startMs, endMs } = this.bounds;
        return ms >= endMs && this.guide.player.music.isLooping ? { ms: startMs + ms - endMs, lap: anchor.lap + 1 } : { ms, lap: anchor.lap };
    }

    private pitchesAt(at: number): Set<number> | null {
        const place = this.placeAt(at);
        if (!this.sounds || !place) {
            return null;
        }
        const early = EARLY_MS * this.speed;
        const tail = TAIL_MS * this.speed;
        return new Set(this.sounds.filter(({ from, to }) => from - early <= place.ms && to + tail >= place.ms).map(({ midi }) => midi));
    }

    private lapOf(number: number): Lap {
        let lap = this.laps.get(number);
        if (!lap) {
            this.laps.set(number, lap = { judged: new Map(), extras: [] });
            this.laps.delete(number - MOST_LAPS);
        }
        return lap;
    }

    private keep(comparison: Comparison): void {
        const known = this.places.get(comparison.target.key);
        if (!known) {
            return;
        }
        const { place, lap } = known;
        const judged = this.lapOf(lap).judged;
        // What came after the note rang stays when its rhythm or its pitch change
        const before = judged.get(place.key)?.comparison;
        if (before?.technique && !comparison.technique) {
            comparison = { ...comparison, technique: before.technique, ...before.technique.state !== "pending" && place.technique?.bend ? { pitch: before.pitch } : {} };
        }
        if (place.technique && !comparison.technique && "value" in comparison.timing) {
            comparison = { ...comparison, technique: { state: "pending" } };
            this.listenToTechnique(place, lap, comparison);
        }
        judged.set(place.key, { bar: place.bar, comparison });
        this.driver.onResult(place, comparison);
        this.tellLap(lap);
    }

    /** Once the note has rung, its piece goes to the analyzer: did it last, did the bend arrive in time, was there a vibrato? */
    private listenToTechnique(place: TargetPlace, lap: number, comparison: Comparison): void {
        const technique = place.technique!;
        const timeline = this.scene?.judged;
        const msOf = (ticks: number) => {
            const from = timeline?.msAt(place.tick);
            const to = timeline?.msAt(place.tick + ticks);
            return from == null || to == null ? null : (to - from) / this.speed;
        };
        const written = msOf(technique.ticks);
        if (written === null || !("value" in comparison.timing)) return;
        const lengthMs = Math.min(MOST_MS, written);
        const line = (technique.line ?? [[0, 0]]).flatMap(([tick, cents]): [number, number][] => {
            const ms = msOf(tick);
            return ms === null ? [] : [[Math.round(ms), cents]];
        });
        // On the clock of the input, where it was heard
        const attack = comparison.target.at + comparison.timing.value + this.delay;
        const end = attack + lengthMs + AROUND_MS;
        const latest = () => this.lapOf(lap).judged.get(place.key)?.comparison;
        const judged = (technique: Comparison["technique"], cents: number | null = null) => {
            const now = latest();
            if (now?.target.key !== comparison.target.key) return;
            const pitch: Comparison["pitch"] = cents === null ? now.pitch : { state: Math.abs(cents) <= this.state.margins.cents ? "hit" : "off", value: cents };
            this.keep({ ...now, pitch, technique });
        };
        let piece: { samples: Float32Array; rate: number } | null = null;
        const run = async () => {
            // Kept now, analyzed when the next attack is not near: its mark would come late (N09). In a fast run, at its end.
            piece ??= await this.capture.piece(attack - AROUND_MS, end);
            if (!piece) return judged({ state: "unjudged" });
            const quiet = this.untilQuiet();
            if (quiet > 0) return this.later(run, quiet);
            // The note as it was struck: its bend is measured from there, whatever the tuning of the guitar
            const pitch = latest()?.pitch;
            const tuning = pitch && "value" in pitch && Math.abs(pitch.value) < 60 && !technique.bend ? pitch.value : 0;
            try {
                this.analyzer ??= new PitchClient();
                const reports = await this.analyzer.measureNotes(piece.samples, piece.rate, [noteFor(technique, lengthMs)], tuning);
                judged(judgeTechnique(technique, reports[0], lengthMs, line), attackCents(technique, reports[0]));
            } catch (error) {
                console.warn(error);
                judged({ state: "unjudged" });
            }
        };
        this.later(run, Math.max(0, end - clickClock.now()) + 100);
    }

    private later(run: () => void, ms: number): void {
        const timer = setTimeout(() => {
            this.techniqueTimers.delete(timer);
            run();
        }, ms);
        this.techniqueTimers.add(timer);
    }

    /** How long until there is room for an analysis before the next attack: right after one there is */
    private untilQuiet(): number {
        const latency = this.scene?.latency() ?? 0;
        const now = clickClock.now() - latency;
        const anchor = this.anchors.at(-1);
        if (!anchor) return 0;
        const ms = anchor.ms + (now - anchor.at) * anchor.speed;
        const next = this.targets.find((target) => target.ms > ms);
        if (!next) return 0;
        const wait = (next.ms - ms) / anchor.speed;
        return wait < QUIET_MS ? wait + AFTER_ATTACK_MS : 0;
    }

    private keepExtra(at: number): void {
        const place = this.placeAt(at);
        // Before the music, as in the count, and after it, anybody can play
        if (!place || !this.scene?.judged || !this.spans.some(({ from, to }) => at >= from && at <= to)) {
            return;
        }
        const { judged, map } = this.scene;
        const bar = map.bars.findLast(({ start }) => (judged.msAt(start) ?? Infinity) <= place.ms) ?? map.bars[0];
        this.lapOf(place.lap).extras.push(bar.index);
        this.tellLap(place.lap);
    }

    /** Not for each note: the whole lap is counted again. */
    private tellLap(lap: number): void {
        this.changedLaps.add(lap);
        this.summaryTimer ??= setTimeout(() => {
            this.summaryTimer = undefined;
            const others = this.state.laps.filter(({ lap }) => this.laps.has(lap) && !this.changedLaps.has(lap));
            const changed = [...this.changedLaps].flatMap((number) => {
                const lap = this.laps.get(number);
                return lap ? [summarize(number, [...lap.judged.values()], lap.extras)] : [];
            });
            this.changedLaps.clear();
            this.state.laps = [...others, ...changed].filter(({ targets, extras }) => targets || extras).sort((a, b) => a.lap - b.lap);
        }, SUMMARY_MS);
    }
}
