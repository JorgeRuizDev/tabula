<script lang="ts">
import { defineComponent, type PropType } from "vue";
import type { GuideStep } from "../strum.ts";

const ORIGINS = { pattern: "from the pattern", score: "written in the score", guess: "by alternation" };
const NAMES = { down: "down", up: "up", none: "no stroke", muted: "muted" };

/** The strokes of a bar and where the music is (F28). */
export default defineComponent({
    props: {
        steps: { type: Array as PropType<GuideStep[]>, required: true },
        /** Steps in each line, 0 for a single one */
        columns: { type: Number, default: 0 },
        /** Tell the written strokes from the others */
        isMixed: { type: Boolean, default: false },
        isEditable: { type: Boolean, default: false },
    },
    emits: { toggle: (step: number) => step >= 0 },
    data() {
        return { active: -1 };
    },
    computed: {
        perLine(): number {
            return this.columns || this.steps.length;
        },
    },
    methods: {
        /**
         * Move the line, in steps from the start of the bar. It does not render the row again.
         * It crosses each arrow when it sounds. After the last one it leaves by the right
         * and comes in by the left, on its way to the first one of the next bar.
         */
        place(step: number | null) {
            const cursor = this.$refs.cursor as HTMLElement;
            const active = step === null ? -1 : Math.min(Math.floor(step + 1e-6), this.steps.length - 1);
            cursor.hidden = step === null;
            if (step !== null) {
                const place = (step + 0.5) % this.steps.length;
                const height = (100 * this.perLine) / this.steps.length;
                cursor.style.left = `${((place % this.perLine) / this.perLine) * 100}%`;
                cursor.style.top = `${Math.floor(place / this.perLine) * height}%`;
                cursor.style.height = `${height}%`;
            }
            if (active !== this.active) {
                this.active = active;
                (this.$refs.steps as HTMLElement[])[active]?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
            }
        },
        describe({ count, stroke, from, accent }: GuideStep, i: number): string {
            return `${count || `Step ${i + 1}`}: ${NAMES[stroke]}${accent ? ", accent" : ""}${stroke === "none" ? "" : `, ${ORIGINS[from]}`}`;
        },
    },
});
</script>

<template>
    <div class="strum-row">
        <div class="track" :style="{ minWidth: `${perLine * (isEditable ? 34 : 20)}px` }">
            <div class="cursor" ref="cursor" aria-hidden="true" hidden></div>
            <component
                :is='isEditable ? "button" : "div"'
                v-for="(step, i) in steps"
                :key="i"
                ref="steps"
                class="step"
                :style="{ flexBasis: `${100 / perLine}%` }"
                :class="[step.stroke, { active: i === active, beat: step.isBeat }]"
                :type='isEditable ? "button" : undefined'
                :role='isEditable ? undefined : "img"'
                :aria-label="describe(step, i)"
                :aria-current="i === active || undefined"
                :title="describe(step, i)"
                @click='isEditable && $emit("toggle", i)'
            >
                <span class="count">{{ step.count }}</span>
                <span class="box">
                    <b class="accent" v-if="step.accent">&gt;</b>
                    <b v-if="step.stroke === 'muted'">×</b>
                    <svg viewBox="0 0 24 24" v-else-if='step.stroke !== "none"'>
                        <path :d='step.stroke === "down" ? "M12 4v16M5 13l7 7 7-7" : "M12 20V4M5 11l7-7 7 7"' />
                    </svg>
                    <i v-else></i>
                    <small v-if='isMixed && step.from === "score" && step.stroke !== "none"'>GP</small>
                </span>
                <span class="pulse"></span>
            </component>
        </div>
    </div>
</template>

<style scoped lang="scss">
.strum-row {
    overflow-x: auto;
    scrollbar-width: thin;
}

.track {
    position: relative;
    display: flex;
    flex-wrap: wrap;
}

.step {
    position: relative;
    display: flex;
    flex: 0 0 auto;
    flex-direction: column;
    align-items: center;
    min-width: 0;
    padding: 4px 0;
    border: 0;
    background: none;
    color: var(--ink);

    &:focus-visible {
        outline: 3px solid #8cc9ff;
        outline-offset: -3px;
    }
}

.count {
    height: 18px;
    color: var(--muted);
    font-size: .8rem;
    line-height: 18px;

    .beat & {
        color: var(--ink);
        font-weight: 700;
    }
}

.box {
    position: relative;
    display: grid;
    place-items: center;
    width: min(46px, calc(100% - 4px));
    height: 40px;
    border: 1px dashed var(--edge);
    border-radius: 3px;

    .accent {
        position: absolute;
        top: -10px;
        padding: 0 4px;
        color: var(--ink);
        background: var(--surface);
        line-height: 1;
    }

    svg {
        width: min(24px, 92%);
        fill: none;
        stroke: currentColor;
        stroke-width: 3;
        stroke-linecap: round;
        stroke-linejoin: round;
    }

    i {
        width: 5px;
        height: 5px;
        border-radius: 50%;
        background: var(--muted);
    }

    small {
        position: absolute;
        right: 2px;
        bottom: 0;
        font-size: .56rem;
        line-height: 1.2;
    }

    // Down is filled and up is an outline, also without colors
    .down & {
        border: 2px solid var(--accent);
        background: var(--accent);
        color: var(--on-accent);
    }

    .up & {
        border: 2px solid var(--ink);
    }
}

.pulse {
    height: 3px;
    margin-top: 4px;

    .beat & {
        width: 16px;
        background: var(--muted);
    }
}

.cursor {
    position: absolute;
    top: 0;
    height: 100%;
    z-index: 1;
    width: 3px;
    margin-left: -1.5px;
    background: var(--cursor-edge);
    pointer-events: none;
}
</style>
