// The guides of the rehearsal: the cues that are spoken or clicked, and what is heard of the musician.
// Methods of PlayerPage.vue: `this` is the page.
import { CueGuide } from "@/features/cues/cue-guide.ts";
import { expandCues } from "@/features/cues/cues.ts";
import { clampSpeed, NORMAL_SPEED } from "../speed.ts";
import { Listener } from "@/features/listen/listen-guide.ts";
import { readAttacks, readFingering } from "@/features/strum/strum-score.ts";
import { describe } from "@/features/listen/listen-marks.ts";
import { buildLane } from "@/features/beginner/beginner-lane.ts";
import { buildKaraoke } from "@/features/beginner/beginner-lyrics.ts";

export const guideMethods = {
    updateSections(map) {
        this.sections = map.sections();
        for (const cue of expandCues(this.tab.cues ?? [])) {
            if (cue.bar < map.barCount && cue.status === "ok" && !this.sections.some(({ index, name }) => index === cue.bar && name === cue.label)) {
                this.sections.push({ index: cue.bar, name: cue.label });
            }
        }
        this.sections.sort((a, b) => a.index - b.index);
    },

    // --- Cues ---

    setCues(cues) {
        if (this.saving) return;
        this.editor.change({ cues });
        this.showDraft();
    },

    // --- Beginner mode ---

    /** What comes along the neck, for the track and the strokes in use */
    beginnerLane() {
        const track = this.api?.score?.tracks[this.selectedTrack];
        if (!track) return { strings: 0, events: [], bars: [] };
        const map = this.getBarMap();
        // The lyrics are hidden with the switch of the score
        const lyrics = this.setting.showLyrics === false ? [] : buildKaraoke(this.api.score.tracks, map);
        return { ...buildLane(track, map, this.strumBook), lyrics };
    },

    beginnerMarkOf(key) {
        return this.beginnerMarks.get(key);
    },

    // --- Strumming ---

    attacksOf(track, bar) {
        return readAttacks(this.api.score.tracks[track], bar);
    },

    fingeringAt(track, bar, tick) {
        return readFingering(this.api.score.tracks[track], bar, tick);
    },

    currentTick() {
        return this.api?.tickPosition ?? 0;
    },

    /** Ticks per millisecond, 0 when stopped. */
    currentRate() {
        return this.transport?.state === "playing" ? (this.getBarMap().tempoAt(this.api.tickPosition) * 960 * this.api.playbackSpeed) / 60000 : 0;
    },

    currentRange() {
        return this.api?.playbackRange ?? null;
    },

    cueTiming(cue) {
        // The editor plays at the speed of marking the video: a cue is told as it sounds at the written one
        return this.guide.timing(cue, (this.editing ? NORMAL_SPEED : clampSpeed(this.speed)) / 100);
    },

    previewCue(cue) {
        return this.guide.preview(cue);
    },

    prepareVoices() {
        this.guide?.prepare();
    },

    clipName(key) {
        return this.clips.get(key)?.filename ?? "";
    },

    createGuide() {
        return new CueGuide({
            tick: () => this.api?.tickPosition ?? 0,
            speed: () => this.api?.playbackSpeed ?? 1,
            isPlaying: () => this.transport?.state === "playing",
            clipOf: (key) => this.clips.get(key)?.blob,
            onShown: (cues) => this.shownCues = cues,
            onVoices: () => this.voiceChanges++,
        });
    },

    createListener() {
        return new Listener(this.instrument, this.guide, {
            track: () => this.api?.score?.tracks[this.selectedTrack],
            transpose: () => this.transpose,
            audible: () => {
                if (this.mediaSource) return null;
                if (this.currentAudio === "none" || this.isMasterMuted || !this.masterVolume) return [];
                const mix = this.mixer.output(this.leadTracks);
                return this.api.score.tracks.filter(({ index }) => mix[index]?.level);
            },
            pause: () => this.pause(),
            onResult: (place, comparison) => {
                this.listenMarks?.show(this.selectedTrack, place, comparison);
                this.beginnerMarks.set(place.key, describe(comparison));
            },
            onClear: () => {
                this.listenMarks?.clear();
                this.beginnerMarks.clear();
            },
        });
    },

    /** Another track is another try. */
    listenToTrack() {
        this.listener?.restart();
        this.listenMarks?.clear();
        this.beginnerMarks.clear();
    },

    async toggleListen() {
        await this.listener.toggle();
        // What is missing is in its panel
        if (this.instrument.problem || (this.instrument.status === "on" && !this.instrument.equipment)) this.setPanel("listen");
    },

    /** The bars, the selection or the source changed. */
    refreshGuide() {
        const map = this.getBarMap();
        if (!this.guide || !map.bars.length) {
            return;
        }
        this.guide.setScore({
            map,
            range: this.api.playbackRange,
            isLooping: this.isLooping && this.getCountInBars().lap === 0,
            media: this.mediaClick && { click: this.mediaClick, map: this.cueTimeline, marks: this.mediaMap, reason: this.syncReason },
        });
    },

    showCueMarks() {
        // In the Cues section the score shows flags that can be clicked instead
        this.cueMarks?.show(this.editing ? (this.section === "cues" ? [] : this.tab.cues) : this.setting.showCueMarks ? this.tab.cues : []);
    },
};
