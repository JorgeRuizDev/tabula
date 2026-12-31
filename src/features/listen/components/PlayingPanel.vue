<script setup lang="ts">
import { clamp } from "@/shared/math.ts";
import { computed } from "vue";
import { marginFor } from "../listen-match.ts";
import { MAX_DELAY_MS } from "../listen-delay.ts";
import type { ListenState, Measure } from "../listen-guide.ts";
import DelayLane from "./DelayLane.vue";
import HelpDialog from "../../../shared/components/HelpDialog.vue";
import LapSummary from "./LapSummary.vue";
import NumberField from "../../../shared/components/NumberField.vue";

/** Input, delay, margins and results of the listening (F20, F22). Holds no state: the listener owns it. */
const props = defineProps<{
    state: ListenState;
    track: string;
    /** The app plays the same track: it cannot be told from the musician without headphones */
    canMute: boolean;
}>();
defineEmits<{
    close: [];
    toggle: [];
    input: [id: string];
    channel: [channel: number];
    measure: [what: Measure];
    cancel: [];
    delay: [ms: number];
    leaks: [leaks: boolean];
    margin: [margins: { ms?: number; cents?: number; share?: number }];
    mute: [];
}>();

const isOn = computed(() => props.state.status === "on");
/** What the share means, with two tempos */
const marginExample = computed(() => {
    const { ms, share } = props.state.margins;
    const from = Math.round(ms * 100 / share);
    const sixteenths = (bpm: number) => Math.round(marginFor(props.state.margins, 15000 / bpm));
    return `Notes under ${from} ms apart get less: sixteenths at 120 BPM ±${sixteenths(120)} ms, at 180 BPM ±${sixteenths(180)} ms.`;
});
const valueOf = (event: Event) => (event.target as HTMLSelectElement).value;
/** From -60 dB to full scale */
const shown = computed(() => clamp(100 + (100 / 60) * 20 * Math.log10(Math.max(props.state.level, 1e-6)), 0, 100));
const signal = computed(() => ({
    silent: "No signal. Play a note, and check the input and its cable.",
    good: "The signal is good.",
    clipping: "Too loud: turn the input down, or notes will be read wrong.",
}[props.state.signal]));
</script>

<template>
    <section class="listen-panel">
        <header>
            <strong>Listen</strong>
            <button type="button" class="btn-close" aria-label="Close" @click="$emit('close')"></button>
        </header>

        <button type="button" class="switch" :aria-pressed="state.status !== 'off'"
            @click="$emit('toggle')">Listen to my instrument <span>{{ state.status === "opening" ? "Opening…" : isOn ? "On" : "Off" }}</span></button>
        <p class="problem" role="alert" v-if="state.problem">{{ state.problem }}</p>
        <p v-if="state.status === 'off'">It compares what you play on “{{ track }}” with the score. The sound stays in this browser: it is not recorded or sent.</p>

        <div class="field" v-if="state.inputs.length">
            <label for="listenInput">Input</label>
            <select id="listenInput" class="form-select" :value="state.inputId" @change="$emit('input', valueOf($event))">
                <option value="">Usual one of the browser</option>
                <option v-for="input in state.inputs" :key="input.id" :value="input.id">{{ input.name }}</option>
            </select>
        </div>

        <template v-if="isOn">
            <div class="field" v-if="state.channels > 1">
                <label for="listenChannel">Channel</label>
                <select id="listenChannel" class="form-select" :value="state.channel" @change="$emit('channel', Number(valueOf($event)))">
                    <option :value="0">1 · left</option>
                    <option :value="1">2 · right</option>
                </select>
            </div>
            <div class="meter" :class="state.signal" role="meter" aria-label="Level of the input" aria-valuemin="0" aria-valuemax="100"
                :aria-valuenow="Math.round(shown)"><i :style="{ width: shown + '%' }"></i></div>
            <p class="signal" role="status">{{ signal }}</p>

            <div class="delay" role="group" aria-label="Delay of the equipment">
                <div class="title">
                    <strong>Delay of the equipment</strong>
                    <HelpDialog title="Delay of the equipment">
                        <p>The sound takes some time from the app to your ears, and from your instrument back to the app. Without knowing it, every note would look late. Each input and output has its own.</p>
                        <p><strong>Measure it playing.</strong> The bars come towards the line, and each one clicks as it reaches it. Listen to the first 4, then play one open string as each of the next 12 arrives. It works with a guitar on a cable, and it includes your habit of playing a bit early or late. It is the reliable one.</p>
                        <p><strong>From the clicks.</strong> Without playing: the app clicks 8 times and listens to them coming back. Only for a microphone that hears the app, with the volume up or the headphones on it. It is less reliable.</p>
                        <p><strong>The input hears the app.</strong> With speakers, a note is only judged when the app is not playing the same one. Headphones let everything be judged. Check with headphones on tells it for you.</p>
                        <p><strong>Delay (ms).</strong> If you always look early or late, correct it by hand.</p>
                    </HelpDialog>
                </div>
                <p class="needed" v-if="!state.equipment">Before judging, the delay of this input and output has to be known.</p>
                <button type="button" class="btn w-100" :class="state.equipment ? 'btn-secondary' : 'btn-primary'" :disabled="!!state.measuring && state.measuring !== 'play'"
                    @click="state.measuring === 'play' ? $emit('cancel') : $emit('measure', 'play')">
                    {{ state.measuring === "play" ? "Stop" : "Measure it playing" }}
                </button>
                <p v-if="state.measuring === 'play'" class="prompt" role="status">{{ state.prompt }}</p>
                <p v-else-if="state.measuring === 'delay'" class="prompt" role="status">Listen: don't play</p>
                <DelayLane v-if="state.trace && state.trace.what !== 'leak'" :trace="state.trace" />
                <div class="by-clicks">
                    <button type="button" class="btn btn-sm btn-link" :disabled="!!state.measuring" @click="$emit('measure', 'delay')">
                        {{ state.measuring === "delay" ? "Listening to the clicks…" : state.equipment ? "Measure the delay again from the clicks" : "Measure the delay from the clicks" }}
                    </button>
                </div>
                <div class="field">
                    <label for="listenDelay">Delay (ms)</label>
                    <NumberField id="listenDelay" class="form-control" min="0" :max="MAX_DELAY_MS" step="1" :value="state.equipment?.delayMs ?? 0" @commit="$emit('delay', Number($event))" />
                </div>
            </div>
            <template v-if="state.equipment">
                <button type="button" class="switch" :aria-pressed="state.equipment.leaks"
                    @click="$emit('leaks', !state.equipment.leaks)">The input hears the app <span>{{ state.equipment.leaks ? "Yes" : "No" }}</span></button>
                <div class="actions">
                    <button type="button" class="btn btn-sm btn-secondary" :disabled="!!state.measuring"
                        @click="$emit('measure', 'leak')">{{ state.measuring === "leak" ? "Checking…" : "Check with headphones on" }}</button>
                    <button type="button" class="btn btn-sm btn-secondary" v-if="canMute" @click="$emit('mute')">Mute “{{ track }}”</button>
                </div>
            </template>
            <p role="status" v-if="state.notice">{{ state.notice }}</p>
        </template>

        <details>
            <summary>Margins</summary>
            <div class="field">
                <label for="listenMs">In time up to (± ms)</label>
                <NumberField id="listenMs" class="form-control" min="10" max="120" step="5" :value="state.margins.ms" @commit="$emit('margin', { ms: Number($event) })" />
            </div>
            <div class="field">
                <label for="listenShare">In fast notes, at most (% of the gap)</label>
                <NumberField id="listenShare" class="form-control" min="10" max="50" step="5" :value="state.margins.share" @commit="$emit('margin', { share: Number($event) })" />
            </div>
            <p class="margin-example">{{ marginExample }}</p>
            <div class="field">
                <label for="listenCents">In tune up to (± cents)</label>
                <NumberField id="listenCents" class="form-control" min="5" max="50" step="5" :value="state.margins.cents" @commit="$emit('margin', { cents: Number($event) })" />
            </div>
        </details>

        <LapSummary :laps="state.laps" />
    </section>
</template>

<style scoped lang="scss">
@use "../../rehearsal/panel";

.problem,
.needed {
    color: #f0c36d;
}

.field {
    margin-top: 12px;
}

.meter {
    height: 12px;
    border-radius: 2px;
    background: var(--raised);
    overflow: hidden;

    i {
        display: block;
        height: 100%;
        background: var(--accent);
    }
    &.clipping i {
        background: #e4432f;
    }
}

.signal {
    margin: 6px 0 12px;
}

.needed {
    margin: 0 0 10px;
}

.title {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 6px;
}

.by-clicks {
    margin-top: 8px;

    .btn-link {
        padding: 0;
        color: var(--ink);
        font-size: .85rem;
        text-underline-offset: 3px;
    }
}

.prompt {
    color: var(--ink);
    font-size: 1.15rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
}

.actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 10px;
}

details {
    margin-top: 14px;

    summary {
        min-height: 32px;
    }
}

.margin-example {
    margin: -4px 0 8px;
    font-size: .8rem;
    color: var(--muted);
}
</style>
