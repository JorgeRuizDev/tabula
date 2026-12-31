<script setup lang="ts">
import { clamp } from "@/shared/math.ts";
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { clickClock } from "../../player/count-in.ts";
import { MAX_DELAY_MS } from "../listen-delay.ts";
import type { MeasureTrace } from "../listen-guide.ts";

/**
 * The clicks of a measure of the delay come as bars towards a line, and each one sounds as it reaches it. What the
 * input hears is marked where it was heard, so the gap between a bar and its note is the delay. Once it is over,
 * the notes are laid on one scale with the delay that was found.
 */
const props = defineProps<{ trace: MeasureTrace }>();

/** Seen ahead of the line, and behind it */
const AHEAD_MS = 2400;
const BEHIND_MS = 1000;
/** Of the width */
const LINE_AT = 0.3;
/** A note this far from a click is not its own */
const EARLY_MS = 150;

const canvas = ref<HTMLCanvasElement | null>(null);
const size = ref({ width: 0, height: 0 });
const isOver = computed(() => props.trace.result !== undefined);
const isPlay = computed(() => props.trace.what === "play");

/** Each click with the note that belongs to it, as offsets in ms */
const offsets = computed(() => {
    const { clicks, attacks, count } = props.trace;
    return clicks.slice(count).map((click) => {
        const own = attacks.map((attack) => attack - click).filter((offset) => offset >= -EARLY_MS && offset <= MAX_DELAY_MS);
        const result = props.trace.result;
        return own.length ? own.reduce((a, b) => Math.abs(a - (result ?? a)) <= Math.abs(b - (result ?? b)) ? a : b) : null;
    });
});
const heard = computed(() => offsets.value.filter((offset) => offset !== null).length);
const summary = computed(() => {
    const result = props.trace.result;
    if (result === undefined) return "";
    return result === null ? "No delay was found" : `Delay ${Math.round(result)} ms`;
});

function colors(element: HTMLElement) {
    const style = getComputedStyle(element);
    const read = (name: string, usual: string) => style.getPropertyValue(name).trim() || usual;
    return { ink: read("--ink", "#f2f2f0"), muted: read("--muted", "#a5a5a0"), line: read("--line", "#3c3c3a"), accent: read("--accent", "#a9d6c3"), mark: read("--mark", "#f0563f") };
}

function roundRect(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
    context.beginPath();
    context.roundRect(x, y, width, height, radius);
}

let frame = 0;

function draw(): void {
    const element = canvas.value;
    const context = element?.getContext("2d");
    if (!element || !context || !size.value.width) return;
    const { width, height } = size.value;
    const ratio = devicePixelRatio || 1;
    if (element.width !== Math.round(width * ratio)) {
        element.width = Math.round(width * ratio);
        element.height = Math.round(height * ratio);
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    const color = colors(element);
    if (isOver.value) {
        drawSummary(context, width, height, color);
    } else {
        drawLane(context, width, height, color);
    }
}

/** The bars as they come */
function drawLane(context: CanvasRenderingContext2D, width: number, height: number, color: ReturnType<typeof colors>): void {
    const { clicks, attacks, count, latency } = props.trace;
    // The bar reaches the line when its click comes out of the speakers
    const now = clickClock.now() - latency;
    const line = width * LINE_AT;
    const ahead = width - line;
    const xOf = (at: number) => at >= now ? line + ((at - now) / AHEAD_MS) * ahead : line - ((now - at) / BEHIND_MS) * line;
    const top = 14;
    const bottom = height - 22;
    const middle = (top + bottom) / 2;

    // The lane
    context.fillStyle = color.line;
    context.globalAlpha = 0.35;
    roundRect(context, 0, top, width, bottom - top, 6);
    context.fill();
    context.globalAlpha = 1;

    // The line glows as a bar reaches it
    const nearest = Math.min(...clicks.map((click) => Math.abs(click - now)));
    const glow = Math.max(0, 1 - nearest / 120);
    const nextIsPlayed = clicks.findIndex((click) => click > now - 120) >= count;
    const hitColor = isPlay.value && nextIsPlayed ? color.accent : color.ink;
    context.fillStyle = hitColor;
    context.globalAlpha = 0.5 + glow * 0.5;
    context.fillRect(line - 1.5, top - 6, 3, bottom - top + 12);
    if (glow > 0) {
        context.globalAlpha = glow * 0.35;
        context.beginPath();
        context.arc(line, middle, 10 + glow * 18, 0, Math.PI * 2);
        context.fill();
    }
    context.globalAlpha = 1;

    // The bars: the first ones are only heard
    clicks.forEach((click, i) => {
        const x = xOf(click);
        if (x < -20 || x > width + 20) return;
        const isCount = i < count;
        const coming = clamp((click - now) / AHEAD_MS, 0, 1);
        const isPast = click < now;
        // It grows as it comes near, and goes away after the line
        const grow = isPast ? 1 : 0.7 + 0.3 * (1 - coming);
        const barHeight = (bottom - top - 10) * grow;
        const barWidth = isCount ? 6 : 9;
        context.globalAlpha = isPast ? Math.max(0, 1 - (now - click) / BEHIND_MS) * 0.6 : 0.45 + 0.55 * (1 - coming);
        context.fillStyle = isCount || !isPlay.value ? color.muted : color.accent;
        roundRect(context, x - barWidth / 2, middle - barHeight / 2, barWidth, barHeight, 3);
        if (isCount) {
            context.strokeStyle = color.muted;
            context.lineWidth = 1.5;
            context.stroke();
        } else {
            context.fill();
        }
        context.globalAlpha = 1;
    });

    // What was heard, joined to its click
    const played = clicks.slice(count);
    for (const attack of attacks) {
        const x = xOf(attack);
        if (x < -10) continue;
        const own = played.filter((click) => attack - click >= -EARLY_MS && attack - click <= MAX_DELAY_MS).sort((a, b) => Math.abs(attack - a) - Math.abs(attack - b))[0];
        context.globalAlpha = 0.9;
        if (own !== undefined) {
            context.strokeStyle = color.mark;
            context.lineWidth = 2;
            context.beginPath();
            context.moveTo(xOf(own), bottom + 7);
            context.lineTo(x, bottom + 7);
            context.stroke();
        }
        context.fillStyle = own === undefined ? color.muted : color.mark;
        context.beginPath();
        context.arc(x, bottom + 7, 4.5, 0, Math.PI * 2);
        context.fill();
        context.fillRect(x - 1, top + 4, 2, bottom - top - 8);
        context.globalAlpha = 1;
    }
}

/** All the notes on one scale, from the click */
function drawSummary(context: CanvasRenderingContext2D, width: number, height: number, color: ReturnType<typeof colors>): void {
    const result = props.trace.result ?? null;
    const values = offsets.value.filter((offset): offset is number => offset !== null);
    const most = Math.max(200, ...values.map((value) => value + 40), (result ?? 0) * 1.5);
    const least = Math.min(0, ...values.map((value) => value - 20));
    const left = 16;
    const right = width - 16;
    const xOf = (ms: number) => left + ((ms - least) / (most - least)) * (right - left);
    const axis = height - 26;

    context.strokeStyle = color.line;
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(left, axis);
    context.lineTo(right, axis);
    context.stroke();

    // The click
    context.fillStyle = color.ink;
    context.fillRect(xOf(0) - 1.5, 14, 3, axis - 14);
    context.font = "11px system-ui, sans-serif";
    context.fillStyle = color.muted;
    context.textAlign = "center";
    context.fillText("click", xOf(0), axis + 16);
    const step = most > 400 ? 200 : 100;
    for (let ms = step; ms < most; ms += step) {
        context.fillText(`${ms}`, xOf(ms), axis + 16);
    }

    // The notes, each on its row so none hides another
    values.forEach((value, i) => {
        const y = 22 + (i * (axis - 36)) / Math.max(1, values.length - 1);
        context.globalAlpha = 0.85;
        context.fillStyle = color.mark;
        context.beginPath();
        context.arc(xOf(value), y, 4, 0, Math.PI * 2);
        context.fill();
    });
    context.globalAlpha = 1;

    if (result !== null) {
        const x = xOf(result);
        context.fillStyle = color.accent;
        context.fillRect(x - 1.5, 10, 3, axis - 10);
        context.font = "bold 12px system-ui, sans-serif";
        context.textAlign = x > width - 80 ? "right" : "left";
        context.fillText(`${Math.round(result)} ms`, x + (x > width - 80 ? -6 : 6), 20);
    }
}

function loop(): void {
    draw();
    if (!isOver.value) frame = requestAnimationFrame(loop);
}

let observer: ResizeObserver | null = null;

onMounted(() => {
    observer = new ResizeObserver(([entry]) => {
        size.value = { width: entry.contentRect.width, height: entry.contentRect.height };
        draw();
    });
    observer.observe(canvas.value!);
    loop();
});

// A new measure, or the end of this one
watch(() => [props.trace, props.trace.result], () => {
    cancelAnimationFrame(frame);
    loop();
});

onBeforeUnmount(() => {
    cancelAnimationFrame(frame);
    observer?.disconnect();
});
</script>

<template>
    <figure class="delay-lane" :class="{ over: isOver }">
        <canvas ref="canvas" role="img" :aria-label="isOver ? `${summary}. ${heard} of ${trace.clicks.length - trace.count} heard.` : 'The clicks come towards the line'"></canvas>
        <figcaption v-if="isOver">
            <strong>{{ summary }}</strong>
            <span>{{ heard }} of {{ trace.clicks.length - trace.count }} {{ isPlay ? "notes" : "clicks" }} heard</span>
        </figcaption>
        <figcaption v-else-if="isPlay" class="legend"><span class="count">▯ only listen</span><span class="play">▮ play</span><span class="note">● heard</span></figcaption>
        <figcaption v-else class="legend"><span class="count">▮ click</span><span class="note">● heard</span></figcaption>
    </figure>
</template>

<style scoped lang="scss">
.delay-lane {
    margin: 10px 0 0;
}

canvas {
    display: block;
    width: 100%;
    height: 110px;
}

figcaption {
    display: flex;
    justify-content: space-between;
    gap: 10px;
    margin-top: 4px;
    color: var(--muted);
    font-size: .8rem;

    strong {
        color: var(--ink);
    }
}

.legend {
    justify-content: flex-start;
    gap: 14px;

    .play {
        color: var(--accent);
    }
    .note {
        color: var(--mark);
    }
}
</style>
