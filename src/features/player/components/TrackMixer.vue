<script lang="ts">
import { defineComponent, type PropType } from "vue";
import { FontAwesomeIcon } from "../../../app/icon.ts";
import { fromShownVolume, FULL_VOLUME, MAX_PAN, type Mixer, panLabel, shownVolume } from "../../../audio/mixer.ts";
import type { Impulse, Tone } from "../../../audio/hybrid.ts";
import GuitarBoard from "./GuitarBoard.vue";
import NumberField from "../../../shared/components/NumberField.vue";

/** Which sliders the tracks show, on this device. A hidden one keeps its value. */
const SHOWN_KEY = "mixer:sliders";
function readShown(): { volume: boolean; pan: boolean } {
    try {
        return { volume: true, pan: false, ...JSON.parse(localStorage.getItem(SHOWN_KEY) ?? "{}") };
    } catch {
        return { volume: true, pan: false };
    }
}

/** Track list and mixer. Changes the mixer it is given and says so: the player applies and saves it. */
export default defineComponent({
    components: { FontAwesomeIcon, GuitarBoard, NumberField },
    props: {
        tracks: { type: Array as PropType<{ id: number; name: string; instrument?: string; program: number }[]>, required: true },
        selected: { type: Number, required: true },
        /** Those of the tab when it has several, null when it has one */
        shownTracks: { type: Array as PropType<number[] | null>, default: null },
        /** Those that stand out while the others are lowered, null when all sound alike */
        leadTracks: { type: Array as PropType<number[] | null>, default: null },
        /** Those with a note right now */
        sounding: { type: Array as PropType<number[]>, default: () => [] },
        /** The one that the song always opens on */
        defaultTrack: { type: Number as PropType<number | null>, default: null },
        hybrid: Boolean,
        tones: { type: Object as PropType<Record<number, Tone>>, default: () => ({}) },
        impulses: { type: Object as PropType<Record<number, Impulse>>, default: () => ({}) },
        stringTracks: { type: Array as PropType<number[]>, default: () => [] },
        routes: { type: Object as PropType<Record<number, string>>, default: () => ({}) },
        programs: { type: Object as PropType<Record<number, number>>, default: () => ({}) },
        mixer: { type: Object as PropType<Mixer>, required: true },
        /** Why the tracks cannot be mixed with this source, empty when they can */
        blocked: { type: String, default: "" },
        master: { type: Number, required: true },
        masterMuted: { type: Boolean, required: true },
        /** Shows the row of the guide of cues */
        hasGuide: { type: Boolean, default: false },
        guideVisible: { type: Boolean, default: false },
    },
    emits: [
        "tone",
        "select",
        "toggleMultitrack",
        "toggleLowerOthers",
        "toggleDefault",
        "change",
        "update:guideVisible",
        "editCues",
        "exportMix",
        "importMix",
        "update:master",
        "toggleMasterMute",
        "close",
    ],
    data() {
        return { FULL_VOLUME, MAX_PAN, shown: readShown() };
    },
    methods: {
        panLabel,
        shownVolume,
        isShown(track: number): boolean {
            return this.shownTracks ? this.shownTracks.includes(track) : this.selected === track;
        },
        /** A recording has every track in it, whatever the mixer says */
        isSounding(track: number): boolean {
            return this.sounding.includes(track) && !this.masterMuted && (!!this.blocked || !this.mixer.silentReason(track));
        },
        /** The whole row, except its other buttons and its sliders */
        selectRow(track: number, event: MouseEvent) {
            if (!(event.target as Element).closest(".slider, button:not(.name)")) {
                this.$emit("select", track);
            }
        },
        toggleSliders(name: "volume" | "pan") {
            this.shown[name] = !this.shown[name];
            localStorage.setItem(SHOWN_KEY, JSON.stringify(this.shown));
        },
        /** The instrument, and what a hidden slider is doing to it */
        describe({ id, instrument }: { id: number; instrument?: string }): string {
            const volume = this.mixer.volumeOf(id);
            const pan = this.mixer.panOf(id);
            return [
                instrument,
                this.hybrid && !this.blocked && this.routes[id],
                !this.blocked && this.mixer.isLowered(id, this.leadTracks) && "Lowered",
                !this.shown.volume && volume !== FULL_VOLUME && `${shownVolume(volume)} %`,
                !this.shown.pan && pan !== 0 && panLabel(pan),
            ].filter(Boolean).join(" · ");
        },
        setVolume(track: number, value: string | number) {
            this.mixer.setVolume(track, fromShownVolume(value));
            this.$emit("change");
        },
        setPan(track: number, value: string | number) {
            this.mixer.setPan(track, value);
            this.$emit("change");
        },
        setMetronome(value: string | number) {
            this.mixer.setMetronome(value);
            this.$emit("change");
        },
        setCues(value: string | number) {
            this.mixer.setCues(value);
            this.$emit("change");
        },
        setInstruments(value: string | number) {
            this.mixer.setInstruments(fromShownVolume(value));
            this.$emit("change");
        },
        toggleInstrumentsMute() {
            this.mixer.toggleInstrumentsMute();
            this.$emit("change");
        },
        toggleGuideMute() {
            this.mixer.toggleGuideMute();
            this.$emit("change");
        },
        toggleSolo(track: number) {
            this.mixer.toggleSolo(track);
            this.$emit("change");
        },
        toggleMute(track: number) {
            this.mixer.toggleMute(track);
            this.$emit("change");
        },
        reset() {
            this.mixer.reset();
            this.$emit("change");
        },
        valueOf(e: Event): string {
            return (e.target as HTMLInputElement).value;
        },
    },
});
</script>

<template>
    <div class="track-list" role="group" aria-label="Tracks and mix">
        <header>
            <strong>Tracks and mix</strong>
            <button type="button" class="reset-mix" aria-label="Reset mix" title="Reset mix" @click="reset()"><font-awesome-icon :icon='["fas", "rotate-left"]' /></button>
            <button type="button" class="btn-close close" aria-label="Close" @click='$emit("close")'></button>
        </header>
        <p class="hint blocked" v-if="blocked">Track levels: {{ blocked }}</p>
        <p class="hint" role="status" v-else-if="hybrid">{{ routes[-1] || "Preparing" }}</p>

        <div class="sliders" role="group" aria-label="Sliders of the tracks">
            <button v-if="tracks.length > 1" type="button" role="switch" class="switch" :aria-checked="!!shownTracks" title="Press the tracks to add them to the tab or take them away"
                @click='$emit("toggleMultitrack")'><i aria-hidden="true"></i>Multitrack</button>
            <button v-if="tracks.length > 1" type="button" role="switch" class="switch" :aria-checked="!!leadTracks" :disabled="!!blocked"
                title="The selected track stands out. The volumes stay as they are." @click='$emit("toggleLowerOthers")'><i aria-hidden="true"></i>Lower the others</button>
            <button v-for="(label, name) in { volume: 'Track volumes', pan: 'Track pan' }" :key="name" type="button" role="switch" class="switch" :aria-checked="shown[name]"
                @click="toggleSliders(name)"><i aria-hidden="true"></i>{{ label }}</button>
        </div>

        <div class="track all" role="group" aria-label="All instruments">
            <div class="line">
                <div class="who"><strong class="name">All instruments</strong><small>{{ tracks.length }} {{ tracks.length === 1 ? "track" : "tracks" }}</small></div>
                <button type="button" class="toggle mute" :disabled="!!blocked" aria-label="Mute" title="Mute" :aria-pressed="mixer.areInstrumentsMuted" :class="{ active: mixer.areInstrumentsMuted }"
                    @click="toggleInstrumentsMute()"><font-awesome-icon icon="volume-xmark" /></button>
            </div>
            <label class="slider">
                <span aria-hidden="true">Vol</span>
                <input type="range" min="0" :max="FULL_VOLUME" step="1" aria-label="Volume of all instruments" :disabled="!!blocked" :value="shownVolume(mixer.instruments)"
                    @input="setInstruments(valueOf($event))" />
                <span class="value">{{ shownVolume(mixer.instruments) }}</span>
                <span class="reset"></span>
            </label>
        </div>

        <div class="track" v-for="track in tracks" :key="track.id" :class="{ active: isShown(track.id) }" role="group" :aria-label="track.name" @click="selectRow(track.id, $event)">
            <div class="line">
                <span class="sounding" :class="{ on: isSounding(track.id) }" :title='isSounding(track.id) ? "Sounding now" : undefined' aria-hidden="true"><i></i><i></i><i></i></span>
                <div class="who" :title='shownTracks ? "Add to the tab or take away" : "Show this track"'>
                    <button type="button" class="name" :aria-pressed="isShown(track.id)">{{ track.name }}</button>
                    <small class="silent" v-if="!blocked && mixer.silentReason(track.id)">{{ mixer.silentReason(track.id) }}</small>
                    <small v-else>{{ describe(track) }}</small>
                </div>
                <button
                    v-if="tracks.length > 1"
                    type="button"
                    class="default"
                    :title='defaultTrack === track.id ? "The song always opens on this track" : "Always open the song on this track"'
                    :aria-label="`Open the song on ${track.name}`"
                    :aria-pressed="defaultTrack === track.id"
                    @click='$emit("toggleDefault", track.id)'
                ><font-awesome-icon :icon='defaultTrack === track.id ? "star" : ["far", "star"]' /></button>
                <div class="pair">
                    <button type="button" class="toggle solo" :disabled="!!blocked" aria-label="Solo" title="Solo" :aria-pressed="mixer.isSolo(track.id)" :class="{ active: mixer.isSolo(track.id) }"
                        @click="toggleSolo(track.id)"><font-awesome-icon icon="headphones" /></button>
                    <button type="button" class="toggle mute" :disabled="!!blocked" aria-label="Mute" title="Mute" :aria-pressed="mixer.isMuted(track.id)" :class="{ active: mixer.isMuted(track.id) }"
                        @click="toggleMute(track.id)"><font-awesome-icon icon="volume-xmark" /></button>
                </div>
            </div>
            <GuitarBoard v-if="hybrid && !blocked && (stringTracks.includes(track.id) || routes[track.id] === 'Rust')"
                :name="track.name" :program="programs[track.id] ?? track.program" :tone="tones[track.id]" :impulse="impulses[track.id]"
                @change="(tone, impulse) => $emit('tone', track.id, tone, impulse)" />
            <div v-if="shown.volume" class="slider">
                <span aria-hidden="true">Vol</span>
                <input type="range" min="0" :max="FULL_VOLUME" step="1" :aria-label="`Volume slider, ${track.name}`" :disabled="!!blocked" :value="shownVolume(mixer.volumeOf(track.id))"
                    @input="setVolume(track.id, valueOf($event))" />
                <NumberField
                    class="value"
                    min="0"
                    :max="FULL_VOLUME"
                    step="1"
                    :aria-label="`Volume of ${track.name}`"
                    :disabled="!!blocked"
                    :value="shownVolume(mixer.volumeOf(track.id))"
                    @commit="setVolume(track.id, $event)"
                />
                <button type="button" class="reset" title="Back to 50 %, as in the score" :aria-label="`Back to 50 %, ${track.name}`" :disabled="!!blocked || mixer.volumeOf(track.id) === FULL_VOLUME"
                    @click="setVolume(track.id, shownVolume(FULL_VOLUME))"><font-awesome-icon :icon='["fas", "rotate-left"]' /></button>
            </div>
            <div v-if="shown.pan" class="slider">
                <span aria-hidden="true">Pan</span>
                <input
                    type="range"
                    :min="-MAX_PAN"
                    :max="MAX_PAN"
                    step="1"
                    :aria-label="`Pan of ${track.name}`"
                    :aria-valuetext="panLabel(mixer.panOf(track.id))"
                    :disabled="!!blocked"
                    :value="mixer.panOf(track.id)"
                    @input="setPan(track.id, valueOf($event))"
                />
                <span class="value">{{ panLabel(mixer.panOf(track.id)) }}</span>
                <button type="button" class="reset" title="Back to the center" :aria-label="`Back to the center, ${track.name}`" :disabled="!!blocked || mixer.panOf(track.id) === 0"
                    @click="setPan(track.id, 0)"><font-awesome-icon :icon='["fas", "rotate-left"]' /></button>
            </div>
        </div>

        <div class="track guide" v-if="hasGuide" role="group" aria-label="Guide">
            <div class="line">
                <div class="who link" title="Edit the cues" @click='$emit("editCues")'>
                    <button type="button" class="name">Guide of cues</button>
                    <small>Voice and clicks</small>
                </div>
                <div class="pair">
                    <button type="button" class="toggle show" :aria-pressed="guideVisible" :class="{ active: guideVisible }" @click='$emit("update:guideVisible", !guideVisible)'>Show</button>
                    <button type="button" class="toggle mute" aria-label="Mute" title="Mute" :aria-pressed="mixer.isGuideMuted" :class="{ active: mixer.isGuideMuted }"
                        @click="toggleGuideMute()"><font-awesome-icon icon="volume-xmark" /></button>
                </div>
            </div>
            <label class="slider">
                <span aria-hidden="true">Vol</span>
                <input type="range" min="0" :max="FULL_VOLUME" step="1" aria-label="Volume of the cues" :value="mixer.cues" @input="setCues(valueOf($event))" />
                <span class="value">{{ mixer.cues }}</span>
                <span class="reset"></span>
            </label>
        </div>

        <div class="levels">
            <label for="metronomeLevel">Metronome and lead-in</label>
            <div class="slider">
                <span aria-hidden="true">Vol</span>
                <input id="metronomeLevel" type="range" min="0" :max="FULL_VOLUME" step="1" :value="mixer.metronome" @input="setMetronome(valueOf($event))" />
                <span class="value">{{ mixer.metronome }}</span>
                <span class="reset"></span>
            </div>
        </div>
        <div class="levels">
            <div class="line">
                <label class="who" for="masterLevel">Master volume</label>
                <button type="button" class="toggle mute-all" aria-label="Mute all" title="Mute all" :aria-pressed="masterMuted" :class="{ active: masterMuted }"
                    @click='$emit("toggleMasterMute")'><font-awesome-icon icon="volume-xmark" /></button>
            </div>
            <div class="slider">
                <span aria-hidden="true">Vol</span>
                <input id="masterLevel" type="range" min="0" :max="FULL_VOLUME" step="1" :value="master" @input='$emit("update:master", valueOf($event))' />
                <span class="value">{{ master }}</span>
                <span class="reset"></span>
            </div>
            <p class="hint">The master volume is for this device. YouTube videos use the volume of their own player.</p>
        </div>

        <footer v-if="hasGuide">
            <button type="button" @click='$emit("exportMix")'>Export mix</button>
            <button type="button" @click='$emit("importMix")'>Import mix…</button>
        </footer>
    </div>
</template>

<style scoped lang="scss">
.track-list {
    padding-bottom: 8px;
}

header {
    position: sticky;
    top: 0;
    z-index: 1;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 14px 16px 10px;
    background: var(--surface);
    font-size: 1.1rem;
}

.sliders {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 18px;
    padding: 0 16px 8px;
}

.switch {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--ink);

    &:disabled {
        opacity: .5;
    }
    i {
        width: 40px;
        height: 22px;
        padding: 2px;
        border: 1px solid var(--edge);
        border-radius: 3px;
        background: var(--raised);

        &::before {
            content: "";
            display: block;
            width: 16px;
            height: 16px;
            border-radius: 2px;
            background: var(--muted);
            transition: translate .12s;
        }
    }
    &[aria-checked="true"] i {
        border-color: var(--accent);
        background: var(--accent);

        &::before {
            translate: 18px;
            background: var(--on-accent);
        }
    }
}

// Its place is always kept, so that the names do not move
.sounding {
    display: flex;
    flex: none;
    align-items: flex-end;
    gap: 2px;
    width: 16px;
    height: 16px;

    i {
        flex: 1;
        height: 100%;
        background: var(--accent);
        transform: scaleY(.15);
        transform-origin: bottom;
        opacity: .35;
        transition: transform .15s, opacity .15s;
    }
    &.on i {
        transform: scaleY(.6);
        opacity: 1;
        animation: sounding .7s ease-in-out infinite alternate;

        &:nth-child(2) {
            animation-delay: -.45s;
        }
        &:nth-child(3) {
            animation-delay: -.9s;
        }
    }
}

@keyframes sounding {
    from {
        transform: scaleY(.3);
    }
    to {
        transform: scaleY(1);
    }
}

@media (prefers-reduced-motion: reduce) {
    .sounding.on i {
        animation: none;
    }
}

.reset-mix {
    margin-right: 14px;
    margin-left: auto;
}

.track,
.levels {
    padding: 8px 16px 4px;
    border-top: 1px solid var(--line);
}

.track:not(.all, .guide) {
    cursor: pointer;

    &:not(.active):hover {
        background: var(--raised);
    }
}

.track.active {
    background: color-mix(in srgb, var(--accent) 22%, var(--surface));
    box-shadow: inset 4px 0 var(--accent);
}

.line {
    display: flex;
    align-items: center;
    gap: 8px;
}

.who {
    flex: 1;
    min-width: 0;

    small {
        display: block;
        color: var(--muted);
        font-size: .85rem;
        overflow-wrap: anywhere;
    }
    &.link {
        cursor: pointer;
    }
}

.track.active small {
    color: var(--ink);
}

// Whole, in as many lines as it takes: there is no pointer on a phone to read the rest
.name {
    display: block;
    max-width: 100%;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font-weight: 700;
    line-height: 1.25;
    overflow-wrap: anywhere;
    text-align: left;
}

.pair {
    display: flex;
    flex: none;

    > * + * {
        margin-left: -1px;
    }
}

.toggle,
.reset-mix,
footer button {
    min-width: 44px;
    min-height: 40px;
    border: 1px solid var(--edge);
    border-radius: 3px;
    background: none;
    color: inherit;

    &:hover:not(:disabled) {
        background: var(--raised);
    }
    &:disabled {
        opacity: .5;
    }
}

.toggle.active,
.toggle.active:hover:not(:disabled) {
    border-color: var(--accent);
    background: var(--accent);
    color: var(--on-accent);
}

.toggle.mute.active,
.toggle.mute-all.active,
.toggle:is(.mute, .mute-all).active:hover:not(:disabled) {
    border-color: var(--ink);
    background: var(--ink);
    color: var(--surface);
}

.default {
    flex: none;
    width: 36px;
    height: 40px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--muted);

    &:hover,
    &[aria-pressed="true"] {
        color: var(--ink);
    }
}

.slider {
    display: flex;
    align-items: center;
    gap: 10px;
    color: var(--muted);
    font-size: .87rem;

    > :first-child {
        flex: none;
        width: 26px;
    }
    input[type="range"] {
        flex: 1;
        min-width: 40px;
        height: 34px;
    }
}

.value {
    flex: none;
    width: 58px;
    padding: 0;
    border: 0;
    border-radius: 0;
    background: none;
    color: var(--ink);
    font-weight: 600;
    text-align: right;
    white-space: nowrap;
}
input.value {
    appearance: textfield;
    width: 34px;
    margin-left: 24px;
    border-bottom: 1px solid var(--edge);

    &::-webkit-inner-spin-button {
        display: none;
    }
}

.reset {
    flex: none;
    width: 24px;
    height: 34px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--muted);

    &:disabled {
        visibility: hidden;
    }
    &:hover {
        color: var(--ink);
    }
}

.hint {
    margin: 4px 0;
    color: var(--muted);
    font-size: .85rem;
}
.hint.blocked {
    padding: 0 16px 8px;
}

footer {
    display: flex;
    gap: 6px;
    padding: 8px 16px;
    border-top: 1px solid var(--line);

    button {
        flex: 1;
    }
}

button:focus-visible,
input:focus-visible {
    outline: 3px solid var(--focus, #8cc9ff);
    outline-offset: -2px;
}
</style>
