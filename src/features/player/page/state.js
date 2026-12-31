// What the player page keeps on screen. Only what the template or a watcher reads is reactive: alphaTab, the
// transport and the media sources are plain fields of the component (see PlayerPage.vue).
import { getSetting } from "@/app/app.ts";
import { getAudioLatency } from "../cursor-delay.ts";
import { getLowerOthers, getMasterVolume, Mixer } from "@/audio/mixer.ts";
import { newListenState } from "@/features/listen/listen-guide.ts";
import { techniques } from "@/features/library/score-view.ts";
import { loadLayout } from "@/features/rehearsal/tile-layout.ts";
import { sections } from "../gpc-editor.ts";
import { NORMAL_SPEED } from "../speed.ts";
import { ScrollMode } from "./alpha-tab.js";

/** The guides that were showing when the editor was opened from a song: back from it, they show again */
export const guidesBeforeEditing = new Map();

/** @param page The component, for its route */
export function pageState(page) {
    const route = page.$route;
    const setting = getSetting();
    const guides = route.name === "editor" ? null : guidesBeforeEditing.get(String(route.params.id));
    return {
        // --- The song ---
        tabID: route.params.id,
        /** Its record in the library: title, artist, practice, cues… */
        tab: {},
        /** An earlier state of its score, opened only to listen to it (R71): nothing is saved */
        readOnly: route.name === "tabState",
        /** The entry of the history that is open, when `readOnly` */
        stateEntry: null,
        isHistoryOpen: false,
        isUndoing: false,
        /** The state that the score had before it was just replaced, to undo it. It comes in the state of the address. */
        replacedState: typeof history.state?.replaced === "string" ? history.state.replaced : "",
        /** Where the page was opened from, and the songs on either side in that list */
        libraryPath: "/",
        neighbors: {},
        setting,
        /** The score is drawn and can be played */
        ready: false,
        /** { id, name, instrument, drums, program } of each track of the score */
        tracks: [],
        selectedTrack: 0,
        /** Index of the track that the song always opens on, null without one */
        defaultTrack: null,
        /** Tracks that are seen at once, null with a single one. The selected one goes first. */
        shownTracks: null,
        keySignature: "",
        /** The order of the bars when it is not the written one, as "1 → 2 → 1" */
        writtenRoute: "",
        /** The repeats are played out, so that a loop can count in between laps */
        linearMidi: false,
        barCount: 0,
        sections: [],
        drumHits: [],
        keyboardStaves: 0,
        hasStrings: false,
        scoreWarnings: [],
        techniques,

        // --- Playing ---
        playing: false,
        speed: NORMAL_SPEED,
        transpose: 0,
        isLooping: false,
        /** The loop as alphaTab has it, null without one */
        playbackRange: null,
        /** The loop that was saved with the song, set once the score is ready */
        pendingRange: null,
        /** The loop to put back after the source changed, while the new one gets ready */
        rangeToRestore: null,
        // Written tempo and meter at the cursor
        cursor: { bar: 0, bpm: 120, numerator: 4, denominator: 4 },
        // Where the cursor was the last time, until the musician moves it or plays
        openPlace: null,
        /** The page scrolls with the cursor; it stops when the musician scrolls away */
        isFollowing: true,
        scrollMode: ScrollMode.Continuous,
        countInSettings: { enabled: false, bars: 1, lapMode: "same" },
        isCountingIn: false,
        // What the counter shows: { bar, bars, beat, beatsPerBar, durationMs }
        countInProgress: null,
        countInNotice: "",
        enableMetronome: false,
        // A click on a beat, to tell it from a drag, and the last one, for a double click
        seekDownBeat: null,
        lastClick: null,
        /** alphaTab moves back to the last beat when the pause arrives: the cursor goes here instead */
        seekAfterPause: null,
        audioLatency: getAudioLatency(),

        // --- Sound ---
        mixer: new Mixer(),
        masterVolume: getMasterVolume(),
        isMasterMuted: false,
        lowerOthers: getLowerOthers(),
        // Tracks with a note where the music is
        sounding: [],
        enableBackingTrack: true,
        hybridAudio: localStorage.getItem("tabula:hybrid") === "1",
        engineRoutes: {},
        enginePrograms: {},
        guitarTones: {},
        guitarIRs: {},
        stringTracks: [],
        fontStatus: "Loading Sonivox…",
        presets: [],

        // --- Recording or video ---
        /** "synth", "none", "backingTrack", "youtube-<id>" or "audio-<file name>" */
        currentAudio: "synth",
        youtubeList: [],
        audioList: [],
        /** The video and the recording in use, with their marks */
        youtube: {},
        audio: {},
        /** The offset of a recording with a single mark, in seconds, as it is typed. -1 before it is known. */
        syncOffsetSeconds: -1,
        /** A recording is being put in place: its offset must not be written back meanwhile */
        isAttachingMedia: false,
        // The recording is not in place yet, so the count has not started
        isWaitingForMedia: false,
        // { text, isFatal } when the recording or video cannot play
        mediaProblem: null,
        // Why the metronome cannot follow this recording, empty when it can
        syncReason: "",
        // First bar that changed since the marks were confirmed, null if none did
        changedBar: null,
        clickNotice: "",
        isPreviewing: false,
        previewEndMs: null,
        /** Times of the recording for the score, null without confirmed marks */
        mediaMap: null,
        /** The video plays by parts to be listened to, and the score does not follow it */
        isListening: false,
        videoRate: 0.33,
        actualVideoRate: null,
        videoRates: [0.25, 0.33, 0.5, 0.75, 1, 1.25, 1.5, 2],
        videoJumps: [-3000, -1000, -500, 500, 1000, 3000],
        videoURL: "",

        // --- Guides ---
        isStrumVisible: !!guides?.strum,
        isPitchVisible: !!guides?.pitch,
        /** Beginner mode (R78): the neck instead of the tab. Kept with the practice of the song. */
        isBeginner: false,
        // The line of cues starts hidden: they are heard
        isGuideVisible: false,
        shownCues: [],
        /** What is heard of the musician, not of a recording */
        instrument: newListenState(),
        // Counts the voices that become ready
        voiceChanges: 0,
        /** The fingering of the strumming guide is open, in its own tile */
        isChordShown: false,
        /** Chord of the score whose fingering is open */
        chord: null,

        // --- Around the score ---
        /** The open panel of the bar, null without one */
        panel: null,
        isChoosingLists: false,
        isExporting: false,
        /** Sizes of the bar and of the corner, in pixels, to leave them room */
        barHeight: 84,
        dockHeight: 0,
        /** Where the tiles over the bar are, saved in this browser */
        tileLayout: loadLayout(setting.cornerSide ?? "right"),
        tileNames: { video: "the video", strum: "the strumming guide", chord: "the chord", pitch: "the pitch line" },
        /** Where notices and the count-in fit beside the tiles */
        tileRoom: { left: 16, bottom: 16, side: "left", center: 20 },
        compactHeader: false,
        compactSongHeader: false,
        songHeaderHeight: 0,
        /** Height of the compressed header, under which the writing bar sticks */
        compactSongHeaderHeight: 49,
        panelHeight: 48,

        // --- Editing ---
        editing: route.name === "editor",
        /** Writing the score file, over the rehearsal view */
        writing: route.name === "writer",
        editor: null,
        sectionsList: sections,
        section: "",
        saving: false,
        editorError: "",
        editorRevision: 0,
        editorBar: 0,
        selectedBars: [0],
        selectedPattern: "",
        selectedNote: null,
        selectedMark: 0,
        /** The selected mark was chosen on the score or in the list: its actions open on the score */
        pinned: false,
        /** The note shown in the Pitch section, and its recording */
        pitchFocus: null,
        pitchSource: "",
        /** The cue chosen on the score, for the Cues panel */
        cueFocus: null,
        selectedCue: "",
        /** While tapping, the metronome would lead the hand */
        isTapping: false,
        /** The note to tap, as a bar and a position in it */
        tapPlace: null,
    };
}
