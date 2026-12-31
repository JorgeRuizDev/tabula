<script setup lang="ts">
/**
 * A small fretboard: a chord shape (one fret per string, × for a string not played) or the
 * dots of a scale. Strings go from the lowest on the left, as on a chord chart.
 */
import { computed } from "vue";

const props = defineProps<{
    strings: number;
    /** Chord: frets from the lowest string, -1 not played. */
    frets?: number[];
    /** Scale: dots by string from the lowest */
    dots?: { string: number; fret: number; root: boolean }[];
    /** First fret shown; a chord in open position starts at the nut */
    from?: number;
    label?: string;
}>();

const ROWS = 5;
const GAP = 11;
const TOP = 16;
const LEFT = 14;

const first = computed(() => {
    if (props.from !== undefined) return Math.max(props.from, 1);
    const fretted = (props.frets ?? []).filter((fret) => fret > 0);
    const low = fretted.length ? Math.min(...fretted) : 1;
    const high = fretted.length ? Math.max(...fretted) : 1;
    return high <= ROWS - 1 ? 1 : low;
});
const width = computed(() => LEFT * 2 + GAP * (props.strings - 1));
const height = TOP + GAP * ROWS + 8;
const x = (string: number) => LEFT + string * GAP;
const y = (fret: number) => TOP + (fret - first.value + 0.5) * GAP;
const marks = computed(() => {
    if (props.dots) return props.dots.filter((dot) => dot.fret >= first.value && dot.fret < first.value + ROWS || dot.fret === 0);
    return (props.frets ?? []).map((fret, string) => ({ string, fret, root: false }));
});
</script>

<template>
    <svg class="fret-diagram" :width="width" :height="height" :viewBox="`0 0 ${width} ${height}`" role="img" :aria-label="label">
        <title v-if="label">{{ label }}</title>
        <line v-for="s in strings" :key="`s${s}`" :x1="x(s - 1)" :x2="x(s - 1)" :y1="TOP" :y2="TOP + GAP * ROWS" class="line" />
        <line v-for="r in ROWS + 1" :key="`f${r}`" :x1="x(0)" :x2="x(strings - 1)" :y1="TOP + (r - 1) * GAP" :y2="TOP + (r - 1) * GAP" :class="r === 1 && first === 1 ? 'nut' : 'line'" />
        <text v-if="first > 1" :x="2" :y="TOP + GAP * 0.8" class="first">{{ first }}</text>
        <template v-for="(mark, i) in marks" :key="i">
            <text v-if="mark.fret < 0" :x="x(mark.string)" :y="TOP - 4" class="muted">×</text>
            <circle v-else-if="mark.fret === 0" :cx="x(mark.string)" :cy="TOP - 7" r="3" class="open" />
            <circle v-else :cx="x(mark.string)" :cy="y(mark.fret)" r="4" :class="mark.root ? 'root' : 'dot'" />
        </template>
    </svg>
</template>

<style scoped lang="scss">
.fret-diagram {
    display: block;
    color: var(--ink, #141414);
    .line {
        stroke: currentColor;
        stroke-width: 1;
        opacity: 0.6;
    }
    .nut {
        stroke: currentColor;
        stroke-width: 3;
    }
    .dot {
        fill: currentColor;
    }
    .root {
        fill: #d9534f;
    }
    .open {
        fill: none;
        stroke: currentColor;
    }
    .muted,
    .first {
        fill: currentColor;
        font-size: 9px;
        text-anchor: middle;
    }
    .first {
        text-anchor: start;
    }
}
</style>
