// The score: alphaTab and how it draws the song, the tracks that are seen, and their colors.
// Methods of PlayerPage.vue: `this` is the page.
import { findPreferredTrack } from "@/app/app.ts";
import { notify } from "@kyvg/vue3-notification";
import { MUSIC_FONT_SOURCES } from "@/shared/music/font.ts";
import { getKeySignature } from "@/shared/music/key-signature.ts";
import { readSavedTone } from "@/audio/hybrid.ts";
import { Mixer } from "@/audio/mixer.ts";
import { sendArticulations } from "@/audio/synth.ts";
import { setupCueMarks } from "@/features/cues/cue-marks.ts";
import { drumLegend, instrument, routeProblems, scoreWarnings } from "@/features/library/score-view.ts";
import { setupListenMarks } from "@/features/listen/listen-marks.ts";
import { setupBarMarks } from "@/features/sync/bar-marks.ts";
import { tuner } from "@/features/tuner/state.ts";
import { tuningOfSong } from "@/features/tuner/tunings.ts";
import { BarMap, readBarMap } from "../bar-map.ts";
import { setupBeatCursor } from "../beat-cursor.ts";
import { raiseEffects, readTextChords, separateTexts, setupChordMarks } from "../chord-marks.ts";
import { countIn, readCountIn } from "../count-in.ts";
import { setupFollowCursor } from "../follow-cursor.ts";
import { prepareLyrics, setupLyrics } from "../lyrics.ts";
import { setupSelection } from "../selection.ts";
import { NORMAL_SPEED } from "../speed.ts";
import { setupStringNames } from "../string-names.ts";
import { alphaTab, PlayerState, ScrollMode, StaveProfile } from "./alpha-tab.js";

/** Two clicks on the same beat within this time start playback there */
const DOUBLE_CLICK_MS = 400;

/** What each style of the settings shows of a staff with strings */
const STYLES = {
    tab: { profile: StaveProfile.Tab, tablature: true, notation: false },
    "horizontal-tab": { profile: StaveProfile.Tab, tablature: true, notation: false },
    score: { profile: StaveProfile.Score, tablature: false, notation: true },
    "score-tab": { profile: StaveProfile.ScoreTab, tablature: true, notation: true },
};

/** The fret numbers in the color of their string, from the first one. A bass of five strings has its own. */
const STRING_COLORS = ["#bf3732", "#fff800", "#0080ff", "#e07b39", "#2A8E08", "#A349A4"];
const FIVE_STRING_COLORS = ["#b1da68", "#bf3732", "#fff800", "#0080ff", "#e07b39"];
/** The yellow cannot be read on white */
const LIGHT_SECOND_STRING = "#b5a33a";

/** The page shows the title and the names itself: the score starts with the music */
const HIDDEN_TEXTS = ["scoreTitle", "scoreSubTitle", "scoreArtist", "scoreAlbum", "scoreWords", "scoreMusic", "scoreWordsAndMusic", "scoreCopyright"];

/** Drums and keyboards have no tablature, whatever the style */
const hasTablature = (staff) => !staff.isPercussion && staff.tuning.length > 0;

/** The name of a track as the page shows it: the instrument when the file gives none */
const trackName = (track) => (track.name ?? "").trim() || (track.shortName ?? "").trim() || instrument(track);

const trackList = (score) =>
    score.tracks.map((track) => ({
        id: track.index,
        name: trackName(track),
        instrument: instrument(track),
        drums: track.staves.some((staff) => staff.isPercussion),
        program: track.playbackInfo.program,
    }));

/** The mix saved with the song, for these tracks */
const mixerFor = (score, saved) =>
    new Mixer(
        score.tracks.map((track) => ({
            index: track.index,
            name: (track.name ?? "").trim(),
            program: track.playbackInfo.program,
            isPercussion: track.staves.some((staff) => staff.isPercussion),
            tuning: [...track.staves[0].tuning],
        })),
        saved,
    );

export const scoreMethods = {
    /** The tuner starts on the tuning of the track that is shown */
    shareTuning() {
        const track = this.api?.score?.tracks[this.selectedTrack];
        const staff = track?.staves[0];
        tuner.song = staff && !staff.isPercussion && staff.tuning.length ? tuningOfSong(`This song · ${this.tracks[this.selectedTrack]?.name || "track"}`, [...staff.tuning]) : null;
    },

    /** @param trackID The track to show, -1 for the one of the instrument the musician plays */
    async load(trackID) {
        this.closeScore();
        // alphaTab measures the texts once, so the letters have to be there. Without them it uses Arial.
        await Promise.all(["400", "700"].map((weight) => document.fonts.load(`${weight} 15px "Archivo Variable"`))).catch(console.warn);
        if (this._isLeaving) return;
        this.savePracticeValue("trackID", await this.openScore(trackID));
    },

    /** Bars of the score in playback order. Read again when alphaTab rebuilds them. */
    getBarMap() {
        const cache = this.api?.tickCache;
        if (!cache) return new BarMap([]);
        if (this._barMapSource !== cache) {
            this._barMapSource = cache;
            this._barMap = readBarMap(this.api);
        }
        return this._barMap;
    },

    /**
     * Draws the song in the page and makes it playable.
     * @param wanted The track to show; it may not exist
     * @returns {Promise<number>} The track that is shown, once the score is there
     */
    openScore(wanted) {
        this.closeScore();
        const element = this.$refs.scoreElement;
        if (!(element instanceof HTMLElement)) return Promise.reject(new Error("The page has no place for the score"));
        this.api = new alphaTab.AlphaTabApi(element, this.scoreSettings());
        // The browser tests read the score through it
        window.api = this.api;
        this.dressScore(element);
        this.attachGuides(element);
        this.connectPlayer();
        this.connectClicks();
        this.api.playerFinished.on(() => this.finished());
        return new Promise((resolve) => {
            this.api.scoreLoaded.on((score) => {
                // The writer draws its draft: the song stays as it was
                if (this._writerReload) {
                    this._writerReload = false;
                    this.writerLoaded(score);
                } else {
                    resolve(this.showScore(score, wanted));
                }
            });
        });
    },

    scoreSettings() {
        return {
            core: { file: this.scoreURL, engine: "html5", smuflFontSources: MUSIC_FONT_SOURCES },
            notation: {
                // The rhythm goes on the tablature only when there is no staff with it
                rhythmMode: alphaTab.TabRhythmMode.Automatic,
                elements: Object.fromEntries(HIDDEN_TEXTS.map((name) => [name, false])),
            },
            player: {
                enablePlayer: true,
                // Also without sound: the cursor shows where playing starts
                enableCursor: true,
                enableAnimatedBeatCursor: true,
                enableUserInteraction: !this.editing,
                playerMode: alphaTab.PlayerMode.EnabledSynthesizer,
                // Compressed: a third smaller than the .sf2 (tests/fixtures), with the same instruments
                soundFont: "/soundfont/sonivox.sf3",
                // It scrolls once playing. Opening, it would jump past the names of the song.
                scrollMode: ScrollMode.Off,
                // Under the header, whichever size it has (#31)
                scrollOffsetY: this.scrollOffsetY(),
            },
            display: {
                staveProfile: this.staveProfile(),
                layoutMode: this.layoutMode(),
                resources: { tablatureFont: '700 15px "Archivo Variable", Arial' },
                // 0 means as many as fit
                barsPerRow: this.setting.barsPerRow || -1,
                scale: this.setting.scale,
                // Room between the notes, and between the lines of text over them
                stretchForce: 1.5,
                effectBandPaddingBottom: 4,
                // Between one line of bars and the next
                systemPaddingTop: 14,
                systemPaddingBottom: 10,
            },
        };
    },

    /** What the page adds to the drawing of alphaTab: its letters and colors, the chords, the lyrics */
    dressScore(element) {
        const { Environment, NotationElement, model } = alphaTab;
        this.applyFonts();
        this.applyPaper();
        setupBeatCursor(this.api);
        setupStringNames(Environment, model.Font.withFamilyList(['"Archivo Variable"', "Arial"], 13, model.FontStyle.Plain, model.FontWeight.Bold));
        separateTexts(alphaTab);
        raiseEffects(alphaTab);
        setupChordMarks(element, this.api, NotationElement.EffectChordNames, {
            press: this.toggleChord,
            enter: (chord) => this.isOpenChord(chord) || this.showChord(chord),
            leave: this.leaveChord,
        });
        setupLyrics(Environment, NotationElement.EffectLyrics);
        // What is drawn again leaves the open fingering without its place
        this.api.renderStarted.on(() => this.chord = null);
    },

    /** The loop, the transport, the cues and the marks over the score */
    attachGuides(element) {
        // The loop is chosen by dragging over the bars; the editor chooses bars its own way
        if (!this.editing) {
            this.selection = setupSelection(element, this.api, () => this.getBarMap(), {
                onCreated: () => this.isLooping = true,
                onCleared: () => this.isLooping = false,
            });
        }
        this.transport = this.createTransport();
        this.guide = this.createGuide();
        this.guide.setCues(this.tab.cues);
        this.cueMarks = setupCueMarks(element, this.api);
        this.showCueMarks();
        if (!this.editing) {
            this.listenMarks = setupListenMarks(element, this.api, () => this.instrument.margins);
            this.listener = this.createListener();
        }
        this.barMarks = setupBarMarks(element, this.api);
        this.applyLatency();
        this.isFollowing = true;
        this.followCursor = setupFollowCursor(this.api, () => this.playing, (isFollowing) => this.isFollowing = isFollowing);
    },

    /** What the player of alphaTab says while the song loads and plays */
    connectPlayer() {
        const { api } = this;
        api.playerPositionChanged.on(({ currentTick }) => {
            this.updateCursorInfo(currentTick);
            if (this.panel === "track") this.updateSounding(currentTick);
        });
        // When the pause is confirmed, alphaTab goes back to the last beat
        api.playerStateChanged.on(({ state }) => {
            if (state === PlayerState.Paused && this.seekAfterPause !== null) {
                api.tickPosition = this.seekAfterPause;
                this.seekAfterPause = null;
            }
        });
        api.playbackRangeChanged.on(() => {
            // It may come after leaving the page
            if (!this.api) return;
            this.playbackRange = api.playbackRange;
            this._lastLoop = this.currentLoopBars() ?? this._lastLoop;
            this.mediaClick?.setRange(api.playbackRange);
            this.refreshGuide();
            // The loop that is being put back, or that came with the song, is already saved
            if (this.ready && !this.rangeToRestore && !this.pendingRange) this.savePracticeValue("range", this.currentLoopBars());
        });
        api.midiLoad.on(() => this.midiLoaded());
        api.soundFontLoaded.on(() => this.fontStatus = "Sonivox loaded");
        api.player?.soundFontLoadFailed.on(() => {
            this.fontStatus = "SoundFont unavailable";
            notify({ type: "error", text: "Cannot load Sonivox. Choose another audio source." });
        });
        // A download started for the synthesizer may end once a recording has taken its place.
        // The recording does not need it, and loading it there pauses the recording.
        const { player } = api;
        const loadSoundFont = player.loadSoundFont;
        player.loadSoundFont = (data, append) => {
            if (!this.mediaSource) loadSoundFont.call(player, data, append);
        };
        api.player?.instance?.worker?.addEventListener("message", ({ data }) => this.engineMessage(data));
        api.playerReady.on(() => {
            // It may come after leaving the page
            if (this.api) this.playerReady();
        });
        // iOS 16.4 and later: the music plays also with the silent switch on
        if ("audioSession" in navigator) {
            try {
                navigator.audioSession.type = "playback";
            } catch (error) {
                console.warn("The silent switch may mute the music", error);
            }
        }
    },

    /** The string models play palm mutes, harmonics and hammer-ons as they are written */
    midiLoaded() {
        sendArticulations(this.api);
        const tones = {};
        for (const [id, saved] of Object.entries(this.practiceValue("guitarTones", {}) ?? {})) {
            const tone = readSavedTone(saved);
            if (tone) tones[id] = tone;
        }
        // A cabinet loaded from a file is not saved: it stays while the page is open
        for (const id of Object.keys(this.guitarIRs)) {
            if (this.guitarTones[id]?.cabinet === 4) tones[id] = this.guitarTones[id];
        }
        this.guitarTones = tones;
        this.stringTracks = (this.api.score?.tracks ?? []).filter((track) => track.playbackInfo.program >= 24 && track.playbackInfo.program <= 37 && track.staves.some(hasTablature)).map((track) =>
            track.index
        );
        if (this.hybridAudio) this.configureEngine();
    },

    /** The synthesizer worker tells its presets, and which engine plays each track */
    engineMessage(data) {
        if (data.cmd === "tabula.presets") this.presets = data.presets;
        if (data.cmd !== "tabula.route" || !this.hybridAudio) return;
        if (data.track === -1) {
            this.engineRoutes = {};
            this.enginePrograms = {};
        }
        if (data.route === "Rust" && Number.isInteger(data.program)) this.enginePrograms[data.track] = data.program;
        else delete this.enginePrograms[data.track];
        this.engineRoutes[data.track] = data.route;
    },

    /** Each new player: the bars as they are played, and the levels, the loop and the place of the song */
    playerReady() {
        const map = this.getBarMap();
        if (!this.linearMidi) this.writtenRoute = map.bars.some((bar, i) => bar.index !== i) ? map.bars.map((bar) => bar.index + 1).join(" → ") : "";
        this.barCount = map.barCount;
        this.updateSections(map);
        this.refreshSync();
        this.refreshGuide();
        this.updateCursorInfo(this.api.tickPosition);
        // A new player starts with its own levels. alphaTab sets them right after this event, so ours go later.
        setTimeout(() => {
            if (!this.api?.score) return;
            this.applyMix();
            this.applyTranspose();
        }, 0);
        const saved = this.pendingRange;
        this.pendingRange = null;
        if (saved && saved.to < map.barCount) this.selection.setLoop(saved);
        this.restoreRange();
        if (this.rangeToRestore) setTimeout(() => this.returnToPlace(), 0);
        if (this.openPlace) setTimeout(() => this.goToOpenPlace(), 0);
    },

    /**
     * A click on the score moves the cursor there, and goes on playing from it with the count-in. A double
     * click starts playing there. A drag over the bars chooses the loop instead.
     */
    connectClicks() {
        this.api.beatMouseDown.on((beat) => {
            this.openPlace = null;
            this.seekDownBeat = this.beatPlace(beat);
        });
        this.api.beatMouseUp.on((beat) => {
            const place = this.seekDownBeat;
            this.seekDownBeat = null;
            if (!place || place !== this.beatPlace(beat)) return;
            // With a loop, only a click inside it
            if (this.selection && !this.selection.isWithinSelection(beat)) return;
            const now = performance.now();
            const isDouble = this.lastClick?.key === place && now - this.lastClick.time < DOUBLE_CLICK_MS;
            this.lastClick = { key: place, time: now };
            this.transport.moved();
            if (this.playing || (isDouble && this.canPlay())) this.restart();
        });
    },

    /** The score is there: the page takes its tracks, and the controls what was saved with the song */
    showScore(score, wanted) {
        readTextChords(score, alphaTab.model.Chord);
        this.scoreWarnings = [...routeProblems(score), ...scoreWarnings(score)];
        this.colorStrings(score);
        this.embeddedSync = score.exportFlatSyncPoints();

        const preferred = wanted === -1 ? findPreferredTrack(score.tracks, this.setting.preferredInstrument)?.index ?? 0 : wanted;
        const track = preferred >= 0 && preferred < score.tracks.length ? preferred : 0;
        this.selectedTrack = track;
        this.linearMidi = false;
        this.writtenRoute = "";
        this.showStaves(score);
        const others = this.practiceValue("shownTracks", null)?.filter((id) => id !== track && id < score.tracks.length);
        this.shownTracks = !this.editing && others ? [track, ...others] : null;
        this.applyStaveProfile();
        this.renderShownTracks();
        // The tempo is written over the first bar, also when the file hides it
        const tempo = score.masterBars[0]?.tempoAutomations[0];
        if (tempo) tempo.isVisible = true;
        this.keySignature = getKeySignature(score.tracks[track].staves[0].bars[0]);

        this.currentAudio = this.openingSource();
        this.mixer = mixerFor(score, this.practiceValue("mix"));
        this.applyMix();
        this.enableMetronome = this.practiceValue("enableMetronome", false);
        this.countInSettings = readCountIn(this.practiceValue("enableCountIn", false), this.practiceValue("countIn", {}));
        this.transpose = this.practiceValue("transpose", 0);
        this.isLooping = !this.editing && this.practiceValue("isLooping", false);
        this.isBeginner = !this.editing && !this.writing && this.practiceValue("beginner", false);
        // The editor plays the video at its own speed
        this.setSpeed(this.editing ? this.videoRate * 100 : this.practiceValue("speed", NORMAL_SPEED));
        this.scrollMode = this.scrollModeOf();
        this.tracks = trackList(score);
        this.enableBackingTrack = this.hasBackingTrack();
        this.shareTuning();
        this.ready = true;
        return track;
    },

    /** What plays when the song opens: what was chosen the last time. The editor of videos opens on one. */
    openingSource() {
        const saved = this.practiceValue("audio", "synth");
        if (!this.editing) return saved;
        const id = this.$route.query.video ?? saved.slice("youtube-".length);
        const video = this.youtubeList.find((item) => item.videoID === id) ?? this.youtubeList[0];
        return this.section === "youtube" && video ? "youtube-" + video.videoID : "synth";
    },

    /** What the view keeps of a score changed by the writer: only the drawing and the track list */
    writerLoaded(score) {
        readTextChords(score, alphaTab.model.Chord);
        this.colorStrings(score);
        this.showStaves(score);
        if (this.shownTracks) this.shownTracks = this.shownTracks.filter((id) => id < score.tracks.length);
        this.applyStaveProfile();
        const tempo = score.masterBars[0]?.tempoAutomations[0];
        if (tempo) tempo.isVisible = true;
        const tracks = trackList(score);
        if (tracks.map((track) => track.name).join("\n") !== this.tracks.map((track) => track.name).join("\n")) {
            this.tracks = tracks;
            this.mixer = mixerFor(score, this.practiceValue("mix"));
        }
        this.keySignature = getKeySignature(score.tracks[this.selectedTrack].staves[0].bars[0]);
    },

    /** Takes the score and all that hangs from it out of the page, and leaves the controls as for a new one */
    closeScore() {
        // Not through the transport: the player is going away
        countIn.cancel();
        this.leaveMedia();
        this.listener?.dispose();
        this.guide?.dispose();
        this.undoCursorDelay?.();
        this.followCursor?.dispose();
        this.api?.destroy();
        // Also gives back the selection methods of alphaTab
        this.selection?.clear();
        clearTimeout(this._rangeTimer);
        Object.assign(this, {
            api: undefined,
            transport: null,
            listener: null,
            listenMarks: null,
            guide: null,
            cueMarks: null,
            barMarks: null,
            undoCursorDelay: null,
            followCursor: null,
            selection: null,
            _lastLoop: null,
        });
        Object.assign(this, {
            ready: false,
            playing: false,
            currentAudio: "synth",
            youtube: {},
            syncOffsetSeconds: -1,
            enableMetronome: false,
            isLooping: false,
            playbackRange: null,
            rangeToRestore: null,
            scrollMode: ScrollMode.Continuous,
            isCountingIn: false,
            isWaitingForMedia: false,
            countInProgress: null,
            countInNotice: "",
            seekDownBeat: null,
            lastClick: null,
            seekAfterPause: null,
            shownCues: [],
            chord: null,
        });
        this.setSpeed(NORMAL_SPEED);
    },

    layoutMode() {
        return this.setting.scoreStyle === "horizontal-tab" ? alphaTab.LayoutMode.Horizontal : alphaTab.LayoutMode.Page;
    },

    /** A horizontal tab is one long line: it only works if it moves by itself */
    scrollModeOf() {
        return this.setting.scoreStyle === "horizontal-tab" ? ScrollMode.Smooth : this.setting.scrollMode;
    },

    staveProfile() {
        return STYLES[this.setting.scoreStyle]?.profile ?? StaveProfile.Default;
    },

    /** Guitar Pro files may hide the tablature or the staff: the style of the settings decides */
    showStaves(score) {
        const style = STYLES[this.setting.scoreStyle];
        if (!style) return;
        for (const staff of score.tracks.flatMap((track) => track.staves)) {
            if (!hasTablature(staff)) continue;
            staff.showTablature = style.tablature;
            staff.showStandardNotation = style.notation;
        }
    },

    /** The fret numbers in the color of their string, unless the settings say otherwise */
    colorStrings(score) {
        const { Color, NoteStyle, NoteSubElement } = alphaTab.model;
        const scheme = this.setting.noteColor;
        const usual = STRING_COLORS.map((hex, i) => i === 1 && this.setting.scoreColor === "light" ? LIGHT_SECOND_STRING : hex).map((hex) => Color.fromJson(hex));
        const fiveStrings = FIVE_STRING_COLORS.map((hex) => Color.fromJson(hex));
        for (const staff of score.tracks.flatMap((track) => track.staves)) {
            const colors = scheme === "five-string" && staff.stringTuning.tunings.length === 5 ? fiveStrings : usual;
            for (const beat of staff.bars.flatMap((bar) => bar.voices.flatMap((voice) => voice.beats))) {
                for (const note of beat.notes) {
                    if (scheme === "none") {
                        note.style = undefined;
                        continue;
                    }
                    note.style = new NoteStyle();
                    note.style.colors.set(NoteSubElement.GuitarTabFretNumber, colors[note.string - 1]);
                }
            }
        }
    },

    /** The score is written with the letters of the application */
    applyFonts() {
        const { NotationElement } = alphaTab;
        const { Font, FontStyle, FontWeight } = alphaTab.model;
        const { resources } = this.api.settings.display;
        const family = '"Archivo Variable", Arial, sans-serif';
        for (const [element, font] of resources.elementFonts) {
            resources.elementFonts.set(element, new Font(family, font.size, FontStyle.Plain, font.weight));
        }
        for (const [element, size] of [[NotationElement.EffectMarker, 16], [NotationElement.EffectChordNames, 16]]) {
            resources.elementFonts.set(element, new Font(family, size, FontStyle.Plain, FontWeight.Bold));
        }
        resources.elementFonts.set(NotationElement.EffectLyrics, new Font(family, 14, FontStyle.Plain, FontWeight.Regular));
    },

    /** Colors of the lines and the symbols, and what is written over them */
    applyPaper() {
        const isDark = this.setting.scoreColor === "dark";
        const [lines, glyphs, texts, numbers] = isDark ? ["#777773", "#ececea", "#c9c9c4", "#a5a5a0"] : ["#a5a5a5", "#141414", "#141414", "#5c5c58"];
        const { resources } = this.api.settings.display;
        const colors = { staffLineColor: lines, barSeparatorColor: lines, mainGlyphColor: glyphs, secondaryGlyphColor: glyphs, scoreInfoColor: texts, barNumberColor: numbers };
        for (const [name, color] of Object.entries(colors)) {
            resources[name] = alphaTab.model.Color.fromJson(color);
        }
        this.api.settings.notation.elements.set(alphaTab.NotationElement.EffectLyrics, this.setting.showLyrics !== false);
    },

    /** The selected track in the chosen style, or as a score if it has no strings. */
    applyStaveProfile() {
        const track = this.api.score.tracks[this.selectedTrack];
        this.hasStrings = track.staves.some(hasTablature);
        this.drumHits = drumLegend(track);
        this.keyboardStaves = !this.hasStrings && !track.staves.some((s) => s.isPercussion) && track.staves.length > 1 ? track.staves.filter((s) => s.showStandardNotation).length : 0;
        // A profile leaves out the tracks that do not have that kind of staff
        const isMixed = this.displayedTracks().some((shown) => shown.staves.some(hasTablature) !== this.hasStrings);
        this.api.settings.display.staveProfile = isMixed ? StaveProfile.Default : this.hasStrings ? this.staveProfile() : StaveProfile.Score;
        this.api.updateSettings();
    },

    updateView(key, value) {
        const track = this.api.score.tracks[this.selectedTrack];
        if (key === "keyboardStaves") {
            track.staves.forEach((staff, i) => staff.showStandardNotation = i < value);
        } else {
            this.setting[key] = value;
            localStorage.setItem("userSetting", JSON.stringify(this.setting));
            if (key === "showCueMarks") {
                this.showCueMarks();
            }
            // They are around the score
            if (["showCueMarks", "toolbarAutoHide", "cornerSide"].includes(key)) {
                return;
            }
            const { display } = this.api.settings;
            display.scale = this.setting.scale;
            display.barsPerRow = this.setting.barsPerRow || -1;
            display.layoutMode = this.layoutMode();
            this.scrollMode = this.scrollModeOf();
            this.applyPaper();
            this.colorStrings(this.api.score);
            this.showStaves(this.api.score);
        }
        this.applyStaveProfile();
        this.renderShownTracks();
    },

    /** The song always opens on this track. Again, and it opens on the last one that was seen. */
    toggleDefaultTrack(track) {
        this.defaultTrack = this.defaultTrack === track ? null : track;
        this.savePracticeValue("defaultTrack", this.defaultTrack);
    },

    displayedTracks() {
        return (this.shownTracks ?? [this.selectedTrack]).map((id) => this.api.score.tracks[id]);
    },

    renderShownTracks() {
        const tracks = this.displayedTracks();
        prepareLyrics(tracks, this.api.score.tracks);
        this.api.renderTracks(tracks);
    },

    /** Change the displayed track. The music goes on and the saved mix stays as it is. */
    changeTrack(trackID) {
        if (this.shownTracks) {
            this.toggleShownTrack(trackID);
            return;
        }
        this.showTracks([trackID], false);
        this.closeAllList();
    },

    /** With several tracks, each one is added or taken away. The last one stays. */
    toggleShownTrack(trackID) {
        const isShown = this.shownTracks.includes(trackID);
        const tracks = isShown ? this.shownTracks.filter((id) => id !== trackID) : [...this.shownTracks, trackID];
        if (tracks.length) this.showTracks(tracks, true);
    },

    toggleMultitrack() {
        this.showTracks([this.selectedTrack], !this.shownTracks);
    },

    showTracks([main, ...others], isMultitrack) {
        this.selection?.prepareTrackChange();
        this.selectedTrack = main;
        this.shownTracks = isMultitrack ? [main, ...others] : null;
        this.listenToTrack();
        this.applyMix();
        this.applyStaveProfile();
        this.renderShownTracks();
        this.savePracticeValue("trackID", main);
        this.savePracticeValue("shownTracks", this.shownTracks);
    },
};
