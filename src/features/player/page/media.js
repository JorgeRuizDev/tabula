// A recording or a video in place of the synthesizer: choosing it, keeping the score on its time, and its marks.
// Methods of PlayerPage.vue: `this` is the page.
import { convertAlphaTexSyncPoint, generalError, Throttle } from "@/app/app.ts";
import { markRaw } from "vue";
import { notify } from "@kyvg/vue3-notification";
import { saveLocalSync } from "@/features/library/files.ts";
import { clickClock } from "../count-in.ts";
import { firstChangedBar, formatMarks, formatRoute, MIN_MARKS, parseMarks, resolveMarks } from "@/features/sync/sync-map.ts";
import { routeOf } from "../bar-map.ts";
import { MediaClick } from "@/audio/media-click.ts";
import { MediaMap, videoCueTimeline } from "@/features/sync/media-map.ts";
import { AudioSource, EmbeddedSource } from "@/audio/media-source.ts";
import { YoutubeSource } from "@/audio/youtube-source.ts";
import { clampSpeed, formatNumber } from "../speed.ts";
import { hearFile, TabListener } from "@/features/sync/listener.ts";
import { readNotes } from "@/features/sync/score-notes.ts";
import { alphaTab } from "./alpha-tab.js";

/** Shorter gaps in the click are not worth a message */
const NOTICE_DELAY_MS = 1000;
const PREVIEW_MS = 6000;
/** Time to stop typing before showing the speed the recording really has */
const RATE_SETTLE_MS = 1200;
/** A recording that is not in place by then is not going to be */
const SETTLE_TIMEOUT_MS = 10_000;

export const mediaMethods = {
    // --- Recordings and videos ---

    /** What a recording does by itself, or when asked. */
    mediaEvents() {
        return {
            onCued: () => {
                if (this.editing && this.isVideo) this.setVideoRate(this.videoRate);
            },
            // Synth output lacks updatePosition during source switches
            onTime: (ms) => {
                if (this.isListening) return;
                this.api?.player?.output?.updatePosition?.(ms);
                if (this.isPreviewing && this.previewEndMs !== null && ms >= this.previewEndMs) this.stopPreview();
            },
            onPlaying: () => {
                if (!this.api || this.isListening) {
                    return;
                }
                // Late answer to a start that was cancelled, or the video's own button
                if (this.isCountingIn) {
                    this.mediaSource?.handler.pause();
                    return;
                }
                this.mediaProblem = null;
                const startedInPlayer = !this.transport?.isActive;
                this.transport?.mediaPlaying();
                if (this.isVideo) {
                    this.youtubeSource.followVideo(() => {
                        this.api.play();
                        this.api.player.output.updatePosition(this.currentMediaTime());
                    });
                    if ((this.tab.cues?.length || this.instrument.status === "on") && startedInPlayer) this.guide?.starting(this.api.tickPosition);
                } else this.api.play();
                this.mediaClick?.starting();
            },
            onPaused: () => {
                // Restarting with a count-in also pauses
                if (!this.isCountingIn && !this.isListening) {
                    this.transport?.mediaPaused();
                    this.api?.pause();
                }
            },
            onEnded: () => this.mediaEnded(),
            onRate: () => {
                if (!this.isListening) this.checkMediaRate();
            },
            onProblem: (problem) => {
                this.pause();
                this.mediaProblem = problem;
            },
        };
    },

    /** The recording may end before the loop does. */
    mediaEnded() {
        if (!this.api || !this.transport || this.isListening) {
            return;
        }
        if (this.isLooping && this.getCountInBars().lap === 0) {
            this.api.tickPosition = this.api.playbackRange?.startTick ?? 0;
            this.mediaSource?.handler.play();
            return;
        }
        this.finished();
        if (!this.isLooping) {
            this.api.pause();
        }
    },

    /** The end of the selected bars, or of the score. The guide notices by itself the laps without a count. */
    finished() {
        if (this.isLooping && this.getCountInBars().lap > 0 && this.transport.state === "playing") {
            this.guide?.player.nextLap();
        }
        this.transport.finished(this.isLooping);
    },

    setVideoRate(rate) {
        this.videoRate = rate;
        const available = this.youtubeSource.availableRates();
        if (available.length) {
            this.videoRates = [...new Set([0.33, ...available])].sort((a, b) => a - b);
        }
        const closest = available.reduce((best, candidate) => Math.abs(candidate - rate) < Math.abs(best - rate) ? candidate : best, available[0] ?? rate);
        if (this.api.playbackSpeed !== closest) this.api.playbackSpeed = closest;
        else this.youtubeSource.handler.playbackRate = closest;
        this.actualVideoRate = this.youtubeSource.read().rate;
    },

    /** The speed that counts is the one the recording has, not the one that was asked for. */
    checkMediaRate() {
        clearTimeout(this._rateTimer);
        this._rateTimer = setTimeout(() => {
            const rate = this.mediaSource?.read()?.rate;
            if (!rate || !this.api) {
                return;
            }
            if (this.editing && this.isVideo) {
                this.actualVideoRate = rate;
                if (this.api.playbackSpeed !== rate) this.api.playbackSpeed = rate;
                return;
            }
            if (["speed", "bpm"].includes(document.activeElement?.id)) {
                this.checkMediaRate();
                return;
            }
            if (Math.abs(rate * 100 - clampSpeed(this.speed)) > 0.5) {
                this.setSpeed(rate * 100);
                notify({ type: "warn", title: "Speed", text: `The recording now plays at ${formatNumber(rate * 100)} %, the closest speed it offers.` });
            }
        }, RATE_SETTLE_MS);
    },

    followMedia(source) {
        this.mediaClick?.stop();
        this.mediaSource = source;
        this.mediaClick = new MediaClick(clickClock, () => source.read(), source.isExact, (state) => this.clickStateChanged(state));
        this.mediaClick.setRange(this.api.playbackRange);
        this.refreshSync();
        this.applyLevels();
        this.mediaClick.run();
        // Exposed for debugging, as the api
        window.mediaClick = this.mediaClick;
    },

    leaveMedia() {
        this.stopPreview();
        if (this.panel === "sync") this.panel = null;
        this.mediaClick?.stop();
        this.mediaClick = null;
        this.mediaMap = null;
        this.cueTimeline = null;
        this.mediaSource?.leave();
        this.mediaSource = null;
        this.mediaProblem = null;
        this._mediaStart = null;
        this.syncReason = "";
        this.changedBar = null;
        clearTimeout(this._rateTimer);
        this.clearNotices();
        this.refreshGuide();
    },

    /** Give the recording to alphaTab, with its marks. */
    async attachMedia(source, media, open) {
        this.placeMarks(() => this.applySync(media), source.handler);
        open();
        this.followMedia(source);
        this.pause();

        // Re-apply sync points after pause() completes (pause triggers playing watcher which calls updateSettings)
        await this.$nextTick();
        if (this.mediaSource === source) {
            this.applySync(media);
        }
    },

    applySync(media) {
        if (media.syncMethod === "advanced") {
            if (this.isVideo && !media.route) {
                const { marks, problems } = resolveMarks(parseMarks(media.advancedSync).marks, routeOf(this.getBarMap()));
                if (!marks.length) return this.applyOffset(media.simpleSync);
                return this.applyMarks(formatMarks(problems.length ? marks.slice(0, 1) : marks));
            }
            this.applyMarks(media.advancedSync);
        } else {
            this.applyOffset(media.simpleSync);
        }
    },

    /** Decide whether the metronome can follow the recording. Again when the bars or the marks change. */
    refreshSync() {
        if (!this.mediaClick || !this.api?.score || this.isPreviewing) {
            return;
        }
        const bars = this.getBarMap();
        const route = routeOf(bars);
        const media = this.editableMedia;
        const where = "Set them in Audio, Sync marks.";
        let marks;
        this.changedBar = null;
        this.syncReason = "";
        if (!media) {
            marks = this.embeddedSync.map((point) => ({ bar: point.barIndex, pass: point.barOccurence, ms: point.millisecondOffset, position: point.barPosition }));
        } else if (media.syncMethod !== "advanced") {
            this.syncReason = `The metronome needs at least two sync marks with this recording. ${where}`;
        } else {
            marks = parseMarks(media.advancedSync).marks;
            if (media.route === undefined) {
                this.syncReason = this.isVideo ? "The metronome needs two or more marks in playback order." : "Check the sync marks and confirm them to use the metronome, in Audio, Sync marks.";
            } else {
                this.changedBar = firstChangedBar(media.route, route);
                if (this.changedBar !== null) {
                    this.syncReason = `The score changed around bar ${this.changedBar + 1} after the marks were confirmed. Review them in Audio, Sync marks.`;
                }
            }
        }

        const { points, problems } = resolveMarks(marks ?? [], route);
        if (!this.syncReason && points.length < MIN_MARKS) {
            this.syncReason = media ? `The metronome needs at least two sync marks. ${where}` : "This backing track has no sync points, so its beats are unknown.";
        } else if (!this.syncReason && problems.length > 0) {
            this.syncReason = `${problems[0]}. ${media ? where : ""}`;
        }
        this.mediaMap = this.syncReason ? null : markRaw(new MediaMap(points, bars, this.metronomeStyle));
        this.cueTimeline = this.isVideo ? videoCueTimeline(bars, this.mediaMap, points[0] ?? { tick: 0, ms: media.simpleSync ?? 0 }) : this.mediaMap;
        this.mediaClick.setMap(this.mediaMap);
        this.refreshGuide();
    },

    /** Before counting in, the recording has to be stopped at the right place. */
    settleMedia(from, onSettled) {
        const source = this.mediaSource;
        const deadline = performance.now() + SETTLE_TIMEOUT_MS;
        const check = () => {
            if (this.mediaSource !== source || this.transport?.state !== "waiting") {
                return;
            }
            // Confirming the pause makes alphaTab move to the previous beat
            if (source && Math.abs(this.api.tickPosition - from) > 10) {
                this.api.tickPosition = from;
            }
            if (!source || source.isSettled()) {
                onSettled();
            } else if (performance.now() > deadline) {
                this.pause();
                this.mediaProblem = { text: "The recording does not respond. Press Play to try again.", isFatal: false };
            } else {
                setTimeout(check, 30);
            }
        };
        check();
    },

    clickStateChanged(state) {
        if (state === "stable" || state === "uncovered") {
            this.checkMediaStart();
        }
        clearTimeout(this._noticeTimer);
        const notices = {
            waiting: "Waiting for the recording",
            realigning: "Click paused while it aligns with the recording again",
            lost: "Click paused: the recording does not advance steadily",
            uncovered: "No click here: this part is outside the sync marks",
        };
        if (notices[state] && this.enableMetronome) {
            this._noticeTimer = setTimeout(() => this.clickNotice = notices[state], NOTICE_DELAY_MS);
        } else if (!this._isLateNotice) {
            this.clickNotice = "";
        }
    },

    /** Compare where the recording is with where it should be since it was told to start. */
    checkMediaStart() {
        const start = this._mediaStart;
        const position = this.mediaClick?.position;
        this._mediaStart = null;
        if (!start || typeof position !== "number") {
            return;
        }
        const late = performance.now() - start.at - (position - start.ms) / (this.mediaSource.read()?.rate || 1);
        if (late > 100 && (this.enableMetronome || this.countInSettings.enabled)) {
            this.clickNotice = `The recording started ${(late / 1000).toFixed(1)} s late. Join in at the next beat.`;
            this._isLateNotice = true;
            clearTimeout(this._lateTimer);
            this._lateTimer = setTimeout(() => this.clearNotices(), 5000);
        }
    },

    clearNotices() {
        clearTimeout(this._noticeTimer);
        clearTimeout(this._lateTimer);
        this._isLateNotice = false;
        this.clickNotice = "";
    },

    // --- Listening to a recording ---

    /** To be heard by parts. A video plays them, and a file does not need to. */
    async openEar(sampleRate) {
        if (!this.isVideo) return hearFile(this.$refs.audioPlayer.src, sampleRate);
        const { handler } = this.youtubeSource;
        return await TabListener.open({
            duration: () => handler.backingTrackDuration / 1000,
            read: () => this.youtubeSource.read(),
            playFrom: (ms) => this.videoLock?.playFrom(ms),
            pause: () => this.videoLock?.pause(),
        }, sampleRate);
    },

    videoDuration() {
        return this.isVideo ? this.youtubeSource.handler.backingTrackDuration / 1000 : 0;
    },

    /** Meanwhile the only sound is the one of the video, and only the listening moves it. */
    setListening(isListening) {
        if (isListening) {
            // Its clicks would be heard too
            this.listener?.cancelMeasure();
            this.stopPreview();
            this.pause();
            this.mediaClick?.setEnabled(false);
            if (this.isVideo) {
                this.isListening = true;
                this.videoLock = this.youtubeSource.lock();
            }
            return;
        }
        this.videoLock?.pause();
        this.videoLock = null;
        this.youtubeSource?.unlock();
        // The last pause takes a moment to arrive
        setTimeout(() => {
            if (this.videoLock) return;
            this.isListening = false;
            if (!this.api || !this.isVideo) return;
            this.applyLevels();
            if (this.editing) this.setVideoRate(this.videoRate);
            else this.youtubeSource.handler.playbackRate = clampSpeed(this.speed) / 100;
        }, 500);
    },

    /** The parts that can be measured, over the tab */
    showParts({ parts, focus }) {
        this.barMarks?.show(parts, focus);
    },

    foundMarks(marks) {
        if (this.editing) {
            this.draftMarks(marks);
            this.$refs.syncEditor?.show(marks);
        } else this.$refs.syncEditor?.replace(marks);
    },

    setExpression(expression) {
        if (this.editing) this.editor.change({ expression });
        else {
            this.savePractice({ expression });
            this.isPitchVisible = true;
        }
    },

    forgetExpression(expression) {
        if (this.editing) this.editor.change({ expression });
        else this.savePractice({ expression });
    },

    notesOf(track, bar) {
        return readNotes(this.api.score.tracks[track], bar);
    },

    currentMediaTime() {
        return this.mediaSource?.read()?.ms ?? 0;
    },

    openSyncEditor() {
        this.setPanel("sync");
    },

    closeSyncEditor() {
        this.stopPreview();
        if (this.panel === "sync") this.panel = null;
    },

    /** Marks being edited, applied at once to the cursor and the click. */
    useMarks(marks, points, previewMark = null) {
        const bars = this.getBarMap();
        this.api.score.applyFlatSyncPoints(marks.map(({ bar, pass, ms, position }) => ({ barIndex: bar, barOccurence: pass, barPosition: position, millisecondOffset: ms })));
        if (this.editing) this.youtubeSource.followVideo(() => this.api.updateSyncPoints());
        else this.api.updateSyncPoints();
        const previewMap = new MediaMap(points ?? resolveMarks(marks, routeOf(bars)).points, bars);
        this.mediaClick?.setMap(previewMap, previewMark);
        this.cueTimeline = previewMap;
        this.refreshGuide();
        this.guide?.player.moved();
    },

    /**
     * Listen to some marks before confirming them.
     * @param part 0 for the start, 0.5 for the middle, 1 for the end
     */
    previewMarks(marks, part) {
        if (!this.canPlay()) {
            return;
        }
        this.stopPreview();
        this.pause();
        if (!this.editing) this.selection.clearLoop();
        this.isPreviewing = true;
        this.useMarks(marks);
        const bars = this.getBarMap();
        const { points } = resolveMarks(marks, routeOf(bars));
        const last = bars.positionAt(points.at(-1).tick - 1);
        const first = bars.positionAt(points[0].tick);
        const from = part === 1 ? Math.max(first, last - 1) : first + Math.floor((last - first) * part);
        this.seek(Math.max(bars.bars[from].start, points[0].tick));
        this.transport.moved();
        this.applyLevels();
        this.transport.start();
        this._previewTimer = setTimeout(() => this.stopPreview(), PREVIEW_MS);
    },

    stopPreview() {
        clearTimeout(this._previewTimer);
        if (!this.isPreviewing) {
            return;
        }
        this.pause();
        this.isPreviewing = false;
        this.previewEndMs = null;
        this.applyLevels();
        // Back to the saved ones
        if (this.editableMedia && this.api?.score) {
            this.applySync(this.editableMedia);
            if (this.editing) this.youtubeSource.followVideo(() => this.api.updateSyncPoints());
            else this.api.updateSyncPoints();
            this.refreshSync();
        }
    },

    async confirmMarks(marks) {
        this.stopPreview();
        const media = this.editableMedia;
        const before = { ...media };
        Object.assign(media, { syncMethod: "advanced", advancedSync: formatMarks(marks), route: formatRoute(routeOf(this.getBarMap())) });
        const isSaved = await this.saveMediaMarks();
        if (!isSaved) {
            Object.assign(media, before);
            return;
        }
        // The source may have changed while saving
        if (media === this.editableMedia) {
            this.applySync(media);
            this.api.updateSyncPoints();
            this.refreshSync();
            if (this.panel === "sync") this.panel = null;
        }
        notify({ type: "success", text: "Sync marks confirmed. The metronome can follow this recording." });
    },

    /**
     * Puts back the loop that the old player had. Meanwhile alphaTab reports the range of the new one, which
     * must not be saved with the song: `rangeToRestore` says so for a moment.
     */
    restoreRange() {
        if (!this.rangeToRestore || !this.api) return;
        this.api.playbackRange = this.rangeToRestore;
        clearTimeout(this._rangeTimer);
        this._rangeTimer = setTimeout(() => this.rangeToRestore = null, 1500);
    },

    /** A recording with a single mark: the score starts `ms` into it */
    applyOffset(ms) {
        this.api.score.applyFlatSyncPoints([{ barIndex: 0, barOccurence: 0, barPosition: 0, millisecondOffset: ms }]);
    },

    /** @param text The marks of a recording, as they are saved */
    applyMarks(text) {
        this.api.score.applyFlatSyncPoints(convertAlphaTexSyncPoint(text));
    },

    /**
     * alphaTab does not take new marks while it follows a recording: they go in while it plays the
     * synthesizer, and then it follows the recording again, through `handler`.
     */
    placeMarks(apply, handler) {
        const { player } = this.api.settings;
        player.playerMode = alphaTab.PlayerMode.EnabledSynthesizer;
        this.api.updateSettings();
        apply();
        player.playerMode = alphaTab.PlayerMode.EnabledExternalMedia;
        this.api.updateSettings();
        this.api.player.output.handler = handler;
    },

    // --- Choosing what plays. Each one changes `currentAudio`, and its watcher starts it. ---

    chooseSource(source) {
        if (source.startsWith("youtube-")) this.selectedNote = null;
        this.currentAudio = source;
        this.closeAllList();
    },

    /** The SoundFont player, or the Rust models with SoundFont for what they do not play */
    chooseSynth(rust = this.hybridAudio) {
        this.currentAudio = "synth";
        // Choosing Rust again after it failed or could not keep up tries it once more
        if (rust !== this.hybridAudio || (rust && /failed|unavailable|overload/.test(this.engineRoutes[-1] || ""))) this.chooseEngine(rust);
        this.closeAllList();
    },

    chooseBackingTrack() {
        if (!this.hasBackingTrack()) {
            notify({ type: "error", text: "This file has no backing track." });
            return;
        }
        this.chooseSource("backingTrack");
    },

    hasBackingTrack() {
        return !!this.api.score.backingTrack;
    },

    /** @returns False when the source is not known, and the synthesizer plays instead */
    async startSource(source) {
        if (source.startsWith("youtube-")) await this.startVideo(source.slice("youtube-".length));
        else if (source.startsWith("audio-")) await this.startRecording(source.slice("audio-".length));
        else if (source === "backingTrack") this.startBackingTrack();
        else {
            // alphaTab cannot play nothing: "none" is the synthesizer without sound, as applyLevels leaves it
            this.startSynth();
            if (source !== "synth" && source !== "none") {
                notify({ type: "error", text: "This sound source is not known. The synthesizer plays instead." });
                return false;
            }
        }
        return true;
    },

    startSynth() {
        this.api.settings.player.playerMode = alphaTab.PlayerMode.EnabledSynthesizer;
        this.api.updateSettings();
        this.pause();
    },

    /** The recording inside the Guitar Pro file, with the marks that came with it */
    startBackingTrack() {
        // Another recording may have left its own marks in the score
        this.api.score.applyFlatSyncPoints(this.embeddedSync);
        this.api.settings.player.playerMode = alphaTab.PlayerMode.EnabledBackingTrack;
        this.api.updateSettings();
        this.pause();
        this.followMedia(new EmbeddedSource(() => this.api?.player?.output?.audioElement));
    },

    async startRecording(filename) {
        const recording = this.audioList.find((item) => item.filename === filename);
        if (!recording) {
            notify({ type: "error", text: `${filename} is not among the recordings of this song. The synthesizer plays instead.` });
            this.currentAudio = "synth";
            return;
        }
        this.closeAllList();
        this.isAttachingMedia = true;
        this.audio = recording;
        const element = this.$refs.audioPlayer;
        this.audioSource ??= new AudioSource(element, this.mediaEvents());
        await this.attachMedia(this.audioSource, recording, () => {
            this.audioSource.open(recording.url, this.api.playbackSpeed);
            // A new recording starts at 0 and takes the cursor there. It ignores a seek until it has loaded.
            for (const event of ["loadeddata", "canplay"]) element.addEventListener(event, () => this.returnToPlace(), { once: true });
            if (element.readyState >= HTMLMediaElement.HAVE_METADATA) this.returnToPlace();
        });
        this.isAttachingMedia = false;
    },

    async startVideo(videoID) {
        this.closeAllList();
        const video = this.youtubeList.find((item) => item.videoID === videoID);
        if (!video) {
            notify({ type: "error", text: "This video is not among the videos of this song. The synthesizer plays instead." });
            this.currentAudio = "synth";
            return;
        }
        const isStillWanted = () => this.api && this.currentAudio === "youtube-" + videoID;
        this.mediaProblem = null;
        if (!this.youtubeSource) {
            try {
                // The player of YouTube is made once: asking twice at once would leave two on the page
                this._youtubeLoading ??= YoutubeSource.create(this.$refs.youtube, this.mediaEvents());
                this.youtubeSource = await this._youtubeLoading;
            } catch (error) {
                if (isStillWanted()) this.mediaProblem = { text: error.message, isFatal: true };
                return;
            } finally {
                this._youtubeLoading = null;
            }
            if (!isStillWanted()) return;
        }
        this.isAttachingMedia = true;
        if (this.youtube.videoID !== videoID) this.selectedMark = 0;
        this.youtube = video;
        this.actualVideoRate = null;
        await this.attachMedia(this.youtubeSource, video, () => this.youtubeSource.open(videoID, this.editing ? this.videoRate : this.api.playbackSpeed));
        this.isAttachingMedia = false;
    },

    retryMedia() {
        this.leaveMedia();
        this.startSource(this.currentAudio);
    },

    /** The marks of the recording in use, in the library */
    async saveMediaMarks() {
        try {
            await saveLocalSync(this.tabID, this.isVideo ? this.youtube : this.audio);
            return true;
        } catch (error) {
            generalError(error);
            return false;
        }
    },
};

/** Saving the offset as it is typed: once the musician stops for a moment */
const offsetChange = new Throttle(200);

export const mediaWatch = {
    /** Another source: the old one stops, and the loop goes on in the new one */
    async currentAudio(source) {
        if (!this.api) return;
        this.pause();
        this.leaveMedia();
        this.applyLooping();
        const range = this.api.playbackRange;
        if (range) this.rangeToRestore = { startTick: range.startTick, endTick: range.endTick };
        this.applyLevels();
        if (await this.startSource(source)) this.savePracticeValue("audio", source);
    },

    /** The offset typed beside the video. -1 is before the recording was read: nothing to save then. */
    syncOffsetSeconds(seconds, before) {
        const media = this.editableMedia;
        if (this.editing || !this.api || this.isAttachingMedia || !media) return;
        this.pause();
        media.simpleSync = seconds * 1000;
        this.placeMarks(() => this.applyOffset(media.simpleSync), this.mediaSource?.handler);
        if (before !== -1) offsetChange.run(() => this.saveMediaMarks());
    },

    // The field shows the offset of the recording that comes in
    "youtube.simpleSync"(ms) {
        if (this.api && Number.isFinite(ms)) this.syncOffsetSeconds = Number((ms / 1000).toFixed(2));
    },
    "audio.simpleSync"(ms) {
        if (this.api && Number.isFinite(ms)) this.syncOffsetSeconds = Number((ms / 1000).toFixed(2));
    },
};
