<script setup lang="ts">
import { clamp } from "@/shared/math.ts";
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import type { BarMap, LoopRange } from "../player/bar-map.ts";
import type { Part } from "./controls.ts";

const props = defineProps<{
    parts: Part[];
    /** First bar of the part with the cursor */
    current?: number;
    /** Their names do not fit: one button opens the list */
    listed: boolean;
    expanded: boolean;
    barCount: number;
    loop: LoopRange | null;
    compact: boolean;
    getMap: () => BarMap;
    getTick: () => number;
}>();
defineEmits<{ section: [index: number]; list: []; resize: [] }>();

const place = ref<HTMLElement>();
const mark = ref<HTMLElement>();

/** By its bars, as the mark. In a row, their margins moved the ones that follow. */
const placeOf = ({ index, bars }: { index: number; bars: number }) => ({ left: `${(index / props.barCount) * 100}%`, width: `${(bars / props.barCount) * 100}%` });
const currentName = computed(() => props.parts.find(({ index }) => index === props.current)?.name);
/** The one under the pointer or with the focus, to read its whole name */
const shown = ref<Part | null>(null);

function showFocused({ target }: FocusEvent, part: Part) {
    if ((target as Element).matches(":focus-visible")) shown.value = part;
}

const looped = computed(() => {
    if (!props.loop || !props.barCount) return null;
    const { from, to, start = 0, end } = props.loop;
    const map = props.getMap();
    const inside = (index: number, ticks: number) => {
        const bar = map.first(index);
        return bar ? ticks / (bar.end - bar.start) : 0;
    };
    const left = from + inside(from, start);
    const right = to + (end === undefined ? 1 : inside(to, end));
    return { left: `${(left / props.barCount) * 100}%`, width: `${((right - left) / props.barCount) * 100}%` };
});

let frame = 0;
let last = "";
function follow() {
    frame = requestAnimationFrame(follow);
    const tick = props.getTick();
    const bar = props.getMap().at(tick);
    if (!bar || !props.barCount) return;
    const inside = clamp((tick - bar.start) / (bar.end - bar.start), 0, 1);
    const text = `${bar.index + 1}.${Math.min(bar.numerator, Math.floor(inside * bar.numerator + 0.001) + 1)}`;
    if (text !== last) place.value!.textContent = last = text;
    mark.value!.style.left = `${((bar.index + inside) / props.barCount) * 100}%`;
}
onMounted(follow);
onBeforeUnmount(() => cancelAnimationFrame(frame));
</script>

<template>
    <div class="strip">
        <output ref="place" class="place" aria-label="Bar and beat" aria-live="off">1.1</output>
        <div class="song" :class="{ listed }" role="group" aria-label="Sections">
            <template v-for="part in parts" :key="part.index">
                <button v-if="part.name && !listed" type="button" :style="placeOf(part)" :class="{ current: part.index === current }" :aria-current="part.index === current || undefined"
                    @mouseenter="shown = part" @mouseleave="shown = null" @focus="showFocused($event, part)" @blur="shown = null" @click="$emit('section', part.index)">{{ part.name }}</button>
                <span v-else :style="placeOf(part)"></span>
            </template>
            <button v-if="listed && parts.some(({ name }) => name)" type="button" class="open-list" data-control="sections" aria-haspopup="dialog" :aria-expanded="expanded"
                :aria-label="currentName ? `Sections: ${currentName}` : 'Sections'" @click="$emit('list')">
                <span>{{ currentName || "Sections" }}</span>
                <font-awesome-icon :icon="expanded ? 'chevron-down' : 'chevron-up'" />
            </button>
            <i v-if="looped" class="looped" :style="looped"></i>
            <i ref="mark" class="mark"></i>
            <div v-if="shown && !listed" class="whole-name" aria-hidden="true">
                <span :style="{ flexBasis: placeOf(shown).left }"></span>
                <strong>{{ shown.name }}</strong>
            </div>
        </div>
        <button type="button" class="resize" :aria-label="compact ? 'Larger bar' : 'Smaller bar'" :title="compact ? 'Larger bar' : 'Smaller bar'" @click="$emit('resize')">
            <font-awesome-icon :icon="compact ? 'chevron-up' : 'chevron-down'" />
        </button>
    </div>
</template>

<style scoped lang="scss">
.strip {
    display: flex;
    height: var(--strip-height);
    border-bottom: 1px solid var(--line);
}

.place {
    display: grid;
    place-items: center;
    min-width: 70px;
    padding: 0 10px;
    font-size: 1.1rem;
    font-weight: 750;
}

.song {
    position: relative;
    flex: 1;
    min-width: 0;

    > button,
     > span {
        position: absolute;
        top: 0;
        bottom: 0;
        border-left: 1px solid var(--line);
    }
}

button {
    overflow: hidden;
    padding: 0 0 0 min(9px, 20%);
    border: 0;
    background: none;
    color: var(--muted);
    font-size: .8rem;
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;

    &:hover,
    &.current {
        color: var(--ink);
    }
    &.current {
        font-weight: 700;
    }
    &:focus-visible {
        outline: 3px solid #8cc9ff;
        outline-offset: -3px;
    }
}

.song.listed > span {
    top: auto;
    height: 8px;
}

.song > .open-list {
    inset: 0;
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 0 12px;
    border-left: 1px solid var(--line);
    color: var(--ink);
    font-size: .9rem;
    font-weight: 700;

    span {
        flex: 1;
        overflow: hidden;
        text-overflow: ellipsis;
    }
}

// Over the strip and not above it, where the video may be (N13)
.whole-name {
    position: absolute;
    inset: 0;
    display: flex;
    pointer-events: none;

    // It gives way, so the name never leaves the strip
    span {
        flex: 0 1 auto;
        min-width: 0;
    }
    strong {
        flex: none;
        display: flex;
        align-items: center;
        max-width: 100%;
        padding: 0 9px;
        background: var(--raised);
        color: var(--ink);
        font-size: .8rem;
        white-space: nowrap;
    }
}

i {
    position: absolute;
    bottom: 0;
    pointer-events: none;
}

.looped {
    height: 5px;
    background: var(--accent);
}

.mark {
    width: 3px;
    height: 13px;
    margin-left: -1px;
    background: #f0563f;
}

.resize {
    flex: none;
    width: 44px;
    padding: 0;
    border-left: 1px solid var(--line);
    color: var(--ink);
    text-align: center;
}
</style>
