// The page around the score: the header, the panels, the tiles, the chord popover and the keys.
// Methods of PlayerPage.vue: `this` is the page.
import { markRaw } from "vue";
import { clampVolume } from "@/audio/mixer.ts";
import { isTextField, resolveShortcut } from "../shortcuts.ts";
import { saveLayout } from "@/features/rehearsal/tile-layout.ts";

/** Steps of the volume on the bar */
const VOLUME_STEP = 5;

export const layoutMethods = {
    /** The keys of the page. Listening to the video, nothing may move it. */
    onKey(e) {
        if (this.isListening) {
            if (e.key === "Escape") this.$refs.listenPanel?.stop();
            else if (!isTextField(e.target) && resolveShortcut(e)) e.preventDefault();
            return;
        }
        if (this.editing) return this.editorKeys(e);
        if (this.writing && !this.panel && this.$refs.writer?.handleKey(e)) return;
        if (e.key === "Escape" && this.panel) {
            e.preventDefault();
            if (this.panel === "settings") {
                this.closeAllList();
                document.querySelector(".settings-button:not(.tuner-button)")?.focus({ preventScroll: true });
            } else {
                this.$refs.bar.closeWithFocus();
            }
            return;
        }
        // E goes to writing the score, as it comes back from it (02 bis)
        if (!this.writing && e.code === "KeyE" && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey && !isTextField(e.target) && !e.repeat) {
            e.preventDefault();
            this.$router.push(`/tab/${this.tabID}/write`);
            return;
        }
        const action = resolveShortcut(e);
        if (!action) return;
        e.preventDefault();
        if (action === "leaveField") e.target.blur();
        else this.runShortcut(action);
    },

    /** The space under the header follows its whole size, which it has when it is not compressed. */
    observeSongHeader() {
        this._songHeaderObserver?.disconnect();
        const header = this.$refs.songHeader;
        if (!header) return;
        this._songHeaderObserver = new ResizeObserver(() => {
            if (!this.compactSongHeader) this.songHeaderHeight = header.offsetHeight;
            else this.compactSongHeaderHeight = header.offsetHeight;
        });
        this._songHeaderObserver.observe(header);
    },

    /** Going down compresses the header to what is used while playing; going back up brings all of it. */
    songScroll() {
        // Beginner mode keeps the header small: the neck needs the height
        if (this.editing || this.isBeginner) return;
        const top = Math.max(0, window.scrollY);
        const previous = this._songScrollTop ?? 0;
        if (Math.abs(top - previous) <= 3 && top > 0) return;
        this._songScrollTop = top;
        // Writing, the bar goes under the header as soon as the page moves: the header is
        // compressed at once and stays so, and the bar sticks under it without moving
        if (this.writing) {
            this.compactSongHeader = top > 0;
            return;
        }
        if (top < this.songHeaderHeight) {
            this.compactSongHeader = false;
        } else if (top > previous) {
            this.compactSongHeader = true;
        } else if (!(this.playing && this.isFollowing)) {
            // The score following the cursor back up is not them asking for the header
            this.compactSongHeader = false;
        }
    },

    runShortcut(action) {
        const actions = {
            configureSpeed: () => this.setPanel("speed"),
            configureCountIn: () => this.setPanel("countIn"),
            configureMetronome: () => this.setPanel("metronome"),
            playPause: () => this.playPause(),
            returnToStart: () => this.returnToStart(),
            previousBar: () => this.stepBar(-1),
            nextBar: () => this.stepBar(1),
            // Without a loop, as the key S
            playSelection: () => this.playLoop() || this.playFirstNotes(-2),
            playFirstNotes: () => this.playFirstNotes(-2),
            toggleLoop: () => this.toggleLoop(),
            nextLoopNote: () => this.stepLoopNote("to", 1),
            previousLoopNote: () => this.stepLoopNote("to", -1),
            nextLoopStartNote: () => this.stepLoopNote("from", 1),
            previousLoopStartNote: () => this.stepLoopNote("from", -1),
            toggleCountIn: () => this.toggleCountIn(),
            toggleMetronome: () => this.toggleMetronome(),
            faster: () => this.stepTempo(1),
            slower: () => this.stepTempo(-1),
            follow: () => this.resumeFollow(),
            beginner: () => this.isBeginner = !this.isBeginner,
            escape: () => {
                if (this.chord) {
                    this.closeChord();
                    return;
                }
                if (this.$refs.strumGuide?.closeFingering()) {
                    return;
                }
                if (this.isCountingIn) {
                    this.pause();
                } else {
                    this.closeAllList();
                }
            },
        };
        actions[action]?.();
    },

    saveTileLayout(layout) {
        this.tileLayout = layout;
        saveLayout(layout);
    },

    /** What the tiles take, so that the score and the notices stay out of them */
    placeTiles({ corners, notices, center }) {
        this.dockHeight = Math.max(corners.left.height, corners.right.height);
        this.tileRoom = { ...notices, center };
    },

    /** A click must not take the focus: the next Space would press the button again. */
    keepFocus(e) {
        if (e.target.closest("button")) {
            e.preventDefault();
            if (isTextField(document.activeElement) || document.activeElement.matches(".toolbar button")) {
                document.activeElement.blur();
            }
        }
    },

    // --- Chords of the score ---

    isOpenChord(chord) {
        return this.chord?.track === chord.track && this.chord.bar === chord.bar && this.chord.tick === chord.tick;
    },

    /** While the pointer is over its name. One that was pressed stays until another is looked up. */
    showChord(chord, isPinned = false) {
        this.chord = { ...chord, isPinned, button: markRaw(chord.button), fingering: this.fingeringAt(chord.track, chord.bar, chord.tick) };
    },

    leaveChord(chord) {
        if (this.isOpenChord(chord) && !this.chord.isPinned) this.chord = null;
    },

    /** Pressing keeps it open, and pressing again closes it. */
    toggleChord(chord) {
        if (this.isOpenChord(chord) && this.chord.isPinned) this.chord = null;
        else this.showChord(chord, true);
    },

    closeChord() {
        this.chord = null;
    },

    /** @param value Of the controls with a number: what was typed, or the direction of the step */
    toolbarCommand(command, value) {
        const commands = {
            start: this.returnToStart,
            play: this.playPause,
            loop: this.toggleLoop,
            countIn: this.toggleCountIn,
            metronome: this.toggleMetronome,
            stepBpm: () => this.stepTempo(value),
            bpm: () => this.setSpeed((value / this.cursor.bpm) * 100),
            speed: () => this.setSpeed(value),
            stepVolume: () => this.setMaster(clampVolume(this.masterVolume + value * VOLUME_STEP)),
            volume: () => this.setMaster(value),
            stepTranspose: () => this.setTranspose(this.transpose + value),
            transpose: () => this.setTranspose(value),
            cues: this.toggleCues,
            resize: () => this.updateView("toolbarAutoHide", !this.setting.toolbarAutoHide),
            solo: () => this.toggleTrackMix("solo"),
            mute: () => this.toggleTrackMix("mute"),
            strumming: () => this.isStrumVisible = !this.isStrumVisible,
            listen: this.toggleListen,
            pitch: () => this.isPitchVisible = !this.isPitchVisible,
        };
        commands[command]();
    },

    setPanel(panel) {
        if (["cues", "strum", "sync"].includes(panel) && (panel !== "sync" || this.isVideo)) {
            return this.edit({ cues: "cues", strum: "strumming", sync: "youtube" }[panel]);
        }
        if (this.panel === "sync" && panel !== "sync") this.stopPreview();
        this.panel = panel;
    },

    closeAllList() {
        this.setPanel(null);
    },
};
