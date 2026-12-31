<script lang="ts">
import { defineComponent, type PropType } from "vue";
import type { Fingering } from "../../strum/strum-score.ts";

const GAP = 22;
const TOP = 34;
const LEFT = 30;

/** Strings, frets and, when they are written, fingers of a chord. */
export default defineComponent({
    props: {
        fingering: { type: Object as PropType<Fingering>, required: true },
    },
    computed: {
        /** From the lowest string, as the neck is drawn */
        strings(): { fret: number | null; finger: number | null; x: number }[] {
            const { frets, fingers } = this.fingering;
            return frets.map((fret, i) => ({ fret, finger: fingers[i] })).reverse().map((string, i) => ({ ...string, x: LEFT + i * GAP }));
        },
        pressed(): number[] {
            return this.strings.flatMap(({ fret }) => fret ? [fret] : []);
        },
        firstFret(): number {
            return Math.max(0, ...this.pressed) <= 4 ? 1 : Math.min(...this.pressed);
        },
        rows(): number {
            return Math.max(4, Math.max(0, ...this.pressed) - this.firstFret + 1);
        },
        width(): number {
            return LEFT * 2 + (this.strings.length - 1) * GAP;
        },
        bottom(): number {
            return TOP + this.rows * GAP;
        },
        text(): string {
            return `Frets from the lowest string: ${this.strings.map(({ fret }) => fret ?? "muted").join(", ")}`;
        },
    },
    data() {
        return { top: TOP };
    },
    methods: {
        line(row: number): number {
            return TOP + (row - 1) * GAP;
        },
        y(fret: number): number {
            return TOP + (fret - this.firstFret + 0.5) * GAP;
        },
        fingerName(finger: number | null): string {
            return finger === null ? "" : finger === 0 ? "T" : String(finger);
        },
    },
});
</script>

<template>
    <svg class="chord-diagram" role="img" :aria-label="text" :viewBox="`0 0 ${width} ${bottom + 8}`" :width="width" :height="bottom + 8">
        <line v-for="row in rows + 1" :key="row" :x1="strings[0].x" :x2="strings.at(-1)!.x" :y1="line(row)" :y2="line(row)" />
        <line v-if="firstFret === 1" class="nut" :x1="strings[0].x" :x2="strings.at(-1)!.x" :y1="top" :y2="top" />
        <text v-else x="10" :y="y(firstFret) + 4">{{ firstFret }}</text>
        <g v-for="(string, i) in strings" :key="i">
            <line :x1="string.x" :x2="string.x" :y1="top" :y2="bottom" />
            <template v-if="string.fret">
                <circle :cx="string.x" :cy="y(string.fret)" r="9" />
                <text class="finger" :x="string.x" :y="y(string.fret) + 4">{{ fingerName(string.finger) }}</text>
            </template>
            <text v-else :x="string.x" :y="top - 10">{{ string.fret === 0 ? "○" : "×" }}</text>
        </g>
    </svg>
</template>

<style scoped lang="scss">
line {
    stroke: #8492a8;
}

.nut {
    stroke: white;
    stroke-width: 4;
}

circle {
    fill: var(--accent, #a9d6c3);
}

text {
    fill: white;
    font-size: 13px;
    text-anchor: middle;
}

.finger {
    fill: #1a1a1a;
    font-weight: bold;
}
</style>
