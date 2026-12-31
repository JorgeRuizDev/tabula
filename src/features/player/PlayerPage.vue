<script>
/**
 * The page of a song: its score, played with the synthesizer or a recording, the guides of the rehearsal, the
 * project editor (/edit) and the score writer (/write). What it does is in page/, one file per topic.
 */
import { APP_NAME } from "@/shared/brand.ts";
import { generalError } from "../../app/app.ts";
import { defineAsyncComponent } from "vue";
import { notify } from "@kyvg/vue3-notification";
import { FontAwesomeIcon } from "../../app/icon.ts";
import { library } from "../library/library.ts";
import { editableFields, openLocal } from "../library/files.ts";
import { clickClock, planCountIn, resolveCountInBars } from "./count-in.ts";
import { readLastPractice, saveLastPractice } from "../library/last-practice.ts";
import { readPreview } from "../library/preview.ts";
import { loopLabel } from "./bar-map.ts";
import { editorSection, EditorSession } from "./gpc-editor.ts";
import EditorSelection from "./components/EditorSelection.vue";
import EditorHelp from "./components/EditorHelp.vue";
import { clampSpeed, effectiveBpm, formatNumber, MAX_SPEED, MIN_SPEED } from "./speed.ts";
import { sendStrokes } from "../../audio/synth.ts";
import { readStyle } from "../../audio/metronome.ts";
import { neighbors, readOrder } from "../library/order.ts";
import AudioSourceList from "./components/AudioSourceList.vue";
import ChordPopover from "./components/ChordPopover.vue";
import SongHeading from "./components/SongHeading.vue";
import StateNotice from "./components/StateNotice.vue";
import CueBanner from "../cues/components/CueBanner.vue";
import CuePanel from "../cues/components/CuePanel.vue";
import PlayingPanel from "../listen/components/PlayingPanel.vue";
import StrumEditor from "../strum/components/StrumEditor.vue";
import StrumGuide from "../strum/components/StrumGuide.vue";
import BeginnerView from "../beginner/components/BeginnerView.vue";
import ListenPanel from "../listen/components/ListenPanel.vue";
import PitchGuide from "../pitch/components/PitchGuide.vue";
import ExportDialog from "../library/components/ExportDialog.vue";
import ListsDialog from "../library/components/ListsDialog.vue";
import ControlPanel from "../rehearsal/ControlPanel.vue";
import TileDock from "../rehearsal/TileDock.vue";
import RehearsalBar from "../rehearsal/RehearsalBar.vue";
import SettingsPanel from "../rehearsal/SettingsPanel.vue";
import TopBar from "../../app/layout/TopBar.vue";
import SyncEditor from "../sync/components/SyncEditor.vue";
import PitchEditor from "../pitch/components/PitchEditor.vue";
import SyncTimeline from "../sync/components/SyncTimeline.vue";
import TrackMixer from "./components/TrackMixer.vue";
import { tuner } from "../tuner/state.ts";
import { keepDeviceAwake, letDeviceSleep } from "@/audio/keep-device-awake.ts";
import { editorComputed, editorMethods } from "./page/editor.js";
import { guideMethods } from "./page/guides.js";
import { layoutMethods } from "./page/layout.js";
import { mediaMethods, mediaWatch } from "./page/media.js";
import { playbackMethods, playbackWatch } from "./page/playback.js";
import { scoreMethods } from "./page/score.js";
import { soundMethods } from "./page/sound.js";
import { pageState } from "./page/state.js";

// Only /write opens the writer: it comes with the page when it is asked for
const ScoreWriter = defineAsyncComponent(() => import("../writer/components/ScoreWriter.vue"));
// The history of the score loads when it is opened (N15)
const FileHistory = defineAsyncComponent(() => import("../library/components/FileHistory.vue"));

export default {
    // Besides its data, the page keeps plain fields that Vue does not watch: alphaTab (`api`), the
    // `transport`, the recording or video in use (`mediaSource`; `audioSource` and `youtubeSource` are made
    // once, because they own an element of the page), its click (`mediaClick`), the marks inside the file
    // (`embeddedSync`), the guides and marks over the score, and the recordings of the musician (`clips`).
    components: {
        AudioSourceList,
        BeginnerView,
        SongHeading,
        StateNotice,
        EditorSelection,
        EditorHelp,
        ChordPopover,
        ControlPanel,
        TileDock,
        CueBanner,
        CuePanel,
        ExportDialog,
        FileHistory,
        FontAwesomeIcon,
        ListenPanel,
        ListsDialog,
        PitchGuide,
        PlayingPanel,
        RehearsalBar,
        SettingsPanel,
        StrumEditor,
        StrumGuide,
        SyncEditor,
        PitchEditor,
        SyncTimeline,
        TopBar,
        TrackMixer,
        ScoreWriter,
    },
    data() {
        return pageState(this);
    },
    computed: {
        ...editorComputed,
        /** Tracks that stand out from the others, null when all sound alike */
        leadTracks() {
            return this.lowerOthers ? this.shownTracks ?? [this.selectedTrack] : null;
        },
        cueVersion() {
            return `${this.voiceChanges} ${this.speed} ${this.syncReason} ${this.barCount}`;
        },
        strumBook() {
            return this.editor?.draft.strum ?? this.tab.practice?.strum ?? { patterns: [], assignments: [] };
        },

        /** Bends as played, by track. Null where they cannot be kept. */
        expression() {
            return this.editor?.draft.expression ?? this.tab.practice?.expression ?? [];
        },

        /** What comes along the neck of Beginner mode, null while it is not shown */
        beginnerLaneData() {
            // A new score has other bars
            void this.barCount;
            return this.ready && this.isBeginner && !this.editing && !this.writing ? this.beginnerLane() : null;
        },

        /** What the header of the song covers of the page right now */
        shownSongHeaderHeight() {
            return this.compactSongHeader ? this.compactSongHeaderHeight : this.songHeaderHeight;
        },

        isGuideShown() {
            return this.isStrumVisible || this.isPitchVisible;
        },

        /** The tiles over the bar that are seen now */
        shownTiles() {
            const guides = !this.editing && this.ready;
            return {
                video: this.isVideo || (!this.editing && this.hasSyncOffset && this.currentAudio.startsWith("audio-")),
                // Beginner mode shows the strokes and the chord itself
                strum: guides && this.isStrumVisible && !this.isBeginner,
                chord: guides && this.isStrumVisible && this.isChordShown && !this.isBeginner,
                pitch: guides && this.isPitchVisible,
            };
        },

        toolbarState() {
            const track = this.tracks[this.selectedTrack];
            const lap = this.instrument.laps.at(-1);
            return {
                track: track?.name || "Loading…",
                instrument: track?.instrument || "",
                source: this.sourceName,
                playing: this.playing,
                counting: this.isCountingIn,
                transpose: this.transpose,
                speed: formatNumber(this.speed),
                bpm: this.practiceTempo,
                minBpm: effectiveBpm(this.cursor.bpm, MIN_SPEED),
                maxBpm: effectiveBpm(this.cursor.bpm, MAX_SPEED),
                volume: this.masterVolume,
                loop: this.isLooping,
                loopLabel: this.isLooping && this.loopBars ? loopLabel(this.getBarMap(), this.loopBars) : "",
                countIn: this.countInSettings.enabled,
                countInBars: this.countInSettings.bars,
                metronome: this.enableMetronome,
                metronomeLevel: this.mixer.metronome,
                metronomeReason: this.metronomeReason,
                solo: this.mixer.isSolo(this.selectedTrack),
                mute: this.mixer.isMuted(this.selectedTrack),
                mixReason: this.synthOnlyReason,
                compact: !!this.setting.toolbarAutoHide,
                video: this.isVideo,
                countInLaps: this.countInLaps,
                hasCues: this.ready,
                cues: !!this.tab.cues?.length && !this.mixer.isGuideMuted,
                cueCount: this.tab.cues?.length ?? 0,
                strumming: this.isStrumVisible,
                listening: this.instrument.status !== "off",
                listenResult: lap?.evaluated ? `${lap.hits}/${lap.evaluated}` : "",
                pitch: this.isPitchVisible,
            };
        },

        sourceName() {
            const names = { synth: this.hybridAudio ? "Synth · Rust" : "Synth", none: "No sound", backingTrack: "Backing track" };
            return names[this.currentAudio] ?? (this.isVideo ? "YouTube" : this.currentAudio.substring(6));
        },

        hasSyncOffset() {
            return this.syncMethod === "simple" && this.setting.showSyncOffset;
        },

        /** Selected bars, zero-based and both included, with the notes where they start and end */
        loopBars() {
            return this.playbackRange ? this.getBarMap().loopOf(this.playbackRange) : null;
        },

        /** With a loop, whether the count comes back */
        countInLaps() {
            if (!this.countInSettings.enabled || !this.isLooping) {
                return "";
            }
            return resolveCountInBars(this.countInSettings).lap > 0 ? "every lap" : "first lap only";
        },

        writtenTempo() {
            return formatNumber(this.cursor.bpm);
        },

        practiceTempo() {
            return formatNumber(effectiveBpm(this.cursor.bpm, clampSpeed(this.speed)));
        },

        countInPreview() {
            const { enabled, bars } = this.countInSettings;
            return enabled ? planCountIn(bars, { ...this.cursor, speed: clampSpeed(this.speed) / 100 }) : null;
        },

        /** Why the synthesizer-only options are off, empty when they work */
        synthOnlyReason() {
            if (this.currentAudio === "synth") return "";
            const source = this.currentAudio.startsWith("youtube-") ? "a video" : this.currentAudio === "none" ? "the audio muted" : "a recording";
            return `Not available with ${source}. Choose Synth in the Audio list to use it.`;
        },

        metronomeStyle() {
            return readStyle(this.setting.metronome);
        },
        metronomeReason() {
            return this.currentAudio === "synth" || this.currentAudio === "none" ? this.synthOnlyReason : this.syncReason;
        },

        /** The recording whose marks can be edited, null for the others */
        editableMedia() {
            return this.currentAudio.startsWith("youtube-") ? this.youtube : this.currentAudio.startsWith("audio-") ? this.audio : null;
        },

        isVideo() {
            return this.currentAudio.startsWith("youtube-");
        },

        soundingPreset() {
            const track = this.tracks[this.selectedTrack];
            if (!track || !this.presets.length) return this.fontStatus;
            const bank = track.drums ? 128 : 0;
            const preset = this.presets.find((p) => p.bank === bank && p.presetNumber === track.program);
            const fallback = track.drums && this.presets.find((p) => p.bank === bank && p.presetNumber === 0);
            return preset?.name || (fallback ? fallback.name + " (fallback kit)" : "Preset unavailable");
        },

        /** "simple" with one offset, "advanced" with marks along the song, undefined without a recording */
        syncMethod() {
            return this.editableMedia?.syncMethod;
        },
    },

    watch: {
        ...playbackWatch,
        ...mediaWatch,
        selectedTrack() {
            this.shareTuning();
        },
        strumBook(book) {
            if (this.hybridAudio && this.api?.score) sendStrokes(this.api, book);
        },
        editing(value) {
            this.compactSongHeader = false;
            if (!value) this.$nextTick(() => this.observeSongHeader());
        },
        tab(value) {
            if (!value.title || this._isLeaving) return;
            document.title = `${value.title} – ${APP_NAME}`;
            if (this.$route.name !== "tab") return;
            const slug = [value.artist, value.title].filter(Boolean).join(" ")
                .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
                .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "") || "song";
            // "edit" is reserved for the editor route.
            const safeSlug = slug === "edit" ? "edit-song" : slug;
            if (this.$route.params.slug !== safeSlug) {
                this.$router.replace({ name: "tab", params: { id: this.tabID, slug: safeSlug }, query: this.$route.query, hash: this.$route.hash });
            }
        },
        "$route.query.section"(value) {
            if (this.editing && this.$route.name === "editor") this.switchSection(value);
        },
    },

    created() {
        // What Listen made of each attack, for Beginner mode. Read at each frame, so not watched by Vue.
        this.beginnerMarks = new Map();
    },
    async mounted() {
        window.addEventListener("scroll", this.songScroll, { passive: true });
        this.observeSongHeader();
        this.placeInList();
        try {
            await this.openSong();
        } catch (error) {
            notify({ type: "error", text: error.message });
        }
    },
    async beforeRouteLeave() {
        if (this.saving) return false;
        if (this.writing && this.$refs.writer && !(await this.$refs.writer.confirmLeave())) return false;
        return !this.editor?.dirty || window.confirm("Discard unsaved changes?");
    },
    beforeUnmount() {
        tuner.song = null;
        this.rememberPractice();
        this._isLeaving = true;
        this.closeScore();
        this.dispose?.();
        if (this.scoreURL) URL.revokeObjectURL(this.scoreURL);
        this._songHeaderObserver?.disconnect();
        const listeners = { scroll: this.songScroll, keydown: this.onKey, beforeunload: this.checkUnsaved, pagehide: this.rememberPractice };
        for (const [event, listener] of Object.entries(listeners)) window.removeEventListener(event, listener);
        window.removeEventListener("pointerdown", keepDeviceAwake);
        window.removeEventListener("pointerdown", this.wakeClock);
        letDeviceSleep();
        clickClock.keepAwake("music", false);
    },
    methods: {
        ...scoreMethods,
        ...playbackMethods,
        ...soundMethods,
        ...mediaMethods,
        ...guideMethods,
        ...editorMethods,
        ...layoutMethods,

        /** The list the song was opened from, to go back to it and to the songs on either side */
        placeInList() {
            const origin = history.state?.back;
            const order = readOrder();
            const isFromLibrary = origin && this.$router.resolve(origin).meta.library;
            // Going from a song to the next one does not lose the view they come from
            this.libraryPath = isFromLibrary ? origin : origin?.startsWith("/tab/") ? order.path : "/";
            this.neighbors = neighbors(order, this.tabID);
        },

        async openSong() {
            const local = this.readOnly ? await (await import("../library/file-history.ts")).openState(this.tabID, String(this.$route.params.entry)) : await openLocal(this.tabID);
            if (this._isLeaving) return local.dispose();
            ({ tab: this.tab, audioList: this.audioList, youtubeList: this.youtubeList, dispose: this.dispose, clips: this.clips } = local);
            this.stateEntry = local.entry ?? null;
            if (this.editing) {
                this.editor = new EditorSession(this.tabID, editableFields(this.tab));
                this.section = editorSection(this.tabID, this.$route.query.section);
                this.youtubeList = this.editor.draft.youtube;
                window.addEventListener("beforeunload", this.checkUnsaved);
            }
            this.scoreURL = URL.createObjectURL(local.score);
            this.pendingRange = this.editing ? null : this.tab.practice.range;
            if (!this.readOnly) await library.recordAccess(this.tabID);
            this.openPlace = this.editing || this.writing || this.readOnly ? null : readLastPractice(this.tabID)?.place ?? null;
            await this.load(this.trackToOpen());
            window.addEventListener("keydown", this.onKey);
            window.addEventListener("pagehide", this.rememberPractice);
            // The output device and the clock of the clicks wake with the first gesture, before Play
            window.addEventListener("pointerdown", keepDeviceAwake, { once: true });
            window.addEventListener("pointerdown", this.wakeClock, { once: true });
        },

        /** A link can ask for a track or a source (?track=2&audio=synth): they stay as if chosen */
        trackToOpen() {
            const link = new URLSearchParams(location.search);
            const track = Number.parseInt(link.get("track") ?? "");
            if (!Number.isNaN(track)) this.savePracticeValue("trackID", track);
            if (link.get("audio")) this.savePracticeValue("audio", link.get("audio"));
            this.defaultTrack = this.practiceValue("defaultTrack", null) ?? null;
            return Number.isNaN(track) ? this.defaultTrack ?? this.practiceValue("trackID", -1) : track;
        },
        /** For the library to offer going on from here. */
        rememberPractice() {
            if (this.editing || this.readOnly || !this.ready || !this.api?.score) return;
            try {
                const map = this.getBarMap();
                const range = this.isLooping ? this.api.playbackRange : null;
                const loop = range ? map.loopOf(range) : null;
                const tick = range?.startTick ?? this.api.tickPosition;
                const bar = loop?.from ?? map.at(tick)?.index ?? 0;
                saveLastPractice({
                    id: this.tabID,
                    from: bar + 1,
                    to: loop ? loop.to + 1 : undefined,
                    bpm: Math.round(map.tempoAt(tick) * clampSpeed(this.speed) / 100),
                    preview: readPreview(this.api.score.tracks[this.selectedTrack], bar),
                    // Leaving before it was reached does not lose it
                    place: this.openPlace ?? map.placeOf(this.api.tickPosition) ?? undefined,
                });
            } catch (error) {
                // Leaving goes on without it
                console.warn("Could not remember the practice", error);
            }
        },

        async toggleFavorite() {
            if (this.readOnly) return;
            const fav = !this.tab.fav;
            try {
                await library.editSong(this.tabID, (data) => data.fav = fav);
                this.tab.fav = fav;
            } catch (e) {
                generalError(e);
            }
        },

        /** One value of how the song is practised: speed, loop, track, source… */
        savePracticeValue(key, value) {
            this.savePractice({ [key]: value });
        },

        savePractice(changes) {
            if (this.editing || this._isLeaving || !this.tab.practice) return;
            const patch = JSON.parse(JSON.stringify(changes));
            if (Object.keys(patch).every((key) => JSON.stringify(this.tab.practice[key]) === JSON.stringify(patch[key]))) return;
            Object.assign(this.tab.practice, patch);
            // An earlier state only plays: what changes stays on the page
            if (this.readOnly) return;
            library.editSong(this.tabID, (data) => Object.assign(data.practice, patch)).catch(generalError);
        },
        practiceValue(key, fallback) {
            return this.tab.practice[key] ?? fallback;
        },

        /** Brings back the score that was just replaced, as a new state of its history */
        async undoReplace() {
            this.isUndoing = true;
            try {
                const { restoreState, restoredMessage } = await import("../library/file-history.ts");
                notify({ type: "success", text: restoredMessage(await restoreState(this.tabID, this.replacedState)) });
                // The score and everything that depends on it open again
                location.replace(`/tab/${this.tabID}`);
            } catch (error) {
                generalError(error);
            } finally {
                this.isUndoing = false;
            }
        },
        /** After a restoration from the history, the score and what depends on it open again */
        reopenSong() {
            location.replace(this.readOnly ? `/tab/${this.tabID}` : location.pathname);
        },
        /** "31 Dec 2026, 18:02" */
        formatDate(iso) {
            return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));
        },
        dismissReplaced() {
            this.replacedState = "";
            history.replaceState({ ...history.state, replaced: undefined }, "");
        },
    },
};
</script>

<template>
    <div
        class="main rehearsal"
        :class='{ editing, writing, light: setting.scoreColor === "light", "with-corner": dockHeight > 0, beginner: !!beginnerLaneData }'
        :style="{ '--beginner-top': `${shownSongHeaderHeight}px`, '--panel-size': panelHeight + '%', '--bar-height': `${barHeight}px`, '--dock-height': `${dockHeight}px`, '--notices-left': `${tileRoom.left}px`, '--notices-bottom': `${tileRoom.bottom}px`, '--center-bottom': `${tileRoom.center}px` }"
    >
        <header ref="editorHeader" class="editor-header rehearsal-dark" :class="{ compact: compactHeader }" v-if="editing && editor">
            <button type="button" class="btn btn-secondary" aria-label="Back" @click="$router.push(`/tab/${tabID}`)">
                <font-awesome-icon v-if="compactHeader" icon="arrow-left" />
                <template v-else>Back</template>
            </button>
            <strong>{{ tab.title }}</strong>
            <div class="editor-history" role="group" aria-label="Edit history">
                <button class="btn btn-secondary" aria-label="Undo" title="Undo (Ctrl+Z)" :disabled="!editor.undo.length || saving" @click="historyStep(true)">
                    <font-awesome-icon icon="rotate-left" />
                </button>
                <button class="btn btn-secondary" aria-label="Redo" title="Redo (Ctrl+Shift+Z)" :disabled="!editor.redo.length || saving" @click="historyStep(false)">
                    <font-awesome-icon icon="rotate-right" />
                </button>
                <details class="versions">
                    <summary class="btn btn-secondary" aria-label="History" title="Saved versions">
                        <font-awesome-icon icon="clock-rotate-left" />
                    </summary>
                    <div>
                        <b>Saved versions</b>
                        <span v-if="!editor.versions.length">No saved versions yet</span>
                        <button class="btn btn-secondary" v-for="(version, i) in editor.versions" :key="i" @click="restoreEditor(version); $event.currentTarget.closest('details').open = false">
                            Restore {{ version.date.toLocaleTimeString() }} · {{ editor.versions.length - i }}
                        </button>
                    </div>
                </details>
            </div>
            <div class="editor-actions">
                <button class="btn btn-secondary" :disabled="!editor.dirty || saving" @click="restoreEditor()">Discard</button>
                <button class="btn btn-primary" :disabled="!editor.dirty || saving" @click="saveEditor()">{{ saving ? "Saving…" : "Save" }}</button>
            </div>
            <button v-if="compactHeader" class="btn btn-secondary" aria-label="Expand header" @click="compactHeader = false">
                <font-awesome-icon icon="chevron-down" />
            </button>
        </header>
        <!-- Fixed, so changing its size does not move the score: the space keeps its place at the top -->
        <div v-if="!editing" class="song-header-space" :style="{ height: `${songHeaderHeight}px` }"></div>
        <div v-if="!editing" ref="songHeader" class="song-header" :class="{ compact: compactSongHeader, writing }">
            <TopBar is-song :library-path="libraryPath" :settings='panel === "settings"' @settings='setPanel(panel === "settings" ? null : "settings")' />
            <SongHeading :song="tab" :song-id="tabID" :library-path="libraryPath" :neighbors="neighbors" :key-signature="setting.showKeySignature ? keySignature : ''"
                :compact="compactSongHeader" :ready="ready" :writing="writing" :settings-open="panel === 'settings'" :beginner="isBeginner" @beginner="isBeginner = !isBeginner"
                :read-only="readOnly" @favorite="toggleFavorite()"
                @lists="isChoosingLists = true" @edit="edit()" @export="openExport()" @settings="setPanel(panel === 'settings' ? null : 'settings')" @history="isHistoryOpen = true" />
            <StateNotice v-if="ready" :listening="stateEntry && readOnly ? formatDate(stateEntry.createdAt) : ''" :replaced="!readOnly && !!replacedState" :busy="isUndoing"
                @back="$router.push(`/tab/${tabID}`)" @undo="undoReplace()" @dismiss="dismissReplaced()" />
            <SettingsPanel
                v-if='panel === "settings" && ready'
                :setting="setting"
                :has-strings="hasStrings"
                :keyboard-staves="keyboardStaves"
                :latency="audioLatency"
                :has-cues="true"
                :sound="`${tracks[selectedTrack].name}: ${tracks[selectedTrack].instrument} · Sonivox ${soundingPreset}`"
                :drum-hits="drumHits"
                :written-route="writtenRoute"
                :linear="linearMidi"
                :warnings="scoreWarnings"
                :techniques="techniques"
                @change="updateView"
                @latency="setLatency"
                @close="closeAllList()"
            />
        </div>

        <ScoreWriter v-if="writing && ready && api" ref="writer" :api="api" :host="$refs.scoreHost" :song-id="tabID" :track="selectedTrack" :playing="playing"
            :header-height="shownSongHeaderHeight"
            @render="writerRender" @track="writerTrack" @rehearse="rehearseDraft" />

        <div class="score-area" @scroll.passive="editorScroll">
            <div class="score-host" ref="scoreHost">
                <div ref="scoreElement" v-pre></div>
                <EditorSelection v-if="editing && ready && barCount" :api="api" :track="selectedTrack" :count="barCount" :section="section" :book="strumBook" :place="tapPlace"
                    :measured="measuredDots" :focus="pitchFocus" :pins="syncPins" :selected-pin="pinned ? selectedMark : -1"
                    :flags="cueFlags" :selected-flag="selectedCue" @cue="(id) => cueFocus = { id, at: Date.now() }"
                    @pin="selectedMark = $event; pinned = true" @command="markCommand"
                    @note="selectEditorNote" @select="selectEditorBar" @play="playEditorBar" />
            </div>
        </div>

        <BeginnerView v-if="beginnerLaneData" :lane="beginnerLaneData" :track-name="tracks[selectedTrack]?.name ?? ''" :get-map="getBarMap" :get-tick="currentTick"
            :get-rate="currentRate" :get-range="currentRange" :latency="audioLatency" :mark-of="beginnerMarkOf"
            :listening='instrument.status !== "off"' :light='setting.scoreColor === "light"' :result="toolbarState.listenResult" @close="isBeginner = false" />

        <ChordPopover v-if="chord" :key="`${chord.bar} ${chord.tick}`" :name="chord.name" :fingering="chord.fingering" :button="chord.button" @close="closeChord()" />

        <div class="count-in-display" v-if="isWaitingForMedia" role="status">Waiting for the recording…</div>
        <div class="count-in-display" v-else-if="countInProgress">
            <span class="visually-hidden" role="status">Lead-in: {{ countInProgress.bars }} bars</span>
            <div aria-hidden="true">
                <span class="beat" :class="{ accent: countInProgress.beat === 1 }">{{ countInProgress.beat }}</span>
                <span>of {{ countInProgress.beatsPerBar }}</span>
                <span class="bar">Bar {{ countInProgress.bar }} of {{ countInProgress.bars }}</span>
                <span class="duration">{{ (countInProgress.durationMs / 1000).toFixed(1) }} s</span>
            </div>
            <div class="notice" role="status">{{ countInNotice }}</div>
        </div>

        <ExportDialog v-if="isExporting" :id="tabID" @close="isExporting = false" />
        <FileHistory v-if="isHistoryOpen" :id="tabID" :title="tab.title" @close="isHistoryOpen = false" @restored="reopenSong()" />

        <CueBanner v-if="!editing && ready" :cues="shownCues" :tracks="tracks" :visible="isGuideVisible" />

        <ListsDialog v-if="isChoosingLists" :id="tabID" :name="tab.title" @close="isChoosingLists = false" />

        <div class="notices" v-if="!editing">
            <div class="media-problem" role="alert" v-if="mediaProblem">
                <span>{{ mediaProblem.text }}</span>
                <button type="button" class="btn btn-primary" @click="chooseSynth()">Use Synth</button>
                <button type="button" class="btn btn-secondary" v-for="audio in audioList.filter((audio) => currentAudio !== `audio-${audio.filename}`).slice(0, 2)" :key="audio.filename"
                    @click="chooseSource(`audio-${audio.filename}`)">
                    Use {{ audio.filename }}
                </button>
                <button type="button" class="btn btn-secondary" v-if="mediaProblem.isFatal" @click="retryMedia()">Try again</button>
                <button type="button" class="btn btn-secondary" v-else @click="mediaProblem = null">Close</button>
            </div>
            <div class="click-notice" role="status" v-if="clickNotice && !isCountingIn">{{ clickNotice }}</div>
            <button type="button" class="btn follow-button" v-if="!isFollowing && !beginnerLaneData" @mousedown.prevent @click="resumeFollow()"
                title="Follow the cursor (F)"><font-awesome-icon icon="location-crosshairs" /> Follow the cursor</button>
        </div>

        <aside :class="{ 'editor-panel rehearsal-dark': editing, 'has-video': editing && isVideo && (section === 'youtube' || section === 'pitch') }">
            <template v-if="editing && editor">
                <input class="resize-panel" type="range" min="25" max="78" v-model.number="panelHeight" aria-label="Panel height" />
                <div class="tool-selector">
                    <nav aria-label="Editing tools">
                        <button v-for="tool in sectionsList" :key="tool" type="button" class="btn"
                            :aria-pressed="section === tool" @click="$router.replace({ query: { ...$route.query, section: tool } })">
                            {{ tool === "youtube" ? "YouTube" : tool === "cues" ? "Cues" : tool === "pitch" ? "Pitch" : "Strumming" }}
                        </button>
                    </nav>
                    <EditorHelp :section="section" />
                </div>
                <div v-if="isVideo && section === 'youtube'" class="video-speed">
                    <button v-for="ms in videoJumps.slice(0, 3)" :key="ms" class="btn btn-secondary" type="button" :disabled="!mediaSource"
                        :aria-label="`Rewind ${-ms / 1000} seconds`" :title="`Rewind ${-ms / 1000} seconds`" @click="moveVideo(ms)">
                        <font-awesome-icon :icon="ms === -3000 ? 'backward-fast' : ms === -1000 ? 'backward' : 'chevron-left'" />
                    </button>
                    <label>
                        <span class="visually-hidden">Video speed</span>
                        <select class="form-select form-select-sm" :value="videoRate" :disabled="!mediaSource" @change="setVideoRate(Number($event.target.value))">
                            <option v-for="rate in videoRates" :key="rate" :value="rate">×{{ rate }}</option>
                        </select>
                    </label>
                    <button v-for="ms in videoJumps.slice(3)" :key="ms" class="btn btn-secondary" type="button" :disabled="!mediaSource"
                        :aria-label="`Forward ${ms / 1000} seconds`" :title="`Forward ${ms / 1000} seconds`" @click="moveVideo(ms)">
                        <font-awesome-icon :icon="ms === 3000 ? 'forward-fast' : ms === 1000 ? 'forward' : 'chevron-right'" />
                    </button>
                    <span v-if="actualVideoRate && actualVideoRate !== videoRate" role="status" :title="`Playing at ×${actualVideoRate}`">×{{ actualVideoRate }}</span>
                </div>
            </template>
            <TileDock v-show="!editing || ((section === 'youtube' || section === 'pitch') && isVideo)" :layout="tileLayout" :visible="shownTiles" :names="tileNames" :is-static="editing"
                @layout="saveTileLayout" @placed="placeTiles" @mousedown="keepFocus">
                <template #pitch>
                    <PitchGuide
                        v-if="!editing && isPitchVisible && ready"
                        :track="selectedTrack"
                        :track-name="tracks[selectedTrack].name"
                        :expression="expression?.find((item) => item.track === selectedTrack && (!editableMedia || item.source === currentAudio))"
                        :get-map="getBarMap"
                        :get-tick="currentTick"
                        :get-rate="currentRate"
                        :get-range="currentRange"
                        :latency="audioLatency"
                        :notes-of="notesOf"
                        :can-measure="!!editableMedia"
                        @measure='setPanel("sync")'
                        @close="isPitchVisible = false"
                    />
                </template>
                <template #strum>
                    <StrumGuide
                        v-if="!editing && isStrumVisible && ready"
                        ref="strumGuide"
                        :book="strumBook"
                        :track="selectedTrack"
                        :track-name="tracks[selectedTrack].name"
                        :get-map="getBarMap"
                        :get-tick="currentTick"
                        :get-rate="currentRate"
                        :get-range="currentRange"
                        :latency="audioLatency"
                        :attacks-of="attacksOf"
                        :fingering-at="fingeringAt"
                        @edit="editStrums()"
                        @close="isStrumVisible = false"
                        @fingering="isChordShown = $event"
                    />
                </template>
                <template #chord>
                    <div id="chord-tile"></div>
                </template>
                <template #video>
                    <!-- Hidden, not removed: the players of YouTube and of the recording live outside of Vue -->
                    <div v-show="isVideo || currentAudio.startsWith('audio-')" class="player-container">
                        <label v-if="!editing && hasSyncOffset" class="sync-offset ps-3 pe-3 p-2">
                            Sync Offset:
                            <input v-model.number="syncOffsetSeconds" type="number" class="form-control" min="-100000" max="100000" step="0.1" /> s
                        </label>
                        <div v-show="isVideo" class="video-frame" :class="{ locked: isListening }">
                            <div ref="youtube" class="player"></div>
                        </div>
                        <!-- Under the video and not over it: the player stays in sight, but it does not take clicks -->
                        <div v-if="isListening && isVideo" class="listen-lock" role="status" aria-label="The video is being listened to">
                            <span><strong>Listening to the video.</strong> It plays the parts it needs by itself, and does not take clicks until it finishes.</span>
                            <button type="button" class="btn btn-secondary btn-sm" @click="$refs.listenPanel?.stop()">Stop</button>
                        </div>
                        <audio v-show="currentAudio.startsWith('audio-')" ref="audioPlayer" class="player" controls hidden></audio>
                    </div>
                </template>
            </TileDock>
            <div class="editor-content" v-if="editing && editor" @scroll.passive="editorScroll">
                <p class="editor-error" role="alert" v-if="editorError">{{ editorError }}</p>
                <p class="editor-error" role="alert" v-if="mediaProblem && section === 'youtube'">
                    {{ mediaProblem.text }}
                    <button class="btn btn-secondary" @click="retryMedia()">Try again</button>
                </p>
                <fieldset v-if="ready && barCount" :disabled="saving"
                    :aria-label='section === "youtube" ? "YouTube" : section === "cues" ? "Cues" : section === "pitch" ? "Pitch" : "Strumming patterns"'>
                    <template v-if="section === 'youtube'">
                        <SyncTimeline v-if="isVideo && mediaSource && syncPins.length" :pins="syncPins" :bars="getBarMap().bars" :duration-ms="videoDuration() * 1000"
                            :selected="pinned ? selectedMark : -1" :now="currentMediaTime" @pin="selectedMark = $event; pinned = true" @seek="seekVideo" />
                        <SyncEditor v-if="isVideo && youtube.videoID && mediaSource" :key="currentAudio + editorRevision"
                            :media="youtube" direct :note="selectedNote" :selected-index="selectedMark" :pinned="pinned" @select="selectedMark = $event; pinned = true"
                            @play="playEditorBar" @unpin="pinned = false"
                            :bars="getBarMap()" :first-bar="editorBar" :changed-bar="changedBar"
                            :is-previewing="isPreviewing" :media-time="currentMediaTime"
                            :tracks="scoreTracks()" :tap-time="tapTime"
                            @roll="rollForTaps" @halt="haltTaps" @audition="audition" @point="tapPlace = $event"
                            @draft="draftMarks" @listen="listenToMark" @stop="stopPreview" @close="$router.push(`/tab/${tabID}`)" ref="syncEditor">
                            <ListenPanel :get-range="currentRange" :score="api.score" :bars="getBarMap()" :track="selectedTrack" :source="currentAudio" :sync="mediaMap" is-video
                                :expression="expression" :open="openEar" :get-duration="videoDuration" @marks="foundMarks" @measured="setExpression" @busy="setListening" @parts="showParts"
                                @forget="forgetExpression" ref="listenPanel" />
                        </SyncEditor>
                        <details class="video-tools" :open="!isVideo">
                            <summary>Manage videos</summary>
                            <form @submit.prevent="addVideo()">
                                <input class="form-control" aria-label="YouTube URL" placeholder="YouTube URL" v-model="videoURL" />
                                <button class="btn btn-primary" :disabled="!ready || saving">Add</button>
                            </form>
                            <div v-if="youtubeList.length">
                                <select class="form-select" aria-label="Video" :value="isVideo ? currentAudio.slice(8) : ''" @change="chooseSource('youtube-' + $event.target.value)">
                                    <option value="" disabled>Choose video</option>
                                    <option v-for="video in youtubeList" :key="video.videoID" :value="video.videoID">{{ video.videoID }}</option>
                                </select>
                                <button class="btn btn-secondary" :disabled="!isVideo || !youtube.videoID || saving" @click="removeVideo()">Remove</button>
                            </div>
                        </details>
                    </template>
                    <CuePanel v-if="section === 'cues'" :key="editorRevision"
                        :cues="tab.cues" :tracks="tracks" :map="getBarMap()" :cursor-bar="editorBar" :selected-bars="selectedBars"
                        :timing="cueTiming" :preview="previewCue" :add-clip="addClip" :clip-name="clipName" :focus="cueFocus" @selected="selectedCue = $event"
                        :version="cueVersion" :find-cues="findCues" @change="setCues" @installed="prepareVoices()"
                        @close="$router.push(`/tab/${tabID}`)" />
                    <template v-if="section === 'pitch'">
                        <select class="form-select" aria-label="Track" :value="selectedTrack" @change="changeTrack(Number($event.target.value))">
                            <option v-for="track in tracks" :key="track.id" :value="track.id">{{ track.name }}</option>
                        </select>
                        <PitchEditor :expression="expression ?? []" :saved="editor.saved.expression" :track="selectedTrack" :track-name="tracks[selectedTrack].name"
                            :source="currentAudio" :note="selectedNote" :notes-of="notesOf" :bar-length="barLength"
                            @change="editor.change({ expression: $event })" @focus="(bar, tick) => pitchFocus = { bar, tick }" @play="playEditorBar"
                            @source="chooseSource($event)" @shown="pitchSource = $event" />
                    </template>
                    <template v-if="section === 'strumming'">
                        <select class="form-select" aria-label="Track" :value="selectedTrack" @change="changeTrack(Number($event.target.value))">
                            <option v-for="track in tracks" :key="track.id" :value="track.id">{{ track.name }}</option>
                        </select>
                        <StrumEditor :key="selectedTrack + '-' + editorRevision" :book="strumBook" :track="selectedTrack"
                            :track-name="tracks[selectedTrack].name" :map="getBarMap()" :cursor-bar="editorBar" :selected-bars="selectedBars"
                            :selected-id="selectedPattern" @select="selectedPattern = $event"
                            :attacks-of="attacksOf" @change="editor.change({ strum: $event })" @close="$router.push(`/tab/${tabID}`)" />
                    </template>
                </fieldset>
            </div>
        </aside>

        <RehearsalBar v-if="!editing"
            ref="bar"
            :state="toolbarState"
            :panel="panel"
            :sections="sections"
            :cursor-bar="cursor.bar"
            :bar-count="barCount"
            :loop="loopBars"
            :get-map="getBarMap"
            :get-tick="currentTick"
            @update:panel="setPanel"
            @command="toolbarCommand"
            @section="goToSection"
            @height="barHeight = $event"
            @mousedown="keepFocus"
        >
            <ControlPanel
                v-if='["speed", "countIn", "metronome", "volume", "transpose"].includes(panel)'
                :panel="panel"
                :speed="speed"
                :bpm="practiceTempo"
                :written-bpm="writtenTempo"
                v-model:count-in="countInSettings"
                :plan="countInPreview"
                :metronome="enableMetronome"
                :metronome-reason="metronomeReason"
                :metronome-style="metronomeStyle"
                :mixer="mixer"
                :master="masterVolume"
                :master-muted="isMasterMuted"
                :has-guide="true"
                v-model:transpose="transpose"
                :blocked="synthOnlyReason"
                @speed="setSpeed"
                @step-bpm="stepTempo"
                @toggle-metronome="toggleMetronome()"
                @update:metronome-style="setMetronomeStyle"
                @mix="changeMix()"
                @master="setMaster"
                @toggle-master-mute="toggleMasterMute()"
                @close="closeAllList()"
            />

            <PlayingPanel
                v-if="panel === 'listen'"
                :state="instrument"
                :track="tracks[selectedTrack]?.name ?? ''"
                :can-mute="!synthOnlyReason && !mixer.isMuted(selectedTrack)"
                @toggle="listener.toggle()"
                @input="listener.choose($event)"
                @channel="listener.setChannel($event)"
                @measure="listener.measure($event)"
                @cancel="listener.cancelMeasure()"
                @delay="listener.setDelay($event)"
                @leaks="listener.setLeaks($event)"
                @margin="listener.setMargins($event)"
                @mute="toggleTrackMix('mute')"
                @close="closeAllList()"
            />

            <SyncEditor
                v-if="panel === 'sync' && editableMedia"
                class="list"
                :key="currentAudio"
                :media="editableMedia"
                :bars="getBarMap()"
                :first-bar="cursor.bar"
                :changed-bar="changedBar"
                :is-previewing="isPreviewing"
                :media-time="currentMediaTime"
                @preview="previewMarks"
                @stop="stopPreview"
                @confirm="confirmMarks"
                @close="closeSyncEditor"
                ref="syncEditor"
            >
                <ListenPanel :get-range="currentRange" :score="api.score" :bars="getBarMap()" :track="selectedTrack" :source="currentAudio" :sync="mediaMap" :is-video="isVideo"
                    :expression="expression" :open="openEar" :get-duration="videoDuration" @marks="foundMarks" @measured="setExpression" @busy="setListening" @parts="showParts"
                    @forget="forgetExpression" ref="listenPanel" />
            </SyncEditor>

            <TrackMixer
                v-if="panel === 'track'"
                :hybrid="hybridAudio"
                :tones="guitarTones"
                :impulses="guitarIRs"
                :string-tracks="stringTracks"
                @tone="changeTone"
                :routes="engineRoutes"
                :programs="enginePrograms"
                @engine="chooseEngine"
                class="list"
                :tracks="tracks"
                :selected="selectedTrack"
                :mixer="mixer"
                :blocked="synthOnlyReason"
                :master="masterVolume"
                :master-muted="isMasterMuted"
                :shown-tracks="shownTracks"
                :lead-tracks="leadTracks"
                :sounding="playing && !isCountingIn ? sounding : []"
                @toggle-lower-others="toggleLowerOthers"
                @toggle-multitrack="toggleMultitrack"
                :default-track="defaultTrack"
                @toggle-default="toggleDefaultTrack"
                @select="changeTrack"
                @change="changeMix"
                @update:master="setMaster"
                @toggle-master-mute="toggleMasterMute"
                :has-guide="true"
                v-model:guide-visible="isGuideVisible"
                @edit-cues='setPanel("cues")'
                @export-mix="exportMix()"
                @import-mix="$refs.mixFile.click()"
                @close="closeAllList()"
            />

            <input type="file" ref="mixFile" accept=".json" aria-label="Mix file" hidden @change="importMix($event.target)" />

            <AudioSourceList v-if="panel === 'audio'" :song-id="tab.id" :current="currentAudio" :hybrid="hybridAudio" :engine-state="engineRoutes[-1] ?? ''"
                :has-backing-track="enableBackingTrack" :videos="youtubeList" :recordings="audioList" :can-edit-marks="!!editableMedia && !mediaProblem?.isFatal"
                @synth="chooseSynth" @backing-track="chooseBackingTrack()" @source="chooseSource" @marks="openSyncEditor()" @close="closeAllList()" />
        </RehearsalBar>
    </div>
</template>

<style scoped lang="scss" src="./player-page.scss"></style>
