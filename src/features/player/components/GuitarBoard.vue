<script setup lang="ts">
import { computed, ref } from "vue";
import { type Impulse, presetName, readTone, scoreTone, type Tone } from "../../../audio/hybrid.ts";
import { readImpulse } from "../../../audio/ir.js";

const props = defineProps<{ name: string; program: number; tone?: Tone; impulse?: Impulse }>();
const emit = defineEmits<{ change: [tone: Tone | undefined, impulse?: Impulse] }>();
const current = computed(() => props.tone ? readTone(props.tone) : scoreTone(props.program));
const presets = Array.from({ length: 14 }, (_, i) => {
    const program = i + 24;
    return { program, label: presetName(program), tone: scoreTone(program) };
});
const automatic = computed(() => `Auto · ${presetName(props.program)}`);
const selected = computed(() => {
    if (!props.tone) return "auto";
    const tone = current.value;
    const match = presets.find(({ tone: preset }) =>
        (Object.keys(preset) as (keyof Tone)[]).every((key) => key === "order" ? preset.order.every((id, i) => tone.order[i] === id) : tone[key] === preset[key])
    );
    return match?.program ?? "custom";
});
const label = computed(() => selected.value === "auto" ? automatic.value : selected.value === "custom" ? "Custom" : presetName(selected.value));
const pedals = ["Compressor", "Amplifier", "Tone", "Cabinet", "Chorus", "Delay", "Noise gate", "Overdrive", "Flanger", "Reverb"];
const knobs = [null, "drive", "tone", null, "chorus", "delay", "gate", "pedal", "flanger", "reverb"] as const;
const amps = ["From score", "Direct", "Clean", "Crunch", "High gain", "Bass", "Acoustic"];
const cabinets = ["Auto", "Parametric", "Celestion Vintage 30 · 4×12", "Celestion Greenback · 4×12"];
const error = ref("");
const loading = ref(false);
const dragging = ref<number>();

function beginDrag(index: number, event: DragEvent) {
    dragging.value = index;
    event.dataTransfer?.setData("text/plain", pedals[current.value.order[index]]);
}

function update(changes: Partial<Tone>) {
    emit("change", { ...current.value, ...changes });
}

function selectPreset(event: Event) {
    const id = (event.target as HTMLSelectElement).value;
    error.value = "";
    emit("change", id === "auto" ? undefined : scoreTone(Number(id)));
}

function move(from: number, to: number) {
    if (from === to || to < 0 || to >= pedals.length) return;
    const order = [...current.value.order];
    order.splice(to, 0, order.splice(from, 1)[0]);
    update({ order });
}

function drop(to: number) {
    if (dragging.value !== undefined) move(dragging.value, to);
    dragging.value = undefined;
}

function value(event: Event) {
    return Number((event.target as HTMLInputElement).value);
}

async function upload(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    input.value = "";
    error.value = "";
    loading.value = true;
    try {
        const impulse = await readImpulse(file);
        emit("change", { ...current.value, cabinet: 4, bypass: current.value.bypass & ~(1 << 3) }, impulse);
    } catch {
        error.value = "Choose a WAV with audible signal, up to 1 MB.";
    } finally {
        loading.value = false;
    }
}
</script>

<template>
    <details class="rig" @click.stop>
        <summary>Rust tone · {{ label }}</summary>
        <div class="presets">
            <select :aria-label="`Preset, ${name}`" :value="selected" :disabled="loading" @change="selectPreset">
                <option value="auto">{{ automatic }}</option>
                <option v-if="selected === 'custom'" value="custom" disabled>Custom</option>
                <option v-for="preset in presets" :key="preset.program" :value="preset.program">{{ preset.label }}</option>
            </select>
            <button type="button" :disabled="loading || !tone" @click="error = ''; emit('change', undefined)">Reset tone</button>
        </div>
        <label class="control select">Pickup
            <select :aria-label="`Pickup, ${name}`" :value="current.pickup" @change="update({ pickup: value($event) })">
                <option value="0">Auto</option>
                <option value="1">Single coil</option>
                <option value="2">Humbucker</option>
            </select>
        </label>
        <label class="control">Neck blend
            <input type="range" min="0" max="100" :aria-label="`Neck blend, ${name}`" :value="current.blend" @input="update({ blend: value($event) })">
            <output>{{ current.blend }}%</output>
        </label>
        <label class="control">Resonance
            <input type="range" min="0" max="100" :aria-label="`Resonance, ${name}`" :value="current.resonance" @input="update({ resonance: value($event) })">
            <output>{{ current.resonance }}%</output>
        </label>
        <ol aria-label="Signal chain">
            <li v-for="(id, index) in current.order" :key="id" :class="{ bypassed: current.bypass & (1 << id), dragging: dragging === index }"
                @dragover.prevent @drop.prevent="drop(index)">
                <div class="pedal">
                    <span class="handle" draggable="true" title="Drag to reorder" aria-hidden="true"
                        @dragstart="beginDrag(index, $event)" @dragend="dragging = undefined">⠿</span>
                    <strong>{{ pedals[id] }}</strong>
                    <button type="button" class="power" :aria-label="`Bypass ${pedals[id]}, ${name}`" :aria-pressed="!!(current.bypass & (1 << id))"
                        @click="update({ bypass: current.bypass ^ (1 << id) })">{{ current.bypass & (1 << id) ? "Bypassed" : "On" }}</button>
                    <button type="button" :aria-label="`Move ${pedals[id]} up, ${name}`" :disabled="index === 0" @click="move(index, index - 1)">↑</button>
                    <button type="button" :aria-label="`Move ${pedals[id]} down, ${name}`" :disabled="index === pedals.length - 1" @click="move(index, index + 1)">↓</button>
                </div>
                <select v-if="id === 1" :aria-label="`Amplifier, ${name}`" :value="current.amp" @change="update({ amp: value($event) })">
                    <option v-for="(label, i) in amps" :key="i" :value="i">{{ label }}</option>
                </select>
                <template v-if="id === 3">
                    <select :aria-label="`Cabinet, ${name}`" :value="current.cabinet" @change="update({ cabinet: value($event) })">
                        <option v-for="(label, i) in cabinets" :key="i" :value="i">{{ label }}</option>
                        <option v-if="impulse" value="4">{{ impulse.name }}</option>
                    </select>
                    <label class="upload">{{ loading ? "Loading…" : "Load IR (WAV)" }}
                        <input type="file" accept=".wav,audio/wav" :disabled="loading" :aria-label="`Load cabinet IR, ${name}`" @change="upload">
                    </label>
                    <small>Session only · 8192 samples from onset</small>
                    <p v-if="error" role="alert">{{ error }}</p>
                </template>
                <label v-if="knobs[id]" class="control">{{ knobs[id] }}
                    <input type="range" min="0" max="100" :aria-label="`${knobs[id]}, ${name}`" :value="current[knobs[id]!]" @input="update({ [knobs[id]!]: value($event) })">
                    <output>{{ current[knobs[id]!] }}%</output>
                </label>
                <template v-if="id === 2">
                    <label v-for="key in ['bass', 'mid', 'treble'] as const" :key="key" class="control">{{ key }}
                        <input type="range" min="0" max="100" :aria-label="`${key}, ${name}`" :value="current[key]" @input="update({ [key]: value($event) })">
                        <output>{{ current[key] }}%</output>
                    </label>
                </template>
            </li>
        </ol>
    </details>
</template>

<style scoped lang="scss">
.rig {
    padding: 6px 0;
    font-size: .85rem;
    cursor: default;
}
summary {
    cursor: pointer;
    color: var(--accent);
}
.presets {
    display: flex;
    gap: 6px;
    align-items: center;
    margin-top: 6px;
}
.presets select {
    margin: 0;
}
.presets button {
    white-space: nowrap;
}
ol {
    list-style: none;
    padding: 0;
    margin: 8px 0;
    display: grid;
    gap: 5px;
}
li {
    padding: 6px 8px;
    border: 1px solid var(--edge);
    background: var(--surface);
    border-radius: 6px;
}
.pedal {
    display: flex;
    gap: 4px;
    align-items: center;
    flex-wrap: wrap;
}
.handle {
    cursor: grab;
    font-size: 1.2rem;
    color: var(--muted);
}
.dragging {
    opacity: .6;
}
strong {
    flex: 1;
}
button,
select,
.upload {
    border: 1px solid var(--edge);
    color: inherit;
    background: var(--surface);
    border-radius: 4px;
    padding: 4px 8px;
    min-height: 32px;
    cursor: pointer;
}
button:disabled {
    cursor: default;
    opacity: .4;
}
.power {
    color: var(--on-accent);
    background: var(--accent);
}
.power[aria-pressed="true"] {
    background: var(--raised);
    color: var(--muted);
}
.control.select select {
    grid-column: 2 / -1;
    margin: 0;
}
.control {
    display: grid;
    grid-template-columns: 6em minmax(0, 1fr) 3em;
    align-items: center;
    gap: 6px;
    text-transform: capitalize;
    margin-top: 6px;
}
input[type="range"],
select {
    width: 100%;
    min-width: 0;
    accent-color: var(--accent);
}
select {
    margin-top: 6px;
}
output {
    text-align: right;
}
.upload {
    position: relative;
    display: inline-flex;
    align-items: center;
    margin: 6px 6px 0 0;
}
.upload input {
    position: absolute;
    inset: 0;
    width: 100%;
    cursor: pointer;
    opacity: 0;
}
.upload:focus-within,
button:focus-visible,
select:focus-visible {
    outline: 2px solid var(--focus, #8cc9ff);
}
small {
    color: var(--muted);
}
p {
    margin: 6px 0 0;
}
</style>
