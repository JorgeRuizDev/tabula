<script setup lang="ts">
import { computed, ref } from "vue";
import type { LapSummary } from "../listen-summary.ts";

/** What came of each lap (R50). It goes away with the page. Each bar shows its own over the tab. */
const props = defineProps<{ laps: LapSummary[] }>();

/** Null follows the last one */
const chosen = ref<number | null>(null);
const lap = computed(() => props.laps.find((one) => one.lap === chosen.value) ?? props.laps.at(-1));
const signed = (value: number, unit: string, high: string, low: string) => {
    const size = Math.round(Math.abs(value));
    return size ? `${size} ${unit} ${value > 0 ? high : low}` : `0 ${unit}`;
};
const timing = (ms: number | null) => ms === null ? "–" : signed(ms, "ms", "late", "early");
const tuning = (cents: number | null) => cents === null ? "–" : signed(cents, "cents", "high", "low");
</script>

<template>
    <div v-if="lap" class="lap-summary" role="group" aria-label="Results">
        <div class="laps" role="group" aria-label="Lap" v-if="laps.length > 1">
            <button v-for="one in laps" :key="one.lap" type="button" :aria-pressed="one === lap"
                @click="chosen = one === laps.at(-1) ? null : one.lap">Lap {{ one.lap }} <small>{{ one.hits }}/{{ one.evaluated }}</small></button>
        </div>
        <dl>
            <div>
                <dt>In time</dt>
                <dd>{{ lap.hits }} of {{ lap.evaluated }}</dd>
            </div>
            <div>
                <dt>In tune</dt>
                <dd>{{ lap.pitched ? `${lap.tuned} of ${lap.pitched}` : "–" }}</dd>
            </div>
            <div v-if="lap.lengths">
                <dt>Lasted</dt>
                <dd>{{ lap.lengths - lap.short }} of {{ lap.lengths }}</dd>
            </div>
            <div v-if="lap.techniques">
                <dt>Bends and vibratos</dt>
                <dd>{{ lap.shaped }} of {{ lap.techniques }}</dd>
            </div>
            <div>
                <dt>Timing</dt>
                <dd>{{ timing(lap.medianMs) }}</dd>
            </div>
            <div>
                <dt>Pitch</dt>
                <dd>{{ tuning(lap.medianCents) }}</dd>
            </div>
            <div>
                <dt>Missed</dt>
                <dd>{{ lap.missed }}</dd>
            </div>
            <div>
                <dt>Extra</dt>
                <dd>{{ lap.extras }}</dd>
            </div>
        </dl>
        <p>Judged {{ lap.evaluated }} of {{ lap.targets }} notes{{ lap.excluded ? `, ${lap.excluded} left out` : "" }}.</p>
    </div>
</template>

<style scoped lang="scss">
.lap-summary {
    margin-top: 16px;
    padding-top: 14px;
    border-top: 1px solid var(--line);
}

.laps {
    display: flex;
    gap: 6px;
    margin-bottom: 10px;
    overflow-x: auto;

    button {
        flex: none;
        min-height: 36px;
        padding: 0 10px;
        border: 1px solid var(--edge);
        border-radius: 3px;
        background: none;
        color: var(--ink);

        &[aria-pressed="true"] {
            background: var(--accent);
            color: var(--on-accent);
        }
    }
}

dl {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 8px 16px;
    margin: 0;

    div {
        display: flex;
        justify-content: space-between;
        gap: 8px;
    }
    dt {
        color: var(--muted);
        font-weight: 400;
    }
    dd {
        margin: 0;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
    }
}

p {
    margin: 10px 0 0;
    color: var(--muted);
    font-size: .88rem;
}

button:focus-visible {
    outline: 3px solid #8cc9ff;
    outline-offset: 1px;
}
</style>
