// The project editor (videos, cues, pitch, strumming) and the score writer, over the same view.
// Methods of PlayerPage.vue: `this` is the page.
import { notify } from "@kyvg/vue3-notification";
import { inspectScore } from "@/features/library/import-tab.ts";
import { checkClip, saveGpc } from "@/features/library/files.ts";
import { formatMarks, formatRoute, MIN_MARKS, parseMarks, resolveMarks } from "@/features/sync/sync-map.ts";
import { routeOf } from "../bar-map.ts";
import { prepareLyrics } from "../lyrics.ts";
import { editorSection } from "../gpc-editor.ts";
import { markWindow } from "@/features/sync/media-map.ts";
import { videoIdOf } from "@/audio/youtube-source.ts";
import { isTextField } from "../shortcuts.ts";
import { matchTracks } from "@/audio/mixer.ts";
import { decodeClip } from "@/features/voice/voice.ts";
import { guidesBeforeEditing } from "./state.js";
import { cuePlacements, positionTicks } from "@/features/cues/cues.ts";
import { reviewState } from "@/features/pitch/pitch-shape.ts";
export const editorMethods = {
    showDraft() {
        if (this.tab.cues !== this.editor.draft.cues) {
            this.tab.cues = this.editor.draft.cues;
            this.updateSections(this.getBarMap());
            this.guide?.setCues(this.tab.cues);
            this.showCueMarks();
        }
        this.youtubeList = this.editor.draft.youtube;
        const video = this.youtubeList.find((item) => "youtube-" + item.videoID === this.currentAudio);
        if (video && video !== this.youtube && this.mediaSource) {
            this.youtube = video;
            this.applySync(video);
            this.youtubeSource.followVideo(() => this.api.updateSyncPoints());
            this.refreshSync();
        } else if (this.isVideo && !video) {
            this.currentAudio = "synth";
        }
    },

    checkUnsaved(event) {
        if (this.editor?.dirty || this.saving) {
            event.preventDefault();
            event.returnValue = "";
        }
    },

    editorScroll(event) {
        if (!this.editing) return;
        const pane = event.currentTarget;
        const top = Math.max(0, pane.scrollTop);
        // The score and the controls scroll independently.
        this._scrollPositions ??= new WeakMap();
        const previous = this._scrollPositions.get(pane) ?? 0;
        // Otherwise the space it leaves would end the scroll, which brings the header back, again and again
        const hasRoom = pane.scrollHeight - pane.clientHeight > (this.$refs.editorHeader?.offsetHeight ?? 0);
        // A header of another size moves the scroll by itself: that is not the person, or it would turn back and forth
        if (performance.now() - (this._headerChangedAt ?? -Infinity) < 300) {
            this._scrollPositions.set(pane, top);
            return;
        }
        const wasCompact = this.compactHeader;
        if (top === 0 || top < previous - 3) {
            this.compactHeader = false;
        } else if (top > 24 && top > previous + 3 && hasRoom && !this.$refs.editorHeader?.querySelector("details[open]")) {
            this.compactHeader = true;
        } else if (Math.abs(top - previous) <= 3) {
            return;
        }
        if (this.compactHeader !== wasCompact) this._headerChangedAt = performance.now();
        this._scrollPositions.set(pane, top);
    },

    editorKeys(event) {
        if (!(event.ctrlKey || event.metaKey)) return;
        const key = event.key.toLowerCase();
        if (key === "s") this.saveEditor();
        else if (!isTextField(event.target) && (key === "z" || key === "y")) this.historyStep(key === "z" && !event.shiftKey);
        else return;
        event.preventDefault();
    },

    historyStep(back) {
        if (this.saving || !(back ? this.editor.undo : this.editor.redo).length) return;
        this.stopPreview();
        this.editor.step(back);
        this.editorRevision++;
        this.editorError = "";
        this.showDraft();
    },

    restoreEditor(version) {
        if (this.saving || (this.editor.dirty && !window.confirm("Discard unsaved changes?"))) return;
        this.stopPreview();
        if (version) {
            for (const [key, clip] of version.clips) this.clips.set(key, clip);
        }
        this.editor.reset(version?.data);
        this.editorRevision++;
        this.editorError = "";
        this.showDraft();
    },

    async saveEditor() {
        if (this.saving || !this.editor?.dirty) return;
        this.saving = true;
        this.editorError = "";
        this.stopPreview();
        try {
            await saveGpc(this.tabID, this.editor.saved, this.editor.draft, this.clips);
            this.editor.savedVersion(this.clips);
            notify({ type: "success", text: "Changes saved." });
        } catch (error) {
            this.editorError = error.message;
        } finally {
            this.saving = false;
        }
    },

    switchSection(value) {
        this.stopPreview();
        this.compactHeader = false;
        this.editorError = "";
        this.section = editorSection(this.tabID, value);
        this.selectedNote = null;
        this.pinned = false;
        this.showCueMarks();
        if (this.section === "youtube" && !this.isVideo && this.youtubeList.length) this.chooseSource("youtube-" + this.youtubeList[0].videoID);
        // The Pitch section plays the measured recording, if it is open
        if (this.section !== "youtube" && !(this.section === "pitch" && this.currentAudio !== "synth")) {
            this.pause();
            this.currentAudio = "synth";
        }
    },

    selectEditorBar(bar, bars) {
        this.editorBar = bar;
        this.selectedBars = bars;
        this.selectedNote = null;
    },

    /** Keys on the score for the marks */
    markCommand(name) {
        const editor = this.$refs.syncEditor;
        if (!editor) return;
        if (name === "mark") {
            if (this.selectedNote && !editor.needsPass) editor.markNow();
        } else if (this.pinned) editor.nudge(name === "earlier" ? -10 : 10);
    },

    barLength(bar) {
        return this.api.score.masterBars[bar]?.calculateDuration() ?? 1;
    },

    selectEditorNote(bar, position) {
        this.pinned = false;
        this.editorBar = bar;
        this.selectedNote = { bar, position };
    },

    addVideo() {
        const videoID = videoIdOf(this.videoURL);
        if (!videoID || videoID.length !== 11) {
            this.editorError = "Enter a valid YouTube URL.";
            return;
        }
        if (!this.youtubeList.some((video) => video.videoID === videoID)) {
            if (this.youtubeList.length >= 64) {
                this.editorError = "This song already has 64 videos.";
                return;
            }
            const video = { videoID, syncMethod: "simple", simpleSync: 0, advancedSync: "" };
            this.editor.change({ youtube: [...this.youtubeList, video] });
            this.showDraft();
        }
        this.videoURL = "";
        this.editorError = "";
        this.chooseSource("youtube-" + videoID);
    },

    removeVideo() {
        const videoID = this.youtube.videoID;
        this.editor.change({ youtube: this.youtubeList.filter((video) => video.videoID !== videoID) });
        this.showDraft();
        if (this.youtubeList.length) this.chooseSource("youtube-" + this.youtubeList[0].videoID);
    },

    draftMarks(marks) {
        this.selectedMark = Math.min(this.selectedMark, Math.max(0, marks.length - 1));
        const bars = this.getBarMap();
        const route = routeOf(bars);
        const resolved = resolveMarks(marks, route);
        // An incomplete sequence can be saved. Only a usable map drives the metronome.
        const usable = resolved.points.length >= MIN_MARKS && !resolved.problems.length;
        const updated = {
            ...this.youtube,
            syncMethod: "advanced",
            advancedSync: formatMarks(marks),
            route: usable ? formatRoute(route) : undefined,
        };
        this.editor.change({ youtube: this.youtubeList.map((video) => video.videoID === updated.videoID ? updated : video) });
        this.editorError = "";
        this.showDraft();
    },

    seekVideo(ms) {
        this.moveVideo(ms - this.currentMediaTime());
    },

    moveVideo(ms) {
        if (!this.mediaSource || this.isListening) return;
        this.stopPreview();
        this.youtubeSource.moveBy(ms);
    },

    playEditorBar(index) {
        if (!this.canPlay() || !this.mediaSource) return;
        this.stopPreview();
        const bars = this.getBarMap();
        const candidates = bars.bars.filter((bar) => bar.index === index);
        const current = this.api.tickPosition;
        const bar = candidates.find((item) => item.end > current) ?? candidates[0];
        if (!bar) return;
        this.seek(bar.start);
        if (!this.playing) this.transport.start();
    },

    listenToMark(marks, mark) {
        if (!this.canPlay() || !this.mediaSource) return;
        const bars = this.getBarMap();
        const preview = markWindow(bars, marks, mark);
        if (!preview) return;
        // A delayed YouTube pause event would stop the new preview. When the
        // video is already playing, seek in place instead of pausing it.
        clearTimeout(this._previewTimer);
        this.isPreviewing = true;
        this.previewEndMs = preview.endMs;
        this.useMarks(preview.marks, preview.points, mark.ms);
        this.seek(preview.start);
        this.applyLevels();
        this.mediaSource.handler.seekTo(preview.ms);
        this.transport.start();
    },

    scoreTracks() {
        return this.api.score.tracks;
    },

    /** Where the video is, better than its own answer, which goes in steps. Null while it does not advance. */
    tapTime() {
        const reading = this.mediaSource?.read();
        return reading?.state === "playing" ? this.mediaClick?.position ?? reading.ms : null;
    },

    rollForTaps(from, rate) {
        if (!this.canPlay() || !this.mediaSource) return;
        this.playVideoAt(from?.ms ?? this.currentMediaTime(), from?.tick, rate, () => this.isTapping = true);
    },

    haltTaps() {
        this.isTapping = false;
        this.applyLevels();
        this.pause();
        // It may still be loading
        this.mediaSource?.handler.pause();
    },

    /** Marks that are not saved yet, with the click over the video. */
    audition(window, markMs, rate) {
        if (!this.canPlay() || !this.mediaSource) return;
        this.playVideoAt(window.ms, window.start, rate, () => {
            this.isPreviewing = true;
            this.previewEndMs = window.endMs;
            this.useMarks(window.marks, window.points, markMs);
        });
    },

    /** While it plays it is moved without a pause, whose late event would stop what starts now. */
    playVideoAt(ms, tick, rate, prepare) {
        clearTimeout(this._previewTimer);
        if (this.isPreviewing) {
            this.isPreviewing = false;
            this.previewEndMs = null;
            this.applySync(this.editableMedia);
            this.youtubeSource.followVideo(() => this.api.updateSyncPoints());
            this.refreshSync();
        }
        this.isTapping = false;
        if (this.videoRate !== rate) this.setVideoRate(rate);
        prepare();
        if (tick !== undefined) this.seek(tick);
        this.applyLevels();
        // Straight to the video: neither a count-in nor the cursor decide where it starts
        this.mediaSource.handler.seekTo(ms);
        this.mediaSource.handler.play();
    },

    async addClip(file) {
        checkClip(file);
        await decodeClip(file);
        const key = crypto.randomUUID();
        this.clips.set(key, { filename: file.name, blob: file });
        return key;
    },

    /** Texts marked as cues in this score, or in another file of it. */
    async findCues(file) {
        const own = this.mixer.save().tracks;
        const { cues, tracks } = await inspectScore(file ?? new File([await (await fetch(this.scoreURL)).blob()], this.tab.originalFilename));
        const indexes = new Map([...matchTracks(own, tracks)].map(([mine, theirs]) => [theirs.index, mine.index]));
        return cues.map((cue) => ({ ...cue, track: indexes.get(cue.track), isLost: cue.track !== undefined && !indexes.has(cue.track) }));
    },

    /** What is saved includes the last change. */
    async openExport() {
        this.isExporting = true;
    },

    /** The draft of the score writer takes the place of the score, keeping how it is played */
    writerRender(score) {
        if (!this.api) return;
        if (this.selectedTrack >= score.tracks.length) this.selectedTrack = score.tracks.length - 1;
        const shown = (this.shownTracks ?? [this.selectedTrack]).filter((id) => id < score.tracks.length);
        const tracks = (shown.length ? shown : [this.selectedTrack]).map((id) => score.tracks[id]);
        prepareLyrics(tracks, score.tracks);
        this._writerReload = true;
        this.api.renderScore(score, tracks.map((track) => track.index));
    },

    /** The writer asks for another track */
    writerTrack(index) {
        if (index === this.selectedTrack || !this.api?.score?.tracks[index]) return;
        this.changeTrack(index);
    },

    rehearseDraft() {
        this.$router.push(`/tab/${this.tabID}`);
    },

    editStrums() {
        this.setPanel("strum");
    },

    edit(section) {
        guidesBeforeEditing.set(String(this.$route.params.id), { strum: this.isStrumVisible, pitch: this.isPitchVisible });
        const path = `/tab/${this.tabID}/edit`;
        const query = section ? { section } : {};
        if (section === "youtube" && this.isVideo) query.video = this.currentAudio.slice(8);
        this.$router.push({ path, query });
    },
};

/** What the editor shows over the score: the marks of the video, the cues and the measured notes */
export const editorComputed = {
    /**
     * The marks of the open video over the score. Drift is how far a mark is from the line between
     * the marks on either side, in milliseconds: a mark far from it was probably pressed late or early.
     */
    syncPins() {
        if (!this.editing || this.section !== "youtube" || !this.isVideo || !this.editor) return [];
        const video = this.editor.draft.youtube.find((item) => "youtube-" + item.videoID === this.currentAudio);
        if (!video || video.syncMethod !== "advanced") return [];
        const { marks } = parseMarks(video.advancedSync);
        const drift = new Map();
        const ticks = new Map();
        const resolved = resolveMarks(marks, routeOf(this.getBarMap()));
        if (resolved.points.length === resolved.marks.length) {
            resolved.points.forEach((point, i) => {
                ticks.set(`${resolved.marks[i].bar}:${resolved.marks[i].pass}:${resolved.marks[i].position}`, point.tick);
                const [before, after] = [resolved.points[i - 1], resolved.points[i + 1]];
                if (!before || !after || after.tick === before.tick) return;
                const expected = before.ms + ((after.ms - before.ms) * (point.tick - before.tick)) / (after.tick - before.tick);
                const { bar, pass, position } = resolved.marks[i];
                drift.set(`${bar}:${pass}:${position}`, point.ms - expected);
            });
        }
        return marks.map((mark) => {
            const key = `${mark.bar}:${mark.pass}:${mark.position}`;
            return { ...mark, drift: drift.get(key) ?? null, tick: ticks.get(key) ?? null };
        });
    },

    /** A flag over the score for each place of each cue, in the Cues section */
    cueFlags() {
        if (!this.editing || this.section !== "cues" || !this.api?.score) return [];
        const count = new Map();
        return this.tab.cues.flatMap((cue) =>
            cuePlacements(cue).filter(({ status }) => status === "ok").map(({ bar }) => {
                const length = this.api.score.masterBars[bar]?.calculateDuration() || 1;
                const row = count.get(bar) ?? 0;
                count.set(bar, row + 1);
                return { id: cue.id, bar, row, label: cue.label, clicks: cue.clicks, off: !cue.enabled, position: Math.min(1, positionTicks(cue.position) / length) };
            })
        );
    },

    /** The measured notes of the track in the Pitch section, to mark them in the score */
    measuredDots() {
        if (this.section !== "pitch") return [];
        const item = this.expression?.find(({ track, source }) => track === this.selectedTrack && source === this.pitchSource);
        return (item?.notes ?? []).map((note) => ({ bar: note.bar, tick: note.tick, string: note.string, state: reviewState(note) }));
    },
};
