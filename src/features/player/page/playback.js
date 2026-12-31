// Playing the score: start, pause, the loop, the count-in, the speed and where the cursor goes.
// Methods of PlayerPage.vue: `this` is the page.
import { clamp } from "@/shared/math.ts";
import { notify } from "@kyvg/vue3-notification";
import { clickClock, countIn, planCountIn, resolveCountInBars } from "../count-in.ts";
import { loadLinearMidi } from "@/features/library/score-view.ts";
import { delayCursor, setAudioLatency } from "../cursor-delay.ts";
import { soundingTracks } from "../sounding.ts";
import { clampSpeed, stepBpm } from "../speed.ts";
import { Transport } from "../transport.ts";
import { keepDeviceAwake } from "@/audio/keep-device-awake.ts";
import { MAX_TRANSPOSE } from "@/features/rehearsal/controls.ts";
import { releaseWakeLock, requestWakeLock, Throttle } from "@/app/app.ts";
import { PlayerState, ScrollMode } from "./alpha-tab.js";

/** Typing a speed changes it once, when the musician stops */
const speedChange = new Throttle(1000);
/** Room between the header and the cursor when the page follows it */
const SCROLL_ROOM = 21;
/** The editor has its own header, of a fixed size */
const EDITOR_SCROLL_OFFSET = -70;

export const playbackMethods = {
    toggleCountIn() {
        this.countInSettings = { ...this.countInSettings, enabled: !this.countInSettings.enabled };
    },

    toggleMetronome() {
        if (this.metronomeReason) {
            notify({ type: "warn", title: "Metronome", text: this.metronomeReason });
            return;
        }
        this.enableMetronome = !this.enableMetronome;
    },

    /**
     * Turn the loop on or off. It comes back to the last one if the cursor
     * is inside, or takes the current bar. Turning it off lets the music go
     * on past the selection.
     */
    toggleLoop() {
        if (!this.api || !this.ready) {
            return;
        }
        this.isLooping = !this.isLooping;
        if (!this.isLooping) {
            this.selection.clearLoop();
        } else if (!this.api.playbackRange) {
            const map = this.getBarMap();
            const tick = this.api.tickPosition;
            const last = this._lastLoop && map.ticksOf(this._lastLoop);
            const bar = map.at(tick);
            if (last && tick >= last.startTick && tick <= last.endTick) {
                this.selection.setLoop(this._lastLoop);
            } else if (bar) {
                this.selection.setLoop({ from: bar.index, to: bar.index });
            }
        }
    },

    /** Selected bars right now. `loopBars` is updated later, and keys can come faster. */
    currentLoopBars() {
        const range = this.api?.playbackRange;
        return range ? this.getBarMap().loopOf(range) : null;
    },

    stepLoopNote(edge, delta) {
        this.selection?.stepNote(edge, delta, this.transport.state !== "ready");
    },

    /** How far over the cursor alphaTab stops when it scrolls: the header of the song and some room */
    scrollOffsetY() {
        return this.editing ? EDITOR_SCROLL_OFFSET : -(this.shownSongHeaderHeight + SCROLL_ROOM);
    },

    /** Start again from where the cursor is: every cue can come again. */
    restart() {
        this.guide?.player.moved();
        this.transport.restart();
    },

    goToSection(index) {
        const bar = this.getBarMap().first(index);
        if (!bar) {
            return;
        }
        if (this.loopBars && (index < this.loopBars.from || index > this.loopBars.to)) {
            notify({ type: "warn", text: "That section is outside the selected bars. Clear the selection to go there." });
            return;
        }
        this.seek(bar.start);
    },

    /** Move the cursor by hand. */
    seek(tick) {
        this.openPlace = null;
        this.api.tickPosition = tick;
        this.transport.moved();
        this.updateCursorInfo(tick);
    },

    returnToStart() {
        this.openPlace = null;
        this.guide?.player.moved();
        if (this.api && this.ready) {
            this.transport.returnToStart();
            this.updateCursorInfo(this.api.tickPosition);
        }
    },

    resumeFollow() {
        this.followCursor?.resume();
    },

    setSpeed(speed) {
        this.speed = clampSpeed(speed);
    },

    stepTempo(delta) {
        this.setSpeed(stepBpm(this.cursor.bpm, clampSpeed(this.speed), delta));
    },

    setLatency(value) {
        this.audioLatency = setAudioLatency(value);
        this.applyLatency();
    },

    /** Says why when the chosen recording cannot play. */
    canPlay() {
        if (!this.ready || !this.api) return false;
        if (this.isListening) {
            notify({ type: "warn", text: "Wait until it finishes listening to the video, or stop it." });
            return false;
        }
        // Without this the synthesizer would play in its place
        if (this._youtubeLoading && this.isVideo) {
            notify({ type: "warn", text: "The video is still loading." });
            return false;
        }
        if (this.mediaProblem?.isFatal) {
            notify({ type: "error", text: this.mediaProblem.text });
            return false;
        }
        return true;
    },

    playPause() {
        if (this.playing || this.canPlay()) this.transport.toggle();
    },

    play() {
        if (this.canPlay()) this.transport.start();
    },

    /** Also before the score is ready, when there is nothing to pause */
    pause() {
        if (this.ready && this.api) this.transport.pause();
    },

    updateSounding(tick) {
        const bar = this.getBarMap().at(tick);
        const next = bar && this.api.score ? soundingTracks(this.api.score.tracks, bar.index, tick - bar.start) : [];
        if (String(next) !== String(this.sounding)) this.sounding = next;
    },

    updateCursorInfo(tick) {
        const map = this.getBarMap();
        const bar = map.at(tick);
        if (!bar) {
            return;
        }
        const next = { bar: bar.index, bpm: map.tempoAt(tick), numerator: bar.numerator, denominator: bar.denominator };
        if (Object.keys(next).some((key) => next[key] !== this.cursor[key])) {
            this.cursor = next;
        }
    },

    /** Bars to count in. A muted player has nothing to count for. */
    getCountInBars() {
        return this.currentAudio === "none" || this.isPreviewing ? { initial: 0, lap: 0 } : resolveCountInBars(this.countInSettings);
    },

    createTransport() {
        return new Transport(
            {
                prepare: () => {
                    this.openPlace = null;
                    this.clearNotices();
                    keepDeviceAwake();
                    if (this.tab.cues?.length) {
                        this.guide?.wake();
                    }
                    this.api.settings.player.scrollMode = this.editing ? ScrollMode.Off : this.scrollMode;
                    this.api.updateSettings();

                    const range = this.api.playbackRange;
                    const tick = this.api.tickPosition;
                    return range && (tick < range.startTick || tick >= range.endTick) ? range.startTick : tick;
                },
                play: (from) => {
                    this.seekAfterPause = null;
                    // Pausing for the count-in makes alphaTab move to the previous beat
                    if (from !== null && Math.abs(this.api.tickPosition - from) > 10) {
                        this.api.tickPosition = from;
                    }
                    this._mediaStart = this.mediaSource && from !== null ? { at: performance.now(), ms: this.mediaSource.target } : null;
                    this.api.play();
                    // After a count it already knows
                    if (from !== null && !this.guide?.player.isStarting) {
                        this.guide?.starting(from);
                    }
                },
                pause: () => this.api.pause(),
                settle: (from, onSettled) => this.settleMedia(from, onSettled),
                countIn: (bars, from, onFinished) => this.playCountIn(bars, from, onFinished),
                cancelCountIn: () => {
                    countIn.cancel();
                    this.countInProgress = null;
                    this.countInNotice = "";
                },
                seekToStart: () => {
                    const start = this.api.playbackRange?.startTick ?? 0;
                    this.seekAfterPause = this.api.playerState === PlayerState.Playing ? start : null;
                    this.api.tickPosition = start;
                },
            },
            () => this.getCountInBars(),
            (state) => {
                this.isWaitingForMedia = state === "waiting";
                this.isCountingIn = state === "waiting" || state === "counting";
                this.playing = this.isCountingIn || state === "playing";
                clickClock.keepAwake("music", this.playing);
                if (state === "ready") {
                    this.guide?.player.moved();
                } else if (state !== "playing") {
                    this.guide?.player.pause();
                }
            },
        );
    },

    playCountIn(bars, from, onFinished) {
        const map = this.getBarMap();
        const bar = map.at(from);
        const isLoopStart = Math.abs(from - (this.api.playbackRange?.startTick ?? -Infinity)) <= 10;
        const into = bar && isLoopStart ? Math.max(0, from - bar.start) / (bar.end - bar.start) : 0;
        const plan = planCountIn(
            bars,
            { numerator: bar?.numerator ?? 4, denominator: bar?.denominator ?? 4, bpm: map.tempoAt(from), speed: clampSpeed(this.speed) / 100, into },
        );
        const show = (bar, beat) => {
            this.countInProgress = { bar, bars, beat, beatsPerBar: plan.beatsPerBar, durationMs: plan.durationMs };
        };
        show(1, plan.beats[0].beat);
        countIn.cancel();
        countIn.start(plan, {
            onScheduled: (musicAt) => this.guide?.startingAt(from, musicAt),
            onBeat: ({ bar, beat }) => show(bar, beat),
            onFinished: () => {
                this.countInProgress = null;
                this.countInNotice = "";
                onFinished();
            },
        });
    },

    /**
     * alphaTab repeats without a gap. With a count-in between laps it has to
     * stop at the end instead, and the transport starts the next lap.
     */
    applyLooping() {
        if (this.api) {
            const linear = this.isLooping && this.currentAudio === "synth" && !!this.writtenRoute;
            if (linear !== this.linearMidi && this.api.score) {
                const position = this.api.tickPosition;
                const previous = this.getBarMap();
                const bar = previous.at(position);
                const range = this.currentLoopBars();
                this.linearMidi = linear;
                if (linear) loadLinearMidi(this.api);
                else this.api.loadMidiForScore();
                const next = this.getBarMap().first(bar?.index);
                if (range) this.selection.setLoop(range);
                if (next) this.api.tickPosition = next.start + position - bar.start;
            }
            this.api.isLooping = this.isLooping && this.getCountInBars().lap === 0;
            this.refreshGuide();
        }
    },

    applyLatency() {
        this.undoCursorDelay?.();
        this.undoCursorDelay = delayCursor(this.api, () => this.transport?.state === "playing", this.audioLatency);
    },

    /** Plays the loop from its start. False without a loop, or when nothing can play. */
    playLoop() {
        const range = this.api?.playbackRange;
        if (!range || !this.canPlay()) return false;
        this.api.tickPosition = range.startTick;
        this.restart();
        return true;
    },

    /**
     * What tells a click on a beat from a drag over several: the beat under the pointer when it went down
     * and when it came up. A beat of each voice is its own object, so they are compared by their place.
     * @param target What alphaTab gives with beatMouseDown and beatMouseUp
     */
    beatPlace(target) {
        const beat = target?.beat ?? target;
        const bar = beat?.voice?.bar;
        return bar ? `${bar.index}:${beat.index}:${beat.absolutePlaybackStart}` : null;
    },

    /** It needs a gesture and some time, so it does not wait for Play. */
    wakeClock() {
        (this.guide?.wake() ?? clickClock.ready()).catch(console.warn);
    },

    /** Where the cursor was the last time. A loop keeps it inside. Null once it does not matter. */
    openTick() {
        const tick = this.openPlace && this.getBarMap().tickOf(this.openPlace);
        const range = this.api.playbackRange;
        return tick !== null && range && (tick < range.startTick || tick >= range.endTick) ? range.startTick : tick;
    },

    /** Take the cursor and the page to where they were the last time. */
    goToOpenPlace() {
        const tick = this.api?.score ? this.openTick() : null;
        if (tick === null) return;
        this.api.tickPosition = tick;
        this.updateCursorInfo(tick);
        // By the place of its bar, because the cursor takes a while to get there
        const show = () => {
            const bounds = this.openPlace && this.api?.boundsLookup?.findMasterBarByIndex(this.openPlace.bar)?.visualBounds;
            if (!bounds) return;
            const { top } = this.$refs.scoreElement.getBoundingClientRect();
            window.scrollBy({ top: top + bounds.y + bounds.h / 2 - window.innerHeight / 2, behavior: "instant" });
        };
        if (this.api.boundsLookup?.isFinished) show();
        else {
            const stop = this.api.postRenderFinished.on(() => {
                stop();
                show();
            });
        }
    },

    /**
     * A new recording or player starts at the first bar. The cursor goes back where it was when the song
     * opened, or else to the start of the loop.
     */
    returnToPlace() {
        const tick = (this.api?.score && this.openTick()) ?? this.api?.playbackRange?.startTick;
        if (tick !== undefined) this.api.tickPosition = tick;
    },

    /**
     * Plays from the first bar of the track with notes, with `lead` bars before it: the rests at the
     * start of a song can be long.
     */
    playFirstNotes(lead = 0) {
        if (!this.canPlay()) return;
        const bars = this.api.score.tracks[this.selectedTrack].staves[0].bars;
        const first = bars.findIndex((bar) => bar.voices.some((voice) => voice.beats.some((beat) => beat.notes.length)));
        if (first !== -1) {
            const start = this.getBarMap().first(bars[clamp(first + lead, 0, bars.length - 1)].index)?.start;
            if (start !== undefined) this.api.tickPosition = start;
        }
        this.restart();
    },

    setTranspose(semitones) {
        this.transpose = Math.round(clamp(semitones, -MAX_TRANSPOSE, MAX_TRANSPOSE));
    },

    /** @param steps Bars to move the cursor, back when negative, in the order they are played */
    stepBar(steps) {
        const bar = this.api && this.getBarMap().step(this.api.tickPosition ?? 0, steps);
        if (bar) this.seek(bar.start);
    },
};

/**
 * What follows a change of the controls: it is heard, and saved with the song. Not before the score is
 * there, when the controls are only being set to what was saved.
 */
export const playbackWatch = {
    playing(isPlaying) {
        if (!this.api) return;
        // The screen stays on while the music goes
        if (isPlaying) requestWakeLock();
        else releaseWakeLock();
    },
    countInSettings({ enabled, ...options }) {
        if (!this.api) return;
        this.savePractice({ enableCountIn: enabled, countIn: options });
        this.applyLooping();
        if (this.isCountingIn) this.countInNotice = "The change applies from the next lead-in";
    },
    transpose(semitones) {
        if (!this.api) return;
        this.applyTranspose();
        this.savePracticeValue("transpose", semitones);
    },
    enableMetronome(isOn) {
        if (!this.api) return;
        this.applyLevels();
        this.savePracticeValue("enableMetronome", isOn);
    },
    shownSongHeaderHeight() {
        if (!this.api) return;
        // Following the cursor, the page stops with it under the header, not behind it (#31)
        this.api.settings.player.scrollOffsetY = this.scrollOffsetY();
        this.api.updateSettings();
    },
    isBeginner(isOn) {
        this.compactSongHeader = isOn;
        if (!this.api) return;
        this.savePracticeValue("beginner", isOn);
    },
    isLooping(isOn) {
        if (!this.api) return;
        this.applyLooping();
        this.savePractice({ isLooping: isOn, range: this.pendingRange ?? this.currentLoopBars() });
    },
    speed(value) {
        if (!this.api) return;
        const speed = clampSpeed(value);
        // The editor plays the video at its own speed and does not keep it
        if (this.editing) {
            this.api.playbackSpeed = speed / 100;
            return;
        }
        this.savePracticeValue("speed", speed);
        speedChange.run(() => {
            if (this.api) this.api.playbackSpeed = speed / 100;
        });
    },
};
