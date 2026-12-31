// What is heard: the mix of the tracks, the engine of the synthesizer, the metronome and the volume.
// Methods of PlayerPage.vue: `this` is the page.
import { markRaw } from "vue";
import { notify } from "@kyvg/vue3-notification";
import { saveFile } from "@/shared/download.ts";
import { setCountInLevel, setGuideLevel } from "../count-in.ts";
import { exportMix, importMix, Mixer, setLowerOthers, setMasterVolume } from "@/audio/mixer.ts";
import { sendClicks, sendEngine, sendMix } from "@/audio/synth.ts";
import { metronomeClicks, readStyle } from "@/audio/metronome.ts";

export const soundMethods = {
    /** Changes what is heard, not the score. Drum keys are sounds, not pitches. */
    applyTranspose() {
        const tracks = this.api.score.tracks.filter((track) => !track.staves.some((staff) => staff.isPercussion));
        this.api.changeTrackTranspositionPitch(tracks, this.transpose);
        this.listener?.refresh();
    },

    configureEngine() {
        this.engineRoutes = {};
        this.enginePrograms = {};
        // One switch: Rust covers every modelled instrument, SoundFont takes over on its own when Rust cannot.
        sendEngine(this.api, this.hybridAudio, [], this.guitarTones, this.guitarIRs, this.hybridAudio, this.strumBook);
    },
    changeTone(track, tone, impulse) {
        if (tone?.cabinet === 4 && this.guitarTones[track]?.cabinet !== 4 && !impulse) impulse = this.guitarIRs[track];
        if (tone) this.guitarTones[track] = tone;
        else delete this.guitarTones[track];
        if (impulse) this.guitarIRs[track] = markRaw(impulse);
        // Local audio stays in memory. Restore Auto when the file is unavailable.
        const preferences = Object.fromEntries(
            Object.entries(this.guitarTones).map(([id, value]) => [
                id,
                { ...value, cabinet: value.cabinet === 4 ? 0 : value.cabinet, manual: true },
            ]),
        );
        this.savePracticeValue("guitarTones", preferences);
        this.api.player?.instance?.worker?.postMessage({ cmd: "tabula.tone", track, tone: tone && JSON.parse(JSON.stringify(tone)), impulse });
    },
    chooseEngine(enabled) {
        this.hybridAudio = enabled;
        localStorage.setItem("tabula:hybrid", enabled ? "1" : "0");
        this.configureEngine();
    },
    applyMix() {
        sendMix(this.api, this.mixer.output(this.leadTracks));
        this.sendMetronome();
        this.applyLevels();
    },

    /** The clicks of the synthesizer, again only when the bars, the style or the player change. */
    sendMetronome() {
        const bars = this.getBarMap();
        const worker = this.api?.player?.instance?.worker;
        const style = this.metronomeStyle;
        const key = `${style.subdivision}-${style.accent}`;
        if (!worker || !bars.bars.length || (this._sentClicks?.bars === bars && this._sentClicks.worker === worker && this._sentClicks.key === key)) {
            return;
        }
        this._sentClicks = { bars, worker, key };
        sendClicks(this.api, metronomeClicks(bars.bars, style));
    },

    setMetronomeStyle(style) {
        this.setting.metronome = readStyle(style);
        localStorage.setItem("userSetting", JSON.stringify(this.setting));
        this.sendMetronome();
        this.refreshSync();
    },

    /** Levels that do not belong to a track. A video keeps the volume of its own player. */
    applyLevels() {
        const master = this.isMasterMuted || this.currentAudio === "none" ? 0 : this.masterVolume / 100;
        const metronome = this.mixer.metronome / 100;
        this.api.masterVolume = master;
        this.api.metronomeVolume = this.enableMetronome ? metronome : 0;
        setCountInLevel(master * metronome);
        setGuideLevel(this.isTapping ? 0 : master * this.mixer.guideLevel);
        this.mediaClick?.setEnabled((this.enableMetronome && !this.isTapping) || this.isPreviewing);
        this.listener?.refresh();
    },

    changeMix() {
        this.applyMix();
        this.savePracticeValue("mix", this.mixer.save());
    },

    toggleLowerOthers() {
        this.lowerOthers = !this.lowerOthers;
        setLowerOthers(this.lowerOthers);
        this.applyMix();
    },

    exportMix() {
        saveFile(new Blob([exportMix(this.mixer.save())], { type: "application/json" }), `${this.tab.title}.mezcla.json`);
    },

    async importMix(input) {
        const file = input.files[0];
        input.value = "";
        if (!file) {
            return;
        }
        try {
            const mix = importMix(await file.text(), this.mixer.save());
            this.mixer = new Mixer(mix.tracks, mix);
            this.changeMix();
            notify({ type: "success", text: "Mix imported" });
        } catch (error) {
            notify({ type: "error", text: error.message });
        }
    },

    setMaster(value) {
        this.masterVolume = setMasterVolume(value);
        this.applyLevels();
    },

    toggleMasterMute() {
        this.isMasterMuted = !this.isMasterMuted;
        this.applyLevels();
    },

    /** Without any cue there is nothing to turn on, so it offers to write one. */
    toggleCues() {
        if (!this.tab.cues.length) {
            this.setPanel("cues");
            return;
        }
        this.mixer.toggleGuideMute();
        this.changeMix();
    },

    toggleTrackMix(command) {
        if (this.synthOnlyReason) {
            notify({ type: "warn", text: this.synthOnlyReason });
            return;
        }
        if (command === "solo") this.mixer.toggleSolo(this.selectedTrack);
        else this.mixer.toggleMute(this.selectedTrack);
        this.changeMix();
    },
};
