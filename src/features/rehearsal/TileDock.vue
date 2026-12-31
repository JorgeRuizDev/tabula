<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import { closestSlot, leftOf, place, type Placed, type Placement, type Side, type Size, TILE_IDS, type TileId, type TileLayout } from "./tile-layout.ts";

/**
 * The tiles over the bar, in its two lower corners. Each one is dragged by its handle and falls where the box
 * shows, as on a grid; with the arrow keys its column goes to the other corner, or it goes up and down. Their elements never move in the page, only their place:
 * the video would start again if its frame moved.
 */
const props = defineProps<{
    layout: TileLayout;
    visible: Record<TileId, boolean>;
    names: Record<TileId, string>;
    /** In the editor the video is part of its panel */
    isStatic?: boolean;
}>();
const emit = defineEmits<{ layout: [layout: TileLayout]; placed: [placement: Placement] }>();

const elements: Partial<Record<TileId, HTMLElement>> = {};
const sizes = reactive<Partial<Record<TileId, Size>>>({});
const viewport = ref(document.documentElement.clientWidth);
/** Only a tile that is moved slides to its place: when the window or a tile changes, they are there at once */
const isMoving = ref(false);
let moved: ReturnType<typeof setTimeout> | undefined;

function moveTo(layout: TileLayout): void {
    isMoving.value = true;
    clearTimeout(moved);
    moved = setTimeout(() => isMoving.value = false, 400);
    emit("layout", layout);
}
const drag = ref<{ id: TileId; from: { x: number; y: number }; by: { x: number; y: number }; slot: { layout: TileLayout; placed: Placed } | null } | null>(null);

const shownSizes = computed(() => {
    const shown: Partial<Record<TileId, Size>> = {};
    for (const id of TILE_IDS) {
        if (props.visible[id] && sizes[id]) shown[id] = sizes[id];
    }
    return shown;
});
const placement = computed(() => place(props.layout, shownSizes.value, viewport.value));

watch(placement, (value) => emit("placed", value), { immediate: true });

function styleOf(id: TileId) {
    const placed = placement.value.tiles[id];
    if (props.isStatic || !placed) return {};
    const isDragged = drag.value?.id === id;
    return {
        left: `${leftOf(placed, viewport.value)}px`,
        bottom: `calc(var(--bar-height) + ${placed.y}px)`,
        // What is under it stays: over a short screen the pitch line scrolls
        maxHeight: `calc(100dvh - var(--bar-height) - ${placed.y}px)`,
        transform: isDragged ? `translate(${drag.value!.by.x}px, ${drag.value!.by.y}px)` : undefined,
    };
}

const ghost = computed(() => {
    const slot = drag.value?.slot;
    if (!slot) return null;
    return { left: `${leftOf(slot.placed, viewport.value)}px`, bottom: `calc(var(--bar-height) + ${slot.placed.y}px)`, width: `${slot.placed.width}px`, height: `${slot.placed.height}px` };
});

// --- Dragging ---

function start(id: TileId, event: PointerEvent): void {
    if (props.isStatic || event.button !== 0) return;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    drag.value = { id, from: { x: event.clientX, y: event.clientY }, by: { x: 0, y: 0 }, slot: null };
}

function move(event: PointerEvent): void {
    const dragging = drag.value;
    if (!dragging) return;
    dragging.by = { x: event.clientX - dragging.from.x, y: event.clientY - dragging.from.y };
    const placed = placement.value.tiles[dragging.id];
    if (!placed) return;
    // The middle of the tile as it is carried, from the left and up from the bar
    const point = { x: leftOf(placed, viewport.value) + placed.width / 2 + dragging.by.x, y: placed.y + placed.height / 2 - dragging.by.y };
    const slot = closestSlot(props.layout, dragging.id, shownSizes.value, viewport.value, point);
    dragging.slot = slot && Math.hypot(dragging.by.x, dragging.by.y) > 6 ? slot : null;
}

function end(): void {
    const slot = drag.value?.slot;
    drag.value = null;
    if (slot && JSON.stringify(slot.layout) !== JSON.stringify(props.layout)) moveTo(slot.layout);
}

/** The same with the keys: to the other corner, or up and down its column */
function key(id: TileId, event: KeyboardEvent): void {
    const side: Side = props.layout.left.some((column) => column.includes(id)) ? "left" : "right";
    const columns = props.layout[side];
    const c = columns.findIndex((column) => column.includes(id));
    const i = columns[c].indexOf(id);
    const copy: TileLayout = { left: props.layout.left.map((column) => [...column]), right: props.layout.right.map((column) => [...column]) };
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        // Its column goes with it: what is piled over it stays over it
        const to: Side = event.key === "ArrowLeft" ? "left" : "right";
        if (to === side) return;
        const [column] = copy[side].splice(c, 1);
        if (column.includes("video")) copy[to].unshift(column);
        else copy[to].push(column);
    } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
        const j = i + (event.key === "ArrowUp" ? 1 : -1);
        if (j < 0 || j >= columns[c].length) return;
        [copy[side][c][i], copy[side][c][j]] = [copy[side][c][j], copy[side][c][i]];
    } else {
        return;
    }
    event.preventDefault();
    event.stopPropagation();
    moveTo(copy);
}

// --- Sizes ---

const observer = new ResizeObserver((entries) => {
    for (const entry of entries) {
        const id = (entry.target as HTMLElement).dataset.tile as TileId;
        const { offsetWidth: width, offsetHeight: height } = entry.target as HTMLElement;
        if (!width || !height) continue;
        if (sizes[id]?.width !== width || sizes[id]?.height !== height) sizes[id] = { width, height };
    }
});
const resize = () => viewport.value = document.documentElement.clientWidth;

function bind(id: TileId, element: unknown): void {
    if (element instanceof HTMLElement && elements[id] !== element) {
        if (elements[id]) observer.unobserve(elements[id]!);
        elements[id] = element;
        observer.observe(element);
    }
}

onMounted(() => addEventListener("resize", resize));
onBeforeUnmount(() => {
    clearTimeout(moved);
    observer.disconnect();
    removeEventListener("resize", resize);
});
</script>

<template>
    <div class="tile-dock" :class="{ static: isStatic, dragging: !!drag, moving: isMoving }">
        <div
            v-for="id in TILE_IDS"
            :key="id"
            :ref="(element) => bind(id, element)"
            v-show="visible[id]"
            class="dock-tile rehearsal-dark"
            :class="{ dragged: drag?.id === id }"
            :data-tile="id"
            :data-side="placement.tiles[id]?.side"
            :style="styleOf(id)"
        >
            <button
                v-if="!isStatic"
                type="button"
                class="grip"
                :aria-label="`Move ${names[id]}`"
                :title="`Drag to move ${names[id]}. Arrow keys: its column to the other corner, or up and down`"
                @pointerdown="start(id, $event)"
                @pointermove="move"
                @pointerup="end"
                @pointercancel="drag = null"
                @keydown="key(id, $event)"
            >
                <svg viewBox="0 0 16 6" width="18" height="6" aria-hidden="true">
                    <g fill="currentColor">
                        <circle cx="2" cy="1.5" r="1.2" />
                        <circle cx="6" cy="1.5" r="1.2" />
                        <circle cx="10" cy="1.5" r="1.2" />
                        <circle cx="14" cy="1.5" r="1.2" />
                        <circle cx="2" cy="4.5" r="1.2" />
                        <circle cx="6" cy="4.5" r="1.2" />
                        <circle cx="10" cy="4.5" r="1.2" />
                        <circle cx="14" cy="4.5" r="1.2" />
                    </g>
                </svg>
            </button>
            <slot :name="id" />
        </div>
        <div v-if="ghost" class="ghost" :style="ghost" aria-hidden="true"></div>
    </div>
</template>

<style scoped lang="scss">
.dock-tile {
    position: fixed;
    z-index: 1002;
    display: flex;
    flex-direction: column;
    // Its own width, wherever it is: by the room left of it, it would shrink and be measured smaller
    width: max-content;
    max-width: 100vw;
    max-height: calc(100dvh - var(--bar-height));

    .moving & {
        transition: left .2s ease, bottom .2s ease;
    }

    &.dragged {
        z-index: 1004;
        opacity: .88;
        transition: none;
        box-shadow: 0 12px 32px rgba(0, 0, 0, .45);
    }

    // On a short screen the pitch line scrolls rather than the video shrinking
    &[data-tile="pitch"] {
        min-height: 0;
        overflow-y: auto;
        scrollbar-width: thin;
    }
}

.static .dock-tile {
    position: static;
}

.grip {
    display: grid;
    flex: none;
    place-items: center;
    width: 100%;
    height: 14px;
    padding: 0;
    border: 1px solid var(--edge);
    border-bottom: 0;
    background: var(--surface);
    color: var(--muted);
    cursor: grab;
    touch-action: none;

    &:hover,
    &:focus-visible {
        background: var(--raised);
        color: var(--ink);
    }
    .dragged & {
        cursor: grabbing;
    }
}

.ghost {
    position: fixed;
    z-index: 1003;
    border: 2px dashed var(--accent);
    border-radius: 4px;
    background: color-mix(in srgb, var(--accent) 18%, transparent);
    pointer-events: none;
    transition: left .12s ease, bottom .12s ease, width .12s ease, height .12s ease;
}

.dragging {
    user-select: none;
}
</style>
