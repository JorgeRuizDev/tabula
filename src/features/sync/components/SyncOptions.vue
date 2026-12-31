<script setup lang="ts">
import { computed } from "vue";
import { parseMarks } from "../sync-map.ts";

/** How a recording lines up with the score: one offset for the first bar, or marks bar by bar. */
const method = defineModel<"simple" | "advanced">("syncMethod", { default: "simple" });
const offsetMs = defineModel<number>("simpleSync", { default: 0 });
const marks = defineModel<string>("advancedSync", { default: "" });

const offsetSeconds = computed({
    get: () => offsetMs.value / 1000,
    set: (seconds: number) => (offsetMs.value = Math.round(seconds * 1000)),
});
const problems = computed(() => parseMarks(marks.value).problems);
const example = "Example:\n\\sync 0 0 36\n\\sync 16 0 35425";
</script>

<template>
    <div class="sync-options">
        <select class="form-select mb-3" v-model="method" aria-label="Sync method">
            <option value="simple">One offset</option>
            <option value="advanced">Marks, bar by bar</option>
        </select>

        <label v-if='method === "simple"' class="d-block mb-3">
            The first bar starts at {{ offsetSeconds }} s
            <span class="d-block my-2 hint">For recordings at a steady tempo, the one written in the score.</span>
            <input type="number" class="form-control" step="0.1" v-model.number="offsetSeconds">
        </label>

        <div v-else class="mb-3">
            <label for="sync-marks">Marks</label>
            <div class="my-2 hint">
                <p>One mark a line: <code>\sync bar pass ms position</code></p>
                <ul>
                    <li>bar: from 0, the first bar</li>
                    <li>pass: from 0, the first time the bar sounds</li>
                    <li>ms: time in the recording, in milliseconds</li>
                    <li>position: optional, how far into the bar, from 0 to 1</li>
                </ul>
            </div>
            <textarea id="sync-marks" class="form-control" rows="10" v-model="marks" :placeholder="example"></textarea>
            <div class="text-warning mt-2" role="status" v-for="problem in problems" :key="problem">{{ problem }}</div>
            <div class="hint mt-2">To use the metronome with this recording, confirm the marks in the player: Audio, Sync marks.</div>
        </div>
    </div>
</template>

<style scoped lang="scss">
.hint {
    color: var(--muted);
}
</style>
