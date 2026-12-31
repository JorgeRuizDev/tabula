<script setup lang="ts">
import { clamp } from "@/shared/math.ts";
import { computed, onBeforeUnmount, onMounted, ref } from "vue";

/**
 * The score above and the video below, with a line from each mark's place in the score to its time in the
 * video. A slanted line is a tempo change or a mark pressed late or early; the amber ones are far from the
 * others. Click the video to go there.
 */
const props = defineProps<{
    pins: { bar: number; pass: number; ms: number; tick: number | null; drift: number | null }[];
    /** Played bars, in order */
    bars: { index: number; start: number; end: number }[];
    durationMs: number;
    selected: number;
    now: () => number;
}>();
const emit = defineEmits<{ pin: [index: number]; seek: [ms: number] }>();

const totalTicks = computed(() => props.bars.at(-1)?.end || 1);
const totalMs = computed(() => Math.max(props.durationMs, ...props.pins.map(({ ms }) => ms + 1000), 1000));
const percent = (part: number, whole: number) => `${clamp((part / whole) * 100, 0, 100)}%`;

const barLabels = computed(() => {
    const step = Math.max(1, Math.ceil(props.bars.length / 14));
    return props.bars.filter((_, i) => i % step === 0).map((bar, i) => ({ key: i, left: percent(bar.start, totalTicks.value), text: String(bar.index + 1) }));
});
const timeLabels = computed(() => {
    const step = [5000, 10000, 15000, 30000, 60000].find((ms) => totalMs.value / ms <= 10) ?? 120000;
    const labels = [];
    for (let ms = 0; ms < totalMs.value; ms += step) {
        labels.push({ ms, left: percent(ms, totalMs.value), text: `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}` });
    }
    return labels;
});
const marks = computed(() =>
    props.pins.flatMap((pin, index) =>
        pin.tick === null ? [] : [{
            index,
            top: percent(pin.tick, totalTicks.value),
            bottom: percent(pin.ms, totalMs.value),
            x1: (pin.tick / totalTicks.value) * 1000,
            x2: (pin.ms / totalMs.value) * 1000,
            isOff: pin.drift !== null && Math.abs(pin.drift) > 40,
            label: `Mark ${index + 1}, bar ${pin.bar + 1}${pin.pass ? ` pass ${pin.pass + 1}` : ""}`,
        }]
    )
);
const path = (off: boolean) => marks.value.filter(({ isOff }) => isOff === off).map(({ x1, x2 }) => `M${x1.toFixed(1)} 0 L${x2.toFixed(1)} 40`).join(" ");

const nowMs = ref(0);
let frame = 0;
const follow = () => {
    nowMs.value = props.now();
    frame = requestAnimationFrame(follow);
};
onMounted(follow);
onBeforeUnmount(() => cancelAnimationFrame(frame));

function seek(event: MouseEvent) {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    emit("seek", ((event.clientX - rect.left) / rect.width) * totalMs.value);
}
</script>

<template>
    <div class="sync-timeline">
        <div class="names" aria-hidden="true"><span>Score</span><span>Video</span></div>
        <div class="tracks">
            <div class="score">
                <span v-for="label in barLabels" :key="label.key" class="tick" :style="{ left: label.left }">{{ label.text }}</span>
            </div>
            <svg viewBox="0 0 1000 40" preserveAspectRatio="none" aria-hidden="true">
                <path class="link" :d="path(false)" />
                <path class="link off" :d="path(true)" />
            </svg>
            <div class="video" role="button" tabindex="-1" aria-label="Video timeline: click to go there" @click="seek">
                <span v-for="label in timeLabels" :key="label.ms" class="tick" :style="{ left: label.left }">{{ label.text }}</span>
            </div>
            <template v-for="mark in marks" :key="mark.index">
                <button type="button" class="diamond" :class="{ off: mark.isOff, selected: mark.index === selected }" :style="{ left: mark.top }" :aria-label="mark.label"
                    @click='emit("pin", mark.index)'></button>
                <i class="diamond low" :class="{ off: mark.isOff }" :style="{ left: mark.bottom }"></i>
            </template>
            <b class="now" :style="{ left: percent(nowMs, totalMs) }"></b>
        </div>
    </div>
</template>

<style scoped lang="scss">
.sync-timeline {
    display: flex;
    gap: 8px;
    padding: 8px 12px 10px;
    border-bottom: 1px solid var(--line);
    font-size: .7rem;
    color: var(--muted);
}
.names {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 2px 0;
}
.tracks {
    position: relative;
    flex: 1;
    min-width: 0;
    height: 86px;
}
.score,
.video {
    position: absolute;
    left: 0;
    right: 0;
    height: 22px;
}
.score {
    top: 0;
    border-bottom: 1px solid var(--line);
}
.video {
    bottom: 0;
    border-top: 1px solid var(--line);
    background: var(--raised);
    border-radius: 0 0 4px 4px;
    cursor: pointer;
}
.tick {
    position: absolute;
    top: 4px;
    padding-left: 3px;
    border-left: 1px solid var(--edge);
    line-height: 14px;
    white-space: nowrap;
    pointer-events: none;
}
svg {
    position: absolute;
    top: 22px;
    left: 0;
    width: 100%;
    height: 42px;
}
.link {
    fill: none;
    stroke: var(--accent);
    stroke-width: 1.5;
    vector-effect: non-scaling-stroke;
    opacity: .75;
}
.link.off {
    stroke: #f0c674;
    stroke-width: 2;
    opacity: 1;
}
.diamond {
    position: absolute;
    top: 15px;
    width: 13px;
    height: 13px;
    margin-left: -6.5px;
    padding: 0;
    border: 0;
    transform: rotate(45deg);
    background: var(--accent);
    cursor: pointer;
    &.low {
        top: auto;
        bottom: 16px;
        width: 9px;
        height: 9px;
        margin-left: -4.5px;
        pointer-events: none;
    }
    &.off {
        background: #f0c674;
    }
    &.selected {
        box-shadow: 0 0 0 2px var(--surface), 0 0 0 4px var(--ink);
    }
    &:focus-visible {
        outline: 2px solid #3697eb;
        outline-offset: 2px;
    }
    // A finger needs more room
    &:not(.low)::after {
        content: "";
        position: absolute;
        inset: -10px;
    }
}
.now {
    position: absolute;
    bottom: 0;
    height: 26px;
    width: 2px;
    margin-left: -1px;
    background: #d6336c;
    pointer-events: none;
}
</style>
