<script setup lang="ts">
import { clamp } from "@/shared/math.ts";
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import type { AlphaTabApi, model } from "@coderline/alphatab";
import type { StrumBook } from "../../strum/strum.ts";
import type { Section } from "../gpc-editor.ts";

const props = defineProps<{
    api: AlphaTabApi;
    section: Section;
    count: number;
    track: number;
    book: StrumBook;
    /** Measured notes of the track, for the Pitch section */
    measured?: { bar: number; tick: number; string: number; state: "sure" | "check" | "edited" }[];
    /** A note chosen elsewhere, to show it selected */
    focus?: { bar: number; tick: number } | null;
    /** Sync marks of the video, in the order of the editor */
    pins?: { bar: number; pass: number; position: number; ms: number; drift: number | null }[];
    /** The mark whose actions are shown, -1 for none */
    selectedPin?: number;
    /** Cues over their bars, in the Cues section. Position is the share of the bar. */
    flags?: { id: string; bar: number; row: number; label: string; clicks: number; off: boolean; position: number }[];
    selectedFlag?: string;
    /** The note to tap, as a bar and a position in it */
    place?: { bar: number; position: number } | null;
}>();
const emit = defineEmits<{
    select: [bar: number, bars: number[]];
    note: [bar: number, position: number];
    play: [bar: number];
    pin: [index: number];
    cue: [id: string];
    /** Keys for the marks: M marks the selected note, Alt+arrows move the selected mark */
    command: [name: "mark" | "earlier" | "later"];
}>();

const layer = ref<HTMLDivElement>();
const current = ref(0);
const anchor = ref(0);
const selected = ref([0]);
const multi = ref(false);
const note = shallowRef<model.Beat>();
let clickTimer: ReturnType<typeof setTimeout>;
const render = ref(0);
/** Sections where a note is chosen, and not bars */
const picksNotes = computed(() => props.section === "youtube" || props.section === "pitch");
const redraw = () => render.value++;
onMounted(() => props.api.postRenderFinished.on(redraw));
onBeforeUnmount(() => {
    clearTimeout(clickTimer);
    props.api.postRenderFinished.off(redraw);
});

const highlights = computed(() => {
    void render.value;
    const lookup = props.api.boundsLookup;
    if (!lookup) return [];
    if (picksNotes.value) {
        const bounds = note.value && lookup.findBeat(note.value);
        return bounds ? [bounds.visualBounds] : [];
    }
    return selected.value.flatMap((bar) => {
        const bounds = lookup.findMasterBarByIndex(bar);
        return bounds ? [bounds.realBounds] : [];
    });
});

const aliases = computed(() => {
    void render.value;
    if (props.section !== "strumming") return [];
    const names = new Map(props.book.patterns.map(({ id, name }) => [id, name]));
    return props.book.assignments.flatMap(({ bar, track, status, pattern }) => {
        if (track !== props.track || status !== "ok") return [];
        const bounds = props.api.boundsLookup?.findMasterBarByIndex(bar)?.realBounds;
        return bounds ? [{ bar, bounds, name: names.get(pattern) }] : [];
    });
});

/** A dot over each measured note: green when sure, amber to check, blue when edited */
const dots = computed(() => {
    void render.value;
    const lookup = props.api.boundsLookup;
    if (props.section !== "pitch" || !lookup || !props.measured) return [];
    return props.measured.flatMap(({ bar, tick, state }, i) => {
        const beat = beats.value.find((item) => item.voice.bar.index === bar && Math.abs(item.playbackStart - tick) < 2);
        const bounds = beat && lookup.findBeat(beat)?.visualBounds;
        return bounds ? [{ key: `${i}`, state, left: bounds.x + bounds.w - 2, top: bounds.y - 4 }] : [];
    });
});

const format = (ms: number) => `${Math.floor(ms / 60000)}:${((ms % 60000) / 1000).toFixed(2).padStart(5, "0")}`;

/** Where a place inside a bar is drawn: on its beat when there is one, else by its share of the bar */
function placeOf(bar: number, position: number) {
    const lookup = props.api.boundsLookup;
    const bounds = lookup?.findMasterBarByIndex(bar)?.realBounds;
    if (!lookup || !bounds) return null;
    const length = props.api.score.masterBars[bar]?.calculateDuration() ?? 0;
    const beat = beats.value.find((item) => item.voice.bar.index === bar && Math.abs(item.playbackStart - position * length) < 2);
    const visual = beat && lookup.findBeat(beat)?.visualBounds;
    return { x: visual ? visual.x + visual.w / 2 : bounds.x + bounds.w * position, top: bounds.y, bottom: bounds.y + bounds.h };
}

/** The sync marks over the score, with their video time */
const pins = computed(() => {
    void render.value;
    if (props.section !== "youtube" || !props.pins) return [];
    return props.pins.flatMap((mark, index) => {
        const place = placeOf(mark.bar, mark.position);
        if (!place) return [];
        const isOff = mark.drift !== null && Math.abs(mark.drift) > 40;
        return [{
            index,
            left: place.x,
            top: place.top - 2 - mark.pass * 22,
            text: format(mark.ms),
            isOff,
            label: `Mark ${index + 1}: bar ${mark.bar + 1}${mark.pass ? `, pass ${mark.pass + 1}` : ""} at ${format(mark.ms)}${isOff ? `, ${Math.round(mark.drift!)} ms off the others` : ""}`,
        }];
    });
});

const cueFlags = computed(() => {
    void render.value;
    if (props.section !== "cues" || !props.flags) return [];
    return props.flags.flatMap((flag) => {
        const place = placeOf(flag.bar, flag.position);
        return place ? [{ ...flag, key: `${flag.id}:${flag.bar}`, left: place.x, top: place.top - 2 - flag.row * 26 }] : [];
    });
});

function pickFlag(flag: { id: string; bar: number }) {
    clearTimeout(clickTimer);
    choose(flag.bar, false, false);
    emit("cue", flag.id);
}

/** Where the actions of the selection open: under the selected mark, note or bar */
const popoverAt = computed(() => {
    void render.value;
    if (props.section === "cues") {
        if (!selected.value.length) return null;
        const place = placeOf(current.value, 0);
        const bounds = props.api.boundsLookup?.findMasterBarByIndex(current.value)?.realBounds;
        if (!place || !bounds) return null;
        const width = layer.value?.clientWidth ?? 1000;
        return { left: clamp(bounds.x + Math.min(bounds.w / 2, 140), 150, width - 150), top: place.bottom + 6 };
    }
    if (props.section !== "youtube") return null;
    const mark = props.pins?.[props.selectedPin ?? -1];
    const place = mark ? placeOf(mark.bar, mark.position) : note.value ? placeOf(note.value.voice.bar.index, 0) : null;
    if (!place) return null;
    const x = mark ? place.x : (() => {
        const bounds = props.api.boundsLookup?.findBeat(note.value!)?.visualBounds;
        return bounds ? bounds.x + bounds.w / 2 : place.x;
    })();
    const width = layer.value?.clientWidth ?? 1000;
    return { left: clamp(x, 150, width - 150), top: place.bottom + 6 };
});

watch(() => props.focus, (focus) => {
    if (!focus || !picksNotes.value) return;
    const beat = beats.value.find((item) => item.voice.bar.index === focus.bar && Math.abs(item.playbackStart - focus.tick) < 2);
    if (!beat) return;
    note.value = beat;
    current.value = focus.bar;
    const bounds = props.api.boundsLookup?.findBeat(beat)?.visualBounds;
    const viewport = layer.value?.closest(".score-area");
    if (bounds && viewport && (bounds.y < viewport.scrollTop || bounds.y > viewport.scrollTop + viewport.clientHeight - 60)) viewport.scrollTop = Math.max(0, bounds.y - 48);
});

const beats = computed(() =>
    props.api.score.tracks[props.track].staves[0].bars.flatMap((bar) => bar.voices.flatMap((voice) => voice.beats.filter((beat) => beat.notes.length > 0))).sort((a, b) =>
        a.voice.bar.index - b.voice.bar.index || a.displayStart - b.displayStart
    )
);

/** The note to tap now. Between notes, the one before. */
const placeBounds = computed(() => {
    void render.value;
    const { place, api } = props;
    if (!place) return null;
    const start = place.position * api.score!.masterBars[place.bar].calculateDuration();
    const beat = beats.value.findLast((item) => item.voice.bar.index === place.bar && item.playbackStart <= start + 1);
    return (beat && api.boundsLookup?.findBeat(beat)?.visualBounds) ?? api.boundsLookup?.findMasterBarByIndex(place.bar)?.realBounds ?? null;
});

watch(placeBounds, (bounds) => {
    const viewport = layer.value?.closest(".score-area");
    if (bounds && viewport && (bounds.y < viewport.scrollTop || bounds.y + bounds.h > viewport.scrollTop + viewport.clientHeight - 40)) {
        viewport.scrollTop = Math.max(0, bounds.y - 60);
    }
});

function chooseBeat(beat: model.Beat) {
    note.value = beat;
    const bar = beat.voice.bar;
    const length = bar.masterBar.calculateDuration();
    emit("note", bar.index, length ? clamp(beat.playbackStart / length, 0, 1) : 0);
}

function choose(bar: number, extend: boolean, toggle: boolean) {
    if (picksNotes.value) {
        extend = false;
        toggle = false;
    }
    if (extend) {
        const start = Math.min(anchor.value, bar);
        const end = Math.max(anchor.value, bar);
        const range = Array.from({ length: end - start + 1 }, (_, i) => start + i);
        selected.value = toggle ? [...new Set([...selected.value, ...range])] : range;
    } else {
        anchor.value = bar;
        selected.value = !toggle ? [bar] : selected.value.includes(bar) ? selected.value.filter((i) => i !== bar) : [...selected.value, bar];
    }
    current.value = bar;
    emit("select", bar, selected.value);
}

watch(() => props.section, () => {
    clearTimeout(clickTimer);
    multi.value = false;
    note.value = undefined;
    choose(current.value, false, false);
});

function pick(event: MouseEvent) {
    const rect = layer.value!.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const lookup = props.api.boundsLookup;
    const beat = lookup?.getBeatAtPos(x, y);
    const bar = beat?.voice.bar.index ?? lookup?.staffSystems.flatMap((system) => system.bars).find(({ realBounds: b }) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h)?.index;
    if (picksNotes.value) {
        clearTimeout(clickTimer);
        if (event.detail === 2 && bar !== undefined) {
            emit("play", bar);
        } else if (beat?.notes.length) {
            // A double-click must not replace the note selected for the next mark.
            clickTimer = setTimeout(() => chooseBeat(beat), 300);
        }
        return;
    }
    if (bar !== undefined) choose(bar, event.shiftKey, event.ctrlKey || event.metaKey || multi.value);
}

function key(event: KeyboardEvent) {
    clearTimeout(clickTimer);
    const { key, shiftKey, ctrlKey, metaKey } = event;
    const toggle = ctrlKey || metaKey;
    if (props.section === "youtube" && (key === "m" || key === "M") && !ctrlKey && !metaKey) {
        emit("command", "mark");
    } else if (props.section === "youtube" && event.altKey && (key === "ArrowLeft" || key === "ArrowRight")) {
        emit("command", key === "ArrowLeft" ? "earlier" : "later");
    } else if (key === "Escape") {
        note.value = undefined;
        selected.value = [];
        emit("select", current.value, []);
    } else if (!picksNotes.value && toggle && key.toLowerCase() === "a") {
        anchor.value = 0;
        choose(props.count - 1, true, false);
    } else if (key === " " && !picksNotes.value) {
        choose(current.value, false, true);
    } else if (["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp", "Home", "End"].includes(key)) {
        const forward = key === "ArrowRight" || key === "ArrowDown";
        const length = picksNotes.value ? beats.value.length : props.count;
        if (!length) return;
        const index = picksNotes.value ? beats.value.indexOf(note.value!) : current.value;
        const next = key === "Home" ? 0 : key === "End" ? length - 1 : clamp(index + (forward ? 1 : -1), 0, length - 1);
        if (picksNotes.value) chooseBeat(beats.value[next]);
        else choose(next, shiftKey, toggle);
        const bounds = highlights.value.at(-1);
        if (bounds) {
            const viewport = layer.value!.closest(".score-area")!;
            viewport.scrollTop = Math.max(0, bounds.y - 48);
        }
    } else return;
    event.preventDefault();
}

function toggleMulti() {
    multi.value = !multi.value;
    if (multi.value) {
        selected.value = [];
        emit("select", current.value, []);
    }
}
</script>

<template>
    <div class="selection-tools" v-if="!picksNotes">
        <button class="btn btn-sm" :class="multi ? 'btn-primary' : 'btn-secondary'" :aria-pressed="multi" @click="toggleMulti">Select multiple</button>
        <span>{{ selected.length }} selected</span>
        <button class="btn btn-sm btn-secondary" @click="anchor = 0; choose(count - 1, true, false)">All</button>
        <button class="btn btn-sm btn-secondary" @click="selected = []; emit('select', current, [])">Clear</button>
    </div>
    <div ref="layer" class="selection-layer" tabindex="0" role="group" :aria-label="picksNotes ? 'Select a note' : 'Select bars'" @click="pick" @keydown="key">
        <span v-for="item in aliases" :key="item.bar" class="alias" :title="item.name"
            :style="{ left: item.bounds.x + 'px', top: item.bounds.y + 'px', maxWidth: item.bounds.w + 'px' }">{{ item.name }}</span>
        <b v-for="dot in dots" :key="dot.key" class="dot" :class="dot.state" :style="{ left: dot.left + 'px', top: dot.top + 'px' }"></b>
        <button v-for="pin in pins" :key="pin.index" type="button" class="pin" :class="{ off: pin.isOff, selected: pin.index === selectedPin }" :aria-label="pin.label"
            :aria-pressed="pin.index === selectedPin" :style="{ left: pin.left + 'px', top: pin.top + 'px' }" @click.stop='emit("pin", pin.index)' @dblclick.stop>{{ pin.text }}</button>
        <button v-for="flag in cueFlags" :key="flag.key" type="button" class="flag" :class="{ selected: flag.id === selectedFlag, off: flag.off }"
            :aria-label="`Cue ${flag.label} at bar ${flag.bar + 1}`" :aria-pressed="flag.id === selectedFlag" :title="flag.label"
            :style="{ left: flag.left + 'px', top: flag.top + 'px' }" @click.stop="pickFlag(flag)" @dblclick.stop>
            <span class="label">{{ flag.label }}</span><span v-if="flag.clicks" class="clicks">{{ flag.clicks }}</span>
        </button>
        <i v-for="(bounds, index) in highlights" :key="index" :style="{ left: bounds.x + 'px', top: bounds.y + 'px', width: bounds.w + 'px', height: bounds.h + 'px' }"></i>
        <i v-if="placeBounds" class="place" :style="{ left: placeBounds.x + 'px', top: placeBounds.y + 'px', width: placeBounds.w + 'px', height: placeBounds.h + 'px' }"></i>
    </div>
    <!-- The sync editor puts the actions of the selection here -->
    <div v-if="section === 'youtube' || section === 'cues'" id="score-popover" class="score-anchor"
        :style="popoverAt ? { left: popoverAt.left + 'px', top: popoverAt.top + 'px' } : { display: 'none' }"
        @click.stop @dblclick.stop @keydown.stop></div>
</template>

<style scoped lang="scss">
.selection-layer {
    position: absolute;
    inset: 0;
    cursor: pointer;
    z-index: 4;
}
.alias {
    position: absolute;
    pointer-events: none;
    padding: 1px 5px;
    background: var(--surface);
    color: var(--ink);
    font-size: .75rem;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}
.pin {
    position: absolute;
    transform: translate(-50%, -100%);
    padding: 1px 6px;
    border: 0;
    border-radius: 10px;
    background: #1f6b50;
    color: #fff;
    font-size: .72rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    cursor: pointer;
    &::after {
        content: "";
        position: absolute;
        left: 50%;
        top: 100%;
        width: 2px;
        height: 6px;
        margin-left: -1px;
        background: inherit;
    }
    &.off {
        background: #a8650b;
    }
    &.selected {
        box-shadow: 0 0 0 2px var(--surface), 0 0 0 4px #3697eb;
    }
    &:focus-visible {
        outline: 2px solid #3697eb;
        outline-offset: 2px;
    }
}
.flag {
    position: absolute;
    display: flex;
    align-items: center;
    gap: 4px;
    max-width: 180px;
    transform: translateY(-100%);
    padding: 2px 8px 2px 6px;
    border: 0;
    border-left: 2px solid #7c2d08;
    border-radius: 2px 11px 11px 2px;
    background: #c2410c;
    color: #fff;
    font-size: .75rem;
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
    .label {
        overflow: hidden;
        text-overflow: ellipsis;
    }
    .clicks {
        padding: 0 5px;
        border-radius: 8px;
        background: rgb(0 0 0 / 25%);
        font-variant-numeric: tabular-nums;
    }
    &.off {
        background: #6b6b66;
        border-left-color: #3c3c3a;
    }
    &.selected {
        box-shadow: 0 0 0 2px var(--surface), 0 0 0 4px #c2410c;
    }
    &:focus-visible {
        outline: 2px solid #3697eb;
        outline-offset: 2px;
    }
}
.score-anchor {
    position: absolute;
    z-index: 20;
    width: 0;
    height: 0;
}
.dot {
    position: absolute;
    width: 10px;
    height: 10px;
    border-radius: 5px;
    border: 2px solid var(--surface);
    pointer-events: none;
    background: #1f9d6c;
}
.dot.check {
    background: #e0a030;
}
.dot.edited {
    background: #4d9fe8;
}
.selection-layer i {
    position: absolute;
    pointer-events: none;
    background: #3697eb38;
    outline: 2px solid #3697eb;
    border-radius: 4px;
}
.selection-layer .place {
    background: #d9a44155;
    outline-color: #d9a441;
}
.selection-layer:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
}
.selection-tools {
    position: sticky;
    bottom: 0;
    z-index: 6;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding: 8px;
    background: var(--surface);
    color: var(--ink);
}
</style>
