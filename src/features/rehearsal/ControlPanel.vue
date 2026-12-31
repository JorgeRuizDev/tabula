<script setup lang="ts">
import { computed } from "vue";
import NumberField from "../../shared/components/NumberField.vue";
import { clampCountInBars, type CountInPlan, type CountInSettings, MAX_COUNT_IN_BARS } from "../player/count-in.ts";
import { fromShownVolume, FULL_VOLUME, type Mixer, shownVolume } from "../../audio/mixer.ts";
import { type MetronomeStyle, type Subdivision, SUBDIVISIONS } from "../../audio/metronome.ts";
import { formatNumber } from "../player/speed.ts";
import { MAX_TRANSPOSE, type Panel, panelNames } from "./controls.ts";

/** Settings of a control of the bar. Holds no state: the player owns it. */
const props = defineProps<{
    panel: Panel;
    speed: number;
    bpm: string;
    writtenBpm: string;
    countIn: CountInSettings;
    /** The count-in the next start would play, null when it is off */
    plan: CountInPlan | null;
    metronome: boolean;
    metronomeReason: string;
    metronomeStyle: MetronomeStyle;
    mixer: Mixer;
    master: number;
    masterMuted: boolean;
    hasGuide: boolean;
    transpose: number;
    /** Why the synthesizer-only controls are off, empty when they work */
    blocked: string;
}>();
const emit = defineEmits<{
    close: [];
    speed: [percent: number];
    stepBpm: [direction: number];
    "update:countIn": [settings: CountInSettings];
    "update:transpose": [semitones: number];
    toggleMetronome: [];
    "update:metronomeStyle": [style: MetronomeStyle];
    /** The mixer changed */
    mix: [];
    master: [level: string];
    toggleMasterMute: [];
}>();

const SUBDIVISION_NAMES: Record<Subdivision, string> = { 1: "Beats", 2: "Halves", 3: "Triplets", 4: "Quarters" };
const SUBDIVISION_HINTS: Record<Subdivision, string> = { 1: "One click per beat", 2: "Two clicks per beat", 3: "Three clicks per beat", 4: "Four clicks per beat" };
const updateStyle = (change: Partial<MetronomeStyle>) => emit("update:metronomeStyle", { ...props.metronomeStyle, ...change });

const SPEEDS = [50, 60, 70, 80, 90, 100];
/** Of the slider. What is typed on the bar can go further. */
const SLOWEST = 25;
const FASTEST = 150;
const valueOf = (event: Event) => (event.target as HTMLInputElement).value;

const preview = computed(() => {
    if (!props.plan) {
        return "Off. Playback starts right away, also between laps.";
    }
    const { bars, beats, durationMs } = props.plan;
    const accents = beats.flatMap((beat, i) => (beat.accent ? [i + 1] : []));
    return `${bars} ${bars === 1 ? "bar" : "bars"} · ${beats.length} clicks · ${formatNumber(durationMs / 1000)} s · accent on ${accents.join(", ")}`;
});
const updateCountIn = (change: Partial<CountInSettings>) => emit("update:countIn", { ...props.countIn, ...change });
/** Zero turns it off and keeps the last value for the button */
const setBars = (value: string) => updateCountIn(Number(value) <= 0 ? { enabled: false } : { enabled: true, bars: clampCountInBars(value) });

function mix(change: () => void) {
    change();
    emit("mix");
}
</script>

<template>
    <section class="control-panel">
        <header>
            <strong>{{ panelNames[panel] }}</strong>
            <button type="button" class="btn-close" aria-label="Close" @click="$emit('close')"></button>
        </header>

        <template v-if="panel === 'speed'">
            <div class="big">
                <button type="button" aria-label="Slower" @click="$emit('stepBpm', -1)">−</button>
                <p class="tempo-value"><strong>{{ bpm }} BPM</strong> <span>{{ formatNumber(speed) }}% of the written {{ writtenBpm }}</span></p>
                <button type="button" aria-label="Faster" @click="$emit('stepBpm', 1)">+</button>
            </div>
            <input class="speed-slider" type="range" :min="SLOWEST" :max="FASTEST" step="1" aria-label="Speed in percent, slider" :value="speed" @input="$emit('speed', Number(valueOf($event)))" />
            <div class="scale" aria-hidden="true"><span>{{ SLOWEST }}%</span><span>{{ FASTEST }}%</span></div>
            <div class="label">Jump to</div>
            <div class="choices" role="group" aria-label="Jump to">
                <button v-for="percent in SPEEDS" :key="percent" type="button" :aria-pressed="speed === percent" @click="$emit('speed', percent)">{{ percent }}%</button>
            </div>
            <button type="button" class="btn btn-secondary w-100" :disabled="speed === 100" @click="$emit('speed', 100)">Reset the tempo</button>
        </template>

        <template v-else-if="panel === 'countIn'">
            <button type="button" class="switch" :aria-pressed="countIn.enabled"
                @click="updateCountIn({ enabled: !countIn.enabled })">Count in <span>{{ countIn.enabled ? "On" : "Off" }}</span></button>
            <div class="field">
                <label for="countInBars">Bars before starting</label>
                <NumberField id="countInBars" class="form-control" min="0" :max="MAX_COUNT_IN_BARS" step="1" :value="countIn.enabled ? countIn.bars : 0" @commit="setBars" />
            </div>
            <div class="label" id="lapLabel">On every lap of the loop</div>
            <div class="choices" role="group" aria-labelledby="lapLabel">
                <button type="button" :disabled="!countIn.enabled" :aria-pressed="countIn.lapMode === 'none'" @click="updateCountIn({ lapMode: 'none' })">Don't count</button>
                <button type="button" :disabled="!countIn.enabled" :aria-pressed="countIn.lapMode === 'same'" @click="updateCountIn({ lapMode: 'same' })">Count again</button>
            </div>
            <p class="count-in-preview">{{ preview }}</p>
            <p>Sounds like the metronome, at its volume.</p>
        </template>

        <template v-else-if="panel === 'metronome'">
            <button type="button" class="switch" :aria-pressed="metronome" :disabled="!!metronomeReason"
                @click="$emit('toggleMetronome')">Metronome <span>{{ metronome ? "On" : "Off" }}</span></button>
            <p v-if="metronomeReason">{{ metronomeReason }}</p>
            <div class="label" id="subdivisionLabel">Beat division</div>
            <div class="choices" role="group" aria-labelledby="subdivisionLabel">
                <button v-for="value in SUBDIVISIONS" :key="value" type="button" :title="SUBDIVISION_HINTS[value]" :aria-pressed="metronomeStyle.subdivision === value"
                    @click="updateStyle({ subdivision: value })">{{ SUBDIVISION_NAMES[value] }}</button>
            </div>
            <button type="button" class="switch" :aria-pressed="metronomeStyle.accent"
                @click="updateStyle({ accent: !metronomeStyle.accent })">Accent each new bar <span>{{ metronomeStyle.accent ? "On" : "Off" }}</span></button>
            <p>The first beat of a bar sounds louder and higher; the clicks between beats, softer.</p>
            <label class="level" for="clickLevel">Metronome and lead-in <strong>{{ mixer.metronome }}%</strong></label>
            <input id="clickLevel" type="range" min="0" :max="FULL_VOLUME" :value="mixer.metronome" @input="mix(() => mixer.setMetronome(valueOf($event)))" />
        </template>

        <template v-else-if="panel === 'volume'">
            <label class="level" for="everything">Everything <strong>{{ master }}%</strong></label>
            <input id="everything" type="range" min="0" :max="FULL_VOLUME" :value="master" @input="$emit('master', valueOf($event))" />
            <label class="level" for="instruments">All instruments <strong>{{ shownVolume(mixer.instruments) }}%</strong></label>
            <input id="instruments" type="range" min="0" :max="FULL_VOLUME" :disabled="!!blocked" :value="shownVolume(mixer.instruments)"
                @input="mix(() => mixer.setInstruments(fromShownVolume(valueOf($event))))" />
            <label class="level" for="clickLevel">Metronome and lead-in <strong>{{ mixer.metronome }}%</strong></label>
            <input id="clickLevel" type="range" min="0" :max="FULL_VOLUME" :value="mixer.metronome" @input="mix(() => mixer.setMetronome(valueOf($event)))" />
            <template v-if="hasGuide">
                <label class="level" for="cueLevel">Cues <strong>{{ mixer.cues }}%</strong></label>
                <input id="cueLevel" type="range" min="0" :max="FULL_VOLUME" :value="mixer.cues" @input="mix(() => mixer.setCues(valueOf($event)))" />
            </template>
            <button type="button" class="switch" :aria-pressed="masterMuted" @click="$emit('toggleMasterMute')">Mute everything <span>{{ masterMuted ? "On" : "Off" }}</span></button>
            <p v-if="blocked">All instruments: {{ blocked }}</p>
            <p>YouTube videos use the volume of their own player.</p>
        </template>

        <template v-else>
            <div class="big">
                <button type="button" aria-label="Lower" :disabled="!!blocked || transpose <= -MAX_TRANSPOSE" @click="$emit('update:transpose', transpose - 1)">−</button>
                <p class="tempo-value"><strong class="transpose-value">{{ transpose > 0 ? "+" : "" }}{{ transpose }}</strong> <span>semitones</span></p>
                <button type="button" aria-label="Higher" :disabled="!!blocked || transpose >= MAX_TRANSPOSE" @click="$emit('update:transpose', transpose + 1)">+</button>
            </div>
            <button type="button" class="btn btn-secondary w-100" :disabled="transpose === 0" @click="$emit('update:transpose', 0)">Back to the written key</button>
            <p>{{ blocked || "Changes what you hear. The tab stays as written and drums do not change." }}</p>
        </template>
    </section>
</template>

<style scoped lang="scss">
@use "panel";

.big {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 14px;

    button {
        flex: none;
        width: 54px;
        height: 60px;
        border: 1px solid var(--edge);
        border-radius: 3px;
        background: none;
        color: var(--ink);
        font-size: 1.7rem;
        line-height: 1;

        &:hover:not(:disabled) {
            background: var(--raised);
        }
        &:disabled {
            opacity: .5;
        }
    }
}

.scale {
    display: flex;
    justify-content: space-between;
    margin: 2px 0 14px;
    color: var(--muted);
    font-size: .85rem;
}

.tempo-value {
    flex: 1;
    margin: 0;
    text-align: center;

    strong {
        display: block;
        color: var(--ink);
        font-size: 1.9rem;
        white-space: nowrap;
        font-stretch: 112%;
        line-height: 1.05;
    }
}
</style>
