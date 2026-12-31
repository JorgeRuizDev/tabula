<script setup lang="ts">
/**
 * Command search (Ctrl+K) and contextual bar (Shift+Enter) of the score editor (02 bis).
 * Both list the same actions with the keys that run them, and say why one cannot run.
 */
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { normalize } from "../../library/catalog.ts";

export interface Command {
    id: string;
    label: string;
    keys: string[];
    /** Why it cannot run now */
    disabled: string | null;
}

const props = defineProps<{ commands: Command[]; mode: "search" | "context"; target: string; pinned: boolean }>();
const emit = defineEmits<{ run: [id: string]; close: []; pin: [pinned: boolean] }>();

const query = ref("");
const active = ref(0);
const input = ref<HTMLInputElement>();
const list = ref<HTMLElement>();

const shown = computed(() => {
    const words = normalize(query.value).split(/\s+/).filter(Boolean);
    if (!words.length) return props.commands;
    return props.commands.filter((command) => {
        const text = normalize(`${command.label} ${command.keys.join(" ")}`);
        return words.every((word) => text.includes(word));
    });
});

watch(shown, () => active.value = Math.min(active.value, Math.max(shown.value.length - 1, 0)));

function focusActive() {
    nextTick(() => (list.value?.querySelectorAll<HTMLElement>("[data-command]")[active.value])?.focus());
}

onMounted(() => props.mode === "search" ? input.value?.focus() : focusActive());

function move(offset: number) {
    if (!shown.value.length) return;
    active.value = (active.value + offset + shown.value.length) % shown.value.length;
    if (props.mode === "context" || document.activeElement !== input.value) focusActive();
}

function run(command?: Command) {
    if (!command || command.disabled) return;
    emit("run", command.id);
}

/** Keys stay here: none of them reaches the score */
function onKey(e: KeyboardEvent) {
    e.stopPropagation();
    const horizontal = props.mode === "context";
    if (e.key === "Escape") {
        e.preventDefault();
        emit("close");
    } else if (e.key === (horizontal ? "ArrowRight" : "ArrowDown") || (horizontal && e.key === "ArrowDown")) {
        e.preventDefault();
        move(1);
    } else if (e.key === (horizontal ? "ArrowLeft" : "ArrowUp") || (horizontal && e.key === "ArrowUp")) {
        e.preventDefault();
        move(-1);
    } else if (e.key === "Enter" || (e.key === " " && document.activeElement !== input.value)) {
        e.preventDefault();
        run(shown.value[active.value]);
    }
}
</script>

<template>
    <div class="palette" :class="[mode, { pinned }]" role="dialog" :aria-label="mode === 'search' ? 'Search actions' : `Actions for ${target}`" @keydown="onKey">
        <header>
            <input v-if="mode === 'search'" ref="input" v-model="query" type="search" placeholder="Search an action or a key" aria-label="Search an action or a key" @input="active = 0">
            <span v-else class="target">{{ target }}</span>
            <button v-if="mode === 'context'" type="button" class="btn btn-sm" :aria-pressed="pinned" @click="emit('pin', !pinned)">{{ pinned ? "Unpin" : "Pin below" }}</button>
            <button type="button" class="btn-close" aria-label="Close" @click="emit('close')"></button>
        </header>
        <ul ref="list" role="listbox" :aria-orientation="mode === 'context' ? 'horizontal' : 'vertical'">
            <li v-for="(command, i) in shown" :key="command.id">
                <button type="button" data-command role="option" :aria-selected="i === active" :aria-disabled="!!command.disabled" :class="{ active: i === active }"
                    :title="command.disabled ?? command.label" tabindex="-1" @click="active = i; run(command)" @mouseenter="mode === 'search' && (active = i)">
                    <span class="label">{{ command.label }}</span>
                    <span class="keys">{{ command.keys.join(" · ") || "No shortcut" }}</span>
                    <span v-if="command.disabled && mode === 'search'" class="why">{{ command.disabled }}</span>
                </button>
            </li>
            <li v-if="!shown.length" class="none">No action matches</li>
        </ul>
        <p v-if="mode === 'context' && shown[active]?.disabled" class="why-line">{{ shown[active].disabled }}</p>
    </div>
</template>

<style scoped lang="scss">
.palette {
    position: fixed;
    z-index: 30;
    background: var(--surface);
    color: var(--ink);
    border: 1px solid var(--edge);
    border-radius: 8px;
    box-shadow: 0 12px 40px rgb(0 0 0 / 45%);
    display: flex;
    flex-direction: column;
}
.search {
    top: 12vh;
    left: 50%;
    transform: translateX(-50%);
    width: min(560px, calc(100vw - 24px));
    max-height: 70vh;
}
.context {
    left: 50%;
    transform: translateX(-50%);
    bottom: var(--palette-bottom, 24px);
    width: min(1100px, calc(100vw - 24px));
}
header {
    display: flex;
    gap: 8px;
    align-items: center;
    padding: 10px;
    border-bottom: 1px solid var(--line);
    input {
        flex: 1;
    }
    .target {
        flex: 1;
        font-weight: 600;
    }
}
ul {
    list-style: none;
    margin: 0;
    padding: 6px;
    overflow: auto;
}
.context ul {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
}
button[data-command] {
    width: 100%;
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 2px 12px;
    text-align: left;
    padding: 6px 10px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: inherit;
    &.active,
    &:focus-visible {
        background: var(--raised);
        outline: 2px solid var(--accent);
    }
    &[aria-disabled="true"] {
        opacity: 0.5;
    }
}
.context button[data-command] {
    width: auto;
    grid-template-columns: auto;
}
.keys {
    color: var(--accent);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
}
.why {
    grid-column: 1 / -1;
    font-size: 0.85em;
    opacity: 0.8;
}
.why-line {
    margin: 0;
    padding: 0 12px 8px;
    font-size: 0.9em;
    opacity: 0.85;
}
.none {
    padding: 8px;
    opacity: 0.7;
}
</style>
