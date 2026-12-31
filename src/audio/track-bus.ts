/**
 * Level and pan of each track inside alphaTab's synthesizer (R57, R58, R64), and
 * the sound of the instruments with strings.
 *
 * alphaTab only changes volume and mute live, at once, which clicks, and by MIDI
 * channel, which all the drum tracks share. Pan is read from the file only.
 * This runs in the synthesizer worker and takes over the last step of each
 * voice: alphaTab renders it in mono, and it is placed here with short ramps.
 *
 * Guitars and basses do not use the samples of the sound font: a model of the
 * string plays each note (`string-model.ts`), with the pitch, length and strength
 * that alphaTab gives it, and the notes of the track go together through its body
 * or amplifier (`string-rig.ts`). Each track has a room, which follows its
 * level and pan, and a limiter keeps their sum inside the output (`room.ts`).
 * The metronome stays out of both, dry and in the center.
 *
 * It relies on internals of alphaTab 1.8.4. `test/track-bus_test.ts` runs it
 * against the real synthesizer, so an update that breaks them does not go unseen.
 */
import { clamp } from "@/shared/math.ts";
import { ArticulationTable } from "./articulations.ts";
import { DrumKit } from "./drums.ts";
import { Notes } from "./notes.ts";
import { Rotor } from "./rotor.ts";
import { type RecordedVoice, type Recording, type RecordingName, recordingOf } from "./recordings.ts";
import { Doubler, type EngineMessage, type EngineStatus, type EnsembleVoice, type Impulse, RustVoice, StringBank, type StrokesMessage, type Tone } from "./hybrid.ts";
import type { TrackMix } from "./mixer.ts";
import { Glue, Limiter, Reverb } from "./room.ts";
import { PluckedString, profileOf, type StringProfile } from "./string-model.ts";
import { makeKit, makeRig, type RigKind } from "./string-rig.ts";

export const RAMP_SECONDS = 0.01;
/** `OutputMode.Mono` of alphaTab, which does not export it */
const MONO = 2;
/** `VoiceEnvelopeSegment.Release` */
const RELEASE = 6;
/** Bank of the drum kits */
const DRUMS = 128;
/** Level of a string model against the samples of the other instruments */
const STRING_LEVEL = 0.9;
/** Leave room for simultaneous attacks and the return of the amp effects. */
const RUST_OUTPUT = 0.62;

/** How much of each track goes to the room */
const SENDS: Record<RigKind | "drums" | "other", number> = {
    nylon: 0.28,
    steel: 0.26,
    jazz: 0.26,
    clean: 0.3,
    overdrive: 0.2,
    distortion: 0.17,
    bass: 0.04,
    acousticBass: 0.08,
    drums: 0.14,
    other: 0.24,
};
const ROOM_LEVEL = 0.4;

export interface MixMessage {
    cmd: "tabula.setMix";
    tracks: TrackMix[];
}

interface StringNote {
    model: PluckedString | RustVoice;
    profile: StringProfile;
    velocity: number;
}

interface Voice {
    playingPreset: number;
    playingKey: number;
    playIndex: number;
    noteGainDb: number;
    /** -0.5 to 0.5: where the sound font places this sample */
    region: { pan: number; attenuation: number };
    mixVolume: number;
    ampEnv: { segment: number };
    render(synth: { outputMode: number; outSampleRate: number }, buffer: Float32Array, offset: number, frames: number, isMuted: boolean): void;
    calcPitchRatio(pitchShift: number, outSampleRate: number): void;
    updatePitchRatio(channel: unknown, outSampleRate: number): void;
    playingChannel: number;
    end(outSampleRate: number): void;
    endQuick(outSampleRate: number): void;
    kill(): void;
    bus?: Bus | null;
    /** Set when a model plays the note instead of the sample */
    string?: StringNote | null;
    ensemble?: EnsembleVoice;
    /** It goes through the rotating speaker of its track */
    isOrgan?: boolean;
    /** A blow of the recorded kit, or a recorded note */
    recorded?: RecordedVoice;
    /** Semitones of the bends, slides and tuning, as alphaTab works them out */
    pitchShift?: number;
}

/** The parts of alphaTab's TinySoundFont that are used */
export interface Synthesizer {
    outSampleRate: number;
    activeVoiceCount: number;
    masterVolume: number;
    presets: { bank: number; presetNumber: number }[] | null;
    _voices: Voice[];
    _voicePlayIndex: number;
    _channels: { channelList: unknown[] } | null;
    synthesize(buffer: Float32Array, offset: number, frames: number): unknown;
    noteOn(preset: number, key: number, velocity: number): void;
    processMidiMessage(event: { track?: number; tick?: number; channel?: number; noteKey?: number; value?: number }): void;
}

/** A value that moves in a straight line to its target. */
class Ramp {
    /** At the start and at the end of the current block */
    from: number;
    to: number;
    private step = 0;

    constructor(private target: number) {
        this.from = this.to = target;
    }

    aim(target: number, frames: number): void {
        this.target = target;
        this.step = Math.abs(target - this.to) / frames;
    }

    advance(frames: number): void {
        this.from = this.to;
        const left = this.target - this.to;
        const most = this.step * frames;
        this.to = Math.abs(left) <= most * 1.0001 ? this.target : this.to + Math.sign(left) * most;
    }
}

/** Raised tracks can go over what the output takes. Their peaks bend here instead of breaking. */
const KNEE = 0.85;
export function soften(sample: number): number {
    const size = Math.abs(sample);
    return size <= KNEE ? sample : Math.sign(sample) * (KNEE + (1 - KNEE) * Math.tanh((size - KNEE) / (1 - KNEE)));
}

/** Tonewheel organs of General MIDI. The others have pipes or reeds */
const isOrgan = (program: number) => program >= 16 && program <= 18;

interface Bus {
    track: number;
    insert?: StringBank;
    level: Ramp;
    pan: Ramp;
    /** The notes of the string models, before the rig, the level and the pan */
    mono: Float32Array;
    /** What the track gives, placed and at its level */
    stereo: Float32Array;
    rig: ((x: number) => number) | null;
    rigKind: RigKind | null;
    /** The equalizer of a drum kit, on both sides */
    kit: ((stereo: Float32Array, frames: number) => void) | null;
    send: number;
    /**
     * Its own room, fed before the level and placed with it, so that a muted track is silent at once
     * and one at a side stays there, as the mix asks. Null with `room: false`.
     */
    room: Reverb | null;
    /** What goes into the room, before the level */
    roomIn: Float32Array;
    /** The second take of a driven guitar, and both sides of it */
    doubler?: Doubler;
    wide?: Float32Array;
    /** The speaker of a tonewheel organ, what goes into it, and how much it is overdriven */
    rotor?: Rotor;
    organ?: Float32Array;
    drive?: number;
}

/**
 * Constant power: 1/0 on the left, 0.707/0.707 in the center, 0/1 on the right.
 * A sample that the sound font places aside closes in as the track moves away
 * from the center, so nothing is lost at the ends.
 */
export function panGains(pan: number, samplePan = 0): [left: number, right: number] {
    const position = clamp(pan + 2 * samplePan * (1 - Math.abs(pan)), -1, 1);
    return [Math.sqrt((1 - position) / 2), Math.sqrt((1 + position) / 2)];
}

export interface BusOptions {
    /** The room around the tracks. The tests of the mix turn it off to measure each track alone. */
    room?: boolean;
    /** Guitars and basses with the samples of the sound font, as before the string models */
    samples?: boolean;
    route?: (status: EngineStatus) => void;
}

export class TrackBuses {
    private buses: Bus[] = [];
    private mix: TrackMix[] = [];
    private master = new Ramp(1);
    private synth: Synthesizer | null = null;
    private scratch = new Float32Array(64);
    private sides = new Float32Array(128);
    private frames = 64;
    private music = new Float32Array(128);
    private roomOut = new Float32Array(128);
    private clicks = new Float32Array(128);
    private limiter: Limiter | null = null;
    private glue: Glue | null = null;
    private rate = 44100;
    /** Palm mutes, harmonics and the like of the notes, by the page */
    readonly articulations = new ArticulationTable();

    constructor(private options: BusOptions = {}) {}

    private hybrid = false;
    private bank?: StringBank;
    private recordings = new Map<RecordingName, Recording>();
    private kit?: DrumKit;
    private notes = new Map<RecordingName, Notes>();
    private forced = new Set<number>();
    private routes = new Map<number, EngineStatus>();
    private noteTrack: number | null = null;

    private report(track: number, route: string, program?: number) {
        const previous = this.routes.get(track);
        if (previous?.route === route && previous.program === program) return;
        const status: EngineStatus = { cmd: "tabula.route", track, route, program };
        this.routes.set(track, status);
        this.options.route?.(status);
    }

    private fallback(reason: string) {
        if (this.bank) this.bank.invalid = true;
        for (const bus of this.buses) if (bus) bus.insert = undefined;
        this.bank = undefined;
        this.routes.clear();
        this.report(-1, "SoundFont · " + reason);
    }

    setEngine(message: EngineMessage) {
        this.stopModels();
        this.hybrid = message.enabled;
        this.forced = new Set(message.forced);
        this.routes.clear();
        this.bank = undefined;
        for (const bus of this.buses) if (bus) bus.insert = undefined;
        if (!this.hybrid) return;
        const { module, score } = message;
        if (!module || !score || (!score.tuning.length && !message.ensemble)) {
            this.report(-1, message.error ?? "SoundFont");
            return;
        }
        try {
            this.bank = new StringBank(module, score, this.rate, message.ensemble);
            for (const [track, tone] of Object.entries(message.tones ?? {})) this.bank.setTone(Number(track), tone, message.impulses?.[Number(track)]);
            this.report(-1, "Hybrid · ready");
        } catch {
            this.fallback("Rust unavailable");
        }
    }

    /** From then on, the Rust engine plays that instrument with its recording. */
    setRecording(name: RecordingName, recording: Recording) {
        this.recordings.set(name, recording);
        if (name === "drums") this.kit = new DrumKit(recording, this.rate);
        else this.notes.set(name, new Notes(name, recording, this.rate));
    }

    setStrokes(message: StrokesMessage) {
        this.bank?.setStrokes(message);
    }

    setTone(track: number, tone?: Tone, impulse?: Impulse) {
        try {
            this.bank?.setTone(track, tone, impulse);
        } catch {
            this.fallback("Rust insert failed");
        }
    }

    setMix(tracks: TrackMix[]): void {
        this.mix = tracks;
        this.buses.forEach((_, track) => this.aim(track));
    }

    private stopModels() {
        for (const voice of this.synth?._voices ?? []) {
            if (voice.ensemble || voice.recorded || voice.string?.model instanceof RustVoice) {
                voice.string = null;
                voice.kill();
            }
        }
    }

    /** After a stop: the room and the bodies do not ring on when the music starts again. */
    silence(): void {
        this.limiter?.clear();
        this.glue?.clear();
        this.stopModels();
        this.bank?.clear();
        for (const bus of this.buses) {
            if (bus) {
                bus.room?.clear();
                bus.rig = bus.rigKind ? makeRig(bus.rigKind, this.rate) : null;
                bus.kit = bus.kit ? makeKit(this.rate) : null;
            }
        }
    }

    /** Take over a synthesizer. Again with the same one it does nothing. */
    attach(synth: Synthesizer): void {
        if (this.synth === synth) {
            return;
        }
        this.synth = synth;
        this.rate = synth.outSampleRate;
        for (const [name, recording] of this.recordings) this.setRecording(name, recording);
        this.limiter = new Limiter(this.rate);
        this.glue = new Glue(this.rate);
        this.attachMaster(synth);
        // Track of the note that is starting, null for the metronome
        let track: number | null = null;
        let technique = 0;
        let tick = -1;
        let channel = -1;
        let noteKey = -1;
        // Notes of the same track that start together are a chord, and the pick goes across them
        let chord = { bus: null as Bus | null, tick: -1, count: 0 };

        const { processMidiMessage, noteOn, synthesize } = synth;
        synth.processMidiMessage = (event) => {
            track = event.track ?? null;
            tick = event.tick ?? -1;
            channel = event.channel ?? -1;
            noteKey = event.noteKey ?? -1;
            technique = track !== null && event.noteKey !== undefined ? this.articulations.find(track, tick, event.noteKey) : 0;
            const { value } = event;
            const pitch = value === undefined || track === null || this.forced.has(track) ? undefined : this.bank?.pitch(track, tick, channel, noteKey);
            if (pitch !== undefined) event.value = pitch * 2 ** 32;
            try {
                processMidiMessage.call(synth, event);
            } finally {
                if (pitch !== undefined) event.value = value;
            }
            track = null;
            technique = 0;
        };
        synth.noteOn = (preset, key, velocity) => {
            const note = synth._voicePlayIndex;
            this.noteTrack = track;
            try {
                noteOn.call(synth, preset, key, velocity);
            } finally {
                this.noteTrack = null;
            }
            // Voices are reused, so the metronome has to clear it
            const bus = track === null ? null : this.bus(track);
            const font = synth.presets?.[preset];
            const isDrums = !!font && font.bank >= DRUMS;
            let profile = bus && font && !isDrums && !this.options.samples ? profileOf(font.presetNumber) : null;
            const bank = track !== null && !this.forced.has(track) ? this.bank : undefined;
            // Match generated fingering against the original MIDI key. The voice
            // pitch already includes the player's live transposition.
            const finger = bank && track !== null && profile && font?.bank === 0 ? bank.find(track, tick, channel, noteKey) : undefined;
            if (this.hybrid && !finger) profile = null;
            let route = "SoundFont";
            if (bus) {
                bus.send = SENDS[profile?.rig ?? (isDrums ? "drums" : "other")];
                // The recorded kit already has the sound of its microphones
                if (isDrums) bus.kit = bank?.ensembleBuffer && this.kit?.plays(font.presetNumber, 36) ? null : bus.kit ?? makeKit(this.rate);
                if (profile && bus.rigKind !== profile.rig) {
                    bus.rigKind = profile.rig;
                    bus.rig = makeRig(profile.rig, this.rate);
                }
            }
            let isPlayed = false;
            let triedEnsemble = false;
            for (const voice of synth._voices) {
                if (voice.playIndex === note && voice.playingPreset !== -1) {
                    if (!Object.hasOwn(voice, "render")) {
                        this.attachVoice(voice);
                        // Its first pitch was worked out before
                        const channel = synth._channels?.channelList[voice.playingChannel];
                        if (channel) {
                            voice.updatePitchRatio(channel, synth.outSampleRate);
                        }
                    }
                    voice.bus = bus;
                    voice.string = null;
                    voice.ensemble?.dispose();
                    voice.ensemble = undefined;
                    voice.recorded = undefined;
                    const seed = ((Math.max(0, tick) * 131 + (isDrums ? noteKey : key)) * 31 + (track ?? 0)) | 0;
                    if (bank?.ensembleBuffer && bus && font && !profile && (font.bank === 0 || isDrums)) {
                        if (isPlayed) {
                            voice.kill();
                            continue;
                        }
                        // Only the first layer decides the route. If it cannot
                        // start, every layer of this note stays on SoundFont.
                        if (triedEnsemble) continue;
                        triedEnsemble = true;
                        if (isDrums && this.kit?.plays(font.presetNumber, noteKey)) {
                            const played = bank.blow(bus.track, tick, velocity, seed);
                            voice.recorded = this.kit.start(bus.track, noteKey, played.velocity, tick, played.wait);
                            isPlayed = true;
                            route = "Rust · ensemble";
                            continue;
                        }
                        const notes = isDrums ? undefined : this.notes.get(recordingOf(font.presetNumber)!);
                        if (notes) {
                            const played = bank.blow(bus.track, tick, velocity, seed);
                            voice.recorded = notes.start(this.hzOf(voice), Math.min(1, played.velocity), played.wait);
                            isPlayed = true;
                            route = "Rust · ensemble";
                            continue;
                        }
                        try {
                            voice.ensemble = bank.startEnsemble(bus.track, font.presetNumber, isDrums ? noteKey : key, this.hzOf(voice), velocity, seed, isDrums, tick);
                            if (voice.ensemble) {
                                isPlayed = true;
                                if (!isDrums && isOrgan(font.presetNumber)) {
                                    bus.rotor ??= new Rotor(this.rate);
                                    bus.rotor.strike();
                                    bus.drive = font.presetNumber === 18 ? 0.9 : 0.25;
                                }
                                voice.isOrgan = !isDrums && isOrgan(font.presetNumber);
                                route = "Rust · ensemble";
                                continue;
                            }
                        } catch {
                            this.fallback("Rust attack failed");
                        }
                    }
                    if (profile) {
                        // One string for each note, although the sound font layers several samples
                        if (isPlayed) {
                            voice.kill();
                            continue;
                        }
                        isPlayed = true;
                        chord = chord.bus === bus && chord.tick === tick && tick >= 0 ? { ...chord, count: chord.count + 1 } : { bus, tick, count: 0 };
                        // The same note of the score sounds the same each time it is played, also lap after lap of a loop
                        if (bank && finger && font && bus) {
                            try {
                                bank.setProgram(bus.track, font.presetNumber);
                                bus.insert = bank;
                                const model = bank.start(finger, this.hzOf(voice), velocity, font.presetNumber, profile, seed);
                                voice.string = { model, profile, velocity };
                                route = "Rust";
                            } catch {
                                this.fallback("Rust attack failed");
                            }
                        } else {
                            this.startString(voice, profile, velocity, technique, chord.count * profile.strum * this.rate, seed);
                        }
                    }
                }
            }
            if (this.hybrid && track !== null) this.report(track, route, route === "Rust" ? font?.presetNumber : undefined);
        };
        synth.synthesize = (buffer, offset, frames) => {
            const bank = this.bank;
            const started = bank ? performance.now() : 0;
            for (const bus of this.buses) {
                bus?.level.advance(frames);
                bus?.pan.advance(frames);
            }
            this.begin(frames);
            const events = synthesize.call(synth, buffer, offset, frames);
            this.mixDown(buffer, offset, frames);
            this.applyMaster(buffer, offset, frames);
            for (let i = offset; i < offset + frames * 2; i++) buffer[i] = soften(buffer[i]);
            if (bank && bank === this.bank && bank.overBudget(frames, performance.now() - started)) this.fallback("CPU overload");
            return events;
        };
    }

    private startString(voice: Voice, profile: StringProfile, velocity: number, technique: number, wait: number, seed: number): void {
        const model = new PluckedString(this.rate);
        model.start(profile, this.hzOf(voice), velocity, seed, technique, wait);
        voice.string = { model, profile, velocity };
    }

    private hzOf(voice: Voice): number {
        return 440 * 2 ** ((voice.playingKey + (voice.pitchShift ?? 0) - 69) / 12);
    }

    private begin(frames: number): void {
        if (this.frames < frames || this.music.length < frames * 2) {
            this.frames = frames;
            this.music = new Float32Array(frames * 2);
            this.roomOut = new Float32Array(frames * 2);
            this.clicks = new Float32Array(frames * 2);
            for (const bus of this.buses) {
                if (bus) {
                    bus.mono = new Float32Array(frames);
                    bus.stereo = new Float32Array(frames * 2);
                    bus.roomIn = new Float32Array(frames);
                }
            }
        }
        this.music.fill(0);
        this.clicks.fill(0);
        for (const bus of this.buses) {
            bus?.mono.fill(0);
            bus?.stereo.fill(0);
            bus?.roomIn.fill(0);
        }
    }

    /** The tracks, their room and the clicks, into the output */
    private mixDown(buffer: Float32Array, offset: number, frames: number): void {
        const { music, roomOut } = this;
        for (const bus of this.buses) {
            if (!bus) {
                continue;
            }
            const { rig, mono, stereo, level, pan, roomIn } = bus;
            const isHeard = level.from !== 0 || level.to !== 0;
            if (rig) {
                // The rig keeps sounding while the track is muted, so that it comes back as it was
                const insert = bus.insert;
                const useRust = insert && !insert.invalid && insert === this.bank;
                if (useRust) {
                    try {
                        insert.process(bus.track, mono, frames);
                    } catch {
                        mono.fill(0);
                        this.fallback("Rust insert failed");
                    }
                }
                for (let i = 0; i < frames; i++) {
                    mono[i] = useRust ? mono[i] * RUST_OUTPUT : rig(mono[i]);
                    roomIn[i] += mono[i];
                }
                if (isHeard && useRust && insert.doubled(bus.track)) {
                    bus.doubler ??= new Doubler(this.rate);
                    if (!bus.wide || bus.wide.length < frames * 2) bus.wide = new Float32Array(frames * 2);
                    bus.doubler.process(mono, bus.wide, frames);
                    // Each side at the level a centered mono track gives
                    for (let i = 0; i < frames * 2; i++) bus.wide[i] *= Math.SQRT1_2;
                    this.placeSides(bus.wide, stereo, frames, level, pan);
                } else if (isHeard) {
                    this.place(mono, stereo, 0, frames, level, pan, 0);
                }
            }
            if (bus.rotor && bus.organ) {
                if (this.sides.length < frames * 2) this.sides = new Float32Array(frames * 2);
                bus.rotor.process(bus.organ, this.sides, frames, bus.drive ?? 0);
                // As one voice in the center
                for (let i = 0; i < frames * 2; i++) this.sides[i] *= Math.SQRT1_2;
                if (isHeard) this.placeSides(this.sides, stereo, frames, level, pan);
                bus.organ.fill(0);
            }
            if (this.options.room !== false) {
                const send = bus.send * ROOM_LEVEL;
                for (let i = 0; i < frames; i++) roomIn[i] *= send;
                bus.room ??= new Reverb(this.rate);
                if (bus.room.process(roomIn, roomOut, frames) && isHeard) {
                    this.placeSides(roomOut, stereo, frames, level, pan);
                }
            }
            bus.kit?.(stereo, frames);
            for (let i = 0; i < frames * 2; i++) {
                music[i] += stereo[i];
            }
        }
        if (this.bank && !this.bank.invalid && this.options.room !== false) this.glue?.process(music, frames);
        this.limiter?.process(music, 0, frames);
        for (let i = 0; i < frames * 2; i++) {
            buffer[offset + i] += music[i] + this.clicks[i];
        }
    }

    /** alphaTab changes the gain of the sounding notes at once. Ramp the whole output instead. */
    private attachMaster(synth: Synthesizer): void {
        let volume = synth.masterVolume;
        synth.masterVolume = 1;
        this.master = new Ramp(volume);
        Object.defineProperty(synth, "masterVolume", {
            get: () => volume,
            set: (value: number) => {
                volume = value;
                this.master = this.aimed(this.master, value);
            },
        });
    }

    private applyMaster(buffer: Float32Array, offset: number, frames: number): void {
        this.master.advance(frames);
        const { from, to } = this.master;
        if (from === 1 && to === 1) {
            return;
        }
        for (let i = 0; i < frames; i++) {
            const gain = from + (to - from) * (i / frames);
            buffer[offset + 2 * i] *= gain;
            buffer[offset + 2 * i + 1] *= gain;
        }
    }

    /** Adds a mono signal to a stereo one with the level and pan of the track, moving them along the block */
    private place(mono: Float32Array, stereo: Float32Array, offset: number, frames: number, level: Ramp, pan: Ramp, samplePan: number): void {
        const start = panGains(pan.from, samplePan);
        const end = pan.from === pan.to ? start : panGains(pan.to, samplePan);
        let left = start[0] * level.from;
        let right = start[1] * level.from;
        const leftStep = (end[0] * level.to - left) / frames;
        const rightStep = (end[1] * level.to - right) / frames;
        for (let i = 0; i < frames; i++) {
            stereo[offset + 2 * i] += mono[i] * left;
            stereo[offset + 2 * i + 1] += mono[i] * right;
            left += leftStep;
            right += rightStep;
        }
    }

    /** Adds a stereo signal with the level of the track, each side by its pan */
    private placeSides(input: Float32Array, stereo: Float32Array, frames: number, level: Ramp, pan: Ramp): void {
        const start = panGains(pan.from);
        const end = pan.from === pan.to ? start : panGains(pan.to);
        // Both at 1 in the center, so that the room keeps its width there
        let left = start[0] * Math.SQRT2 * level.from;
        let right = start[1] * Math.SQRT2 * level.from;
        const leftStep = (end[0] * Math.SQRT2 * level.to - left) / frames;
        const rightStep = (end[1] * Math.SQRT2 * level.to - right) / frames;
        for (let i = 0; i < frames; i++) {
            stereo[2 * i] += input[2 * i] * Math.min(1, left);
            stereo[2 * i + 1] += input[2 * i + 1] * Math.min(1, right);
            left += leftStep;
            right += rightStep;
        }
    }

    private attachVoice(voice: Voice): void {
        const { render, calcPitchRatio, end, endQuick, kill } = voice;
        voice.kill = () => {
            voice.ensemble?.dispose();
            voice.ensemble = undefined;
            voice.recorded = undefined;
            kill.call(voice);
        };
        voice.calcPitchRatio = (pitchShift, rate) => {
            voice.pitchShift = pitchShift;
            calcPitchRatio.call(voice, pitchShift, rate);
        };
        voice.end = (rate) => {
            voice.string?.model.release();
            voice.ensemble?.end();
            voice.recorded?.end(false);
            end.call(voice, rate);
        };
        voice.endQuick = (rate) => {
            // SoundFont exclusive groups share channel 10. A hi-hat on another
            // track must not choke a modeled hat. Rust handles its own groups.
            if ((voice.ensemble || voice.recorded) && this.noteTrack !== null && this.noteTrack !== voice.bus?.track) return;
            voice.string?.model.release(true);
            voice.ensemble?.end(true);
            voice.recorded?.end(true);
            endQuick.call(voice, rate);
        };
        voice.render = (synth, buffer, offset, frames, isMuted) => {
            const { bus, region, string, ensemble } = voice;
            if (string && bus) {
                if (!(string.model instanceof RustVoice)) {
                    this.renderString(voice, string, bus, frames);
                    return;
                }
                if (!string.model.bank.invalid) {
                    try {
                        this.renderString(voice, string, bus, frames);
                        return;
                    } catch {
                        string.model.bank.invalid = true;
                        if (this.bank === string.model.bank) this.fallback("Rust render failed");
                    }
                }
                // The original SoundFont region is still attached to this voice.
                voice.string = null;
            }
            if (!bus) {
                // The metronome, apart from the music
                render.call(voice, synth, this.clicks, 0, frames, isMuted);
                return;
            }
            if (this.scratch.length < frames) {
                this.scratch = new Float32Array(frames);
            }
            const { recorded } = voice;
            if (recorded) {
                if (voice.ampEnv.segment >= RELEASE) recorded.end(false);
                if (this.sides.length < frames * 2) this.sides = new Float32Array(frames * 2);
                const gain = 10 ** ((voice.noteGainDb + region.attenuation) / 20) / Math.max(recorded.velocity, 1e-3);
                const isAlive = recorded.render(this.sides, frames, gain, this.hzOf(voice));
                for (let i = 0; i < frames; i++) bus.roomIn[i] += (this.sides[2 * i] + this.sides[2 * i + 1]) / 2;
                if (bus.level.from !== 0 || bus.level.to !== 0) this.placeSides(this.sides, bus.stereo, frames, bus.level, bus.pan);
                if (!isAlive) voice.kill();
                return;
            }
            const mono = this.scratch.fill(0);
            // Muted tracks are rendered too: their notes are still there on return
            if (ensemble && !ensemble.bank.invalid) {
                try {
                    if (voice.ampEnv.segment >= RELEASE) ensemble.end();
                    const gain = 10 ** ((voice.noteGainDb + region.attenuation) / 20) / Math.max(ensemble.velocity, 1e-3);
                    if (!ensemble.render(mono, frames, this.hzOf(voice), gain)) {
                        voice.kill();
                    }
                } catch {
                    mono.fill(0);
                    this.fallback("Rust render failed");
                }
            }
            if (!ensemble || ensemble.bank.invalid) {
                voice.ensemble?.dispose();
                voice.ensemble = undefined;
                voice.mixVolume = 1;
                render.call(voice, { outputMode: MONO, outSampleRate: synth.outSampleRate }, mono, 0, frames, false);
            }
            for (let i = 0; i < frames; i++) bus.roomIn[i] += mono[i];

            if (ensemble && voice.isOrgan) {
                if (!bus.organ || bus.organ.length < frames) bus.organ = new Float32Array(frames);
                for (let i = 0; i < frames; i++) bus.organ[i] += mono[i];
                return;
            }
            const { level, pan } = bus;
            if (level.from === 0 && level.to === 0) {
                return;
            }
            this.place(mono, bus.stereo, 0, frames, level, pan, ensemble ? 0 : region.pan);
        };
    }

    private renderString(voice: Voice, string: StringNote, bus: Bus, frames: number): void {
        const { model, profile, velocity } = string;
        if (voice.ampEnv.segment >= RELEASE) {
            model.release();
        }
        const hz = this.hzOf(voice);
        model.tune(hz);
        // What alphaTab would give the sample: the velocity, the channel volume and expression, without what the font takes off this sample
        const gain = 10 ** ((voice.noteGainDb + voice.region.attenuation) / 20) / Math.max(velocity, 1e-3);
        model.render(bus.mono, frames, gain * profile.gain * STRING_LEVEL);
        if (model.isDone) {
            voice.string = null;
            voice.kill();
        }
    }

    private bus(track: number): Bus {
        const { level, pan } = this.targetOf(track);
        return this.buses[track] ??= {
            track,
            level: new Ramp(level),
            pan: new Ramp(pan),
            mono: new Float32Array(this.frames),
            stereo: new Float32Array(this.frames * 2),
            rig: null,
            rigKind: null,
            kit: null,
            send: SENDS.other,
            room: null,
            roomIn: new Float32Array(this.frames),
        };
    }

    private targetOf(track: number): TrackMix {
        return this.mix[track] ?? { level: 1, pan: 0 };
    }

    private aim(track: number): void {
        const bus = this.buses[track];
        const { level, pan } = this.targetOf(track);
        if (bus) {
            bus.level = this.aimed(bus.level, level);
            bus.pan = this.aimed(bus.pan, pan);
        }
    }

    /** Without sound there is nothing to smooth, and the next note must not start with the old value. */
    private aimed(ramp: Ramp, target: number): Ramp {
        if (!this.synth?.activeVoiceCount) {
            return new Ramp(target);
        }
        ramp.aim(target, RAMP_SECONDS * this.synth.outSampleRate);
        return ramp;
    }
}
