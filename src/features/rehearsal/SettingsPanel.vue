<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useClickOutside } from "@/shared/composables/useClickOutside.ts";
import NumberField from "../../shared/components/NumberField.vue";
import { MAX_LATENCY_MS } from "../player/cursor-delay.ts";
import { SHORTCUT_HELP } from "../player/shortcuts.ts";
import type { Setting } from "../../app/settings.ts";

/** What is chosen once and is for every song. Holds no state: the page owns it. */
defineProps<{
    setting: Setting;
    /** The track has tablature to choose */
    hasStrings: boolean;
    /** Staves shown of a keyboard, 0 if it is not one */
    keyboardStaves: number;
    latency: number;
    hasCues: boolean;
    /** Track, instrument and sound */
    sound: string;
    drumHits: string[];
    writtenRoute: string;
    linear: boolean;
    warnings: string[];
    techniques: [string, string][];
}>();
const emit = defineEmits<{ change: [key: keyof Setting | "keyboardStaves", value: string | number | boolean]; latency: [ms: string]; close: [] }>();

const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const valueOf = (event: Event) => (event.target as HTMLSelectElement).value;

const panel = ref<HTMLElement>();
// The button that opened it closes it by itself
useClickOutside(panel, ".settings-button:not(.tuner-button), .toolbar", () => emit("close"));
onMounted(() => panel.value!.focus({ preventScroll: true }));
</script>

<template>
    <div ref="panel" class="settings rehearsal-dark" role="dialog" aria-label="Settings" tabindex="-1">
        <section>
            <header>
                <strong>Settings</strong>
                <button type="button" class="btn-close" aria-label="Close" @click="$emit('close')"></button>
            </header>
            <label v-if="hasStrings" class="field">Notation
                <select class="form-select" :value="setting.scoreStyle" @change="$emit('change', 'scoreStyle', valueOf($event))">
                    <option value="tab">Tablature</option>
                    <option value="score">Staff</option>
                    <option value="score-tab">Both</option>
                    <option value="auto">As written</option>
                    <option value="horizontal-tab">Horizontal tab</option>
                </select>
            </label>
            <label v-if="keyboardStaves" class="field">Keyboard staves
                <select class="form-select" :value="keyboardStaves" @change="$emit('change', 'keyboardStaves', Number(valueOf($event)))">
                    <option :value="1">One</option>
                    <option :value="2">Two</option>
                </select>
            </label>
            <label class="field">Bars per line
                <select class="form-select" :value="setting.barsPerRow" :disabled="setting.scoreStyle === 'horizontal-tab'" @change="$emit('change', 'barsPerRow', Number(valueOf($event)))">
                    <option :value="0">As many as fit</option>
                    <option v-for="n in 8" :key="n" :value="n">{{ n }}</option>
                </select>
            </label>
            <label class="field">Zoom
                <select class="form-select" :value="setting.scale" @change="$emit('change', 'scale', Number(valueOf($event)))">
                    <option v-if="!ZOOMS.includes(setting.scale)" :value="setting.scale">{{ Math.round(setting.scale * 100) }}%</option>
                    <option v-for="zoom in ZOOMS" :key="zoom" :value="zoom">{{ zoom * 100 }}%</option>
                </select>
            </label>
            <label class="field">String colors
                <select class="form-select" :value="setting.noteColor" @change="$emit('change', 'noteColor', valueOf($event))">
                    <option value="none">None</option>
                    <option value="rocksmith">Rocksmith</option>
                    <option value="five-string">5-string bass</option>
                </select>
            </label>

            <button type="button" class="switch" :aria-pressed="setting.showLyrics"
                @click="$emit('change', 'showLyrics', !setting.showLyrics)">Lyrics <span>{{ setting.showLyrics ? "On" : "Off" }}</span></button>
            <button v-if="hasCues" type="button" class="switch" :aria-pressed="setting.showCueMarks" @click="$emit('change', 'showCueMarks', !setting.showCueMarks)">Cue marks on the tab
                <span>{{ setting.showCueMarks ? "On" : "Off" }}</span></button>
            <button type="button" class="switch" :aria-pressed="setting.scoreColor === 'dark'" @click="$emit('change', 'scoreColor', setting.scoreColor === 'dark' ? 'light' : 'dark')">Dark paper
                <span>{{ setting.scoreColor === "dark" ? "On" : "Off" }}</span></button>
            <button type="button" class="switch" :aria-pressed="setting.toolbarAutoHide" @click="$emit('change', 'toolbarAutoHide', !setting.toolbarAutoHide)">Small bar
                <span>{{ setting.toolbarAutoHide ? "On" : "Off" }}</span></button>

            <div class="field">
                <label for="audioLatency">Audio delay (ms)</label>
                <NumberField id="audioLatency" class="form-control" min="0" :max="MAX_LATENCY_MS" step="5" :value="latency" @commit="$emit('latency', $event)" />
            </div>
            <p class="hint">Raise it if the cursor runs ahead of the sound, as with wireless headphones. Only for this device.</p>

            <details v-if="drumHits.length">
                <summary>Drum legend</summary>
                <div v-for="hit in drumHits" :key="hit">{{ hit }}</div>
            </details>
            <details v-if="writtenRoute">
                <summary>Written playback order</summary>
                {{ writtenRoute }}
                <p v-if="linear">The loop goes straight through the selection.</p>
            </details>
            <details v-if="warnings.length">
                <summary>Score warnings</summary>
                <p v-for="warning in warnings" :key="warning">{{ warning }}</p>
            </details>
            <details>
                <summary>Technique playback</summary>
                <p>{{ sound }}</p>
                <table>
                    <tbody>
                        <tr v-for="[name, how] in techniques" :key="name">
                            <th scope="row">{{ name }}</th>
                            <td>{{ how }}</td>
                        </tr>
                    </tbody>
                </table>
            </details>
            <details>
                <summary>Keyboard shortcuts</summary>
                <dl>
                    <template v-for="item in SHORTCUT_HELP" :key="item.keys">
                        <dt>{{ item.keys }}</dt>
                        <dd>{{ item.label }}</dd>
                    </template>
                </dl>
            </details>
            <p>
                <router-link to="/settings">More settings</router-link>
            </p>
        </section>
    </div>
</template>

<style scoped lang="scss">
@use "panel";

.settings {
    position: absolute;
    top: 58px;
    right: 8px;
    z-index: 1004;
    width: min(380px, calc(100vw - 16px));
    // Nothing goes over the video, which may be right under it (N13)
    max-height: calc(100dvh - var(--bar-height) - var(--dock-height, 0px) - 66px);
    overflow: auto;
    overscroll-behavior: contain;
    border: 1px solid var(--edge);
    border-radius: 3px;
    background: var(--surface);
    color: var(--ink);
    outline: none;
}

.hint {
    margin: 0 0 12px;
}

details {
    padding: 10px 0;
    border-top: 1px solid var(--line);
}

dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 4px 14px;
    margin: 10px 0 0;
}

dt {
    white-space: nowrap;
}

dd {
    margin: 0;
}

th {
    padding-right: 12px;
    font-weight: 600;
    vertical-align: top;
}
</style>
