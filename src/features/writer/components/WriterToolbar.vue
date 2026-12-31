<script setup lang="ts">
/**
 * The writing bar, under the head of the writer: switches for its rows, the voice, hearing the
 * notes and the + and − keys, then a row of buttons for each group of actions shown.
 */
import { type Action, actionById } from "../actions.ts";
import { TOOL_ROWS, type ToolButton } from "../toolbar.ts";
import ToolIcon from "./ToolIcon.vue";
import type { WriterTools } from "../composables/useWriterTools.ts";

const props = defineProps<{
    tools: WriterTools;
    /** Listening, the bar stays where it is but cannot be used */
    listening: boolean;
    /** Which buttons are on at the cursor */
    pressed: Record<string, boolean>;
    /** Why an action cannot run now, null when it can */
    unavailable: (item: Action) => string | null;
    voice: number;
    /** The time signature at the cursor, shown on its button */
    meter: string;
    hear: boolean;
    invertDuration: boolean;
}>();
const emit = defineEmits<{
    voice: [voice: number];
    hear: [on: boolean];
    invert: [on: boolean];
    run: [id: string];
}>();

const whyNot = (button: ToolButton) => props.unavailable(actionById.get(button.action)!);
const fullTitle = (button: ToolButton) => {
    const why = whyNot(button);
    return props.tools.title(button) + (why ? ` · ${why}` : "");
};
const shownRows = () => TOOL_ROWS.filter((row) => props.tools.shownRows.includes(row.id));
</script>

<template>
    <div class="note-bar" :class="{ off: listening, 'icons-only': !tools.showLabels }" role="toolbar" aria-label="Writing" :aria-disabled="listening" :inert="listening"
        @mousedown="tools.keepFocus">
        <div class="row-switch">
            <div class="chips" role="group" aria-label="Rows shown">
                <button v-for="row in TOOL_ROWS" :key="row.id" type="button" class="chip" :aria-pressed="tools.shownRows.includes(row.id)" :title="`Show or hide the ${row.label} row`"
                    @click="tools.toggleRow(row.id)">{{ row.label }}</button>
            </div>
            <div class="tools-end">
                <button type="button" class="tb" :aria-pressed="tools.showLabels" title="Show the names beside the icons" @click="tools.setLabels(!tools.showLabels)">
                    Aa <span class="tx">Names</span>
                </button>
                <div class="voices" role="group" aria-label="Voice">
                    <span class="row-name">Voice</span>
                    <button v-for="v in 4" :key="v" type="button" class="tb voice" :aria-pressed="voice === v - 1" :title="`Voice ${v} (Ctrl+Alt+${v})`" @click="emit('voice', v - 1)">
                        {{ v }}
                    </button>
                </div>
                <button type="button" class="tb" :aria-pressed="hear" :title="hear ? 'The notes sound while writing' : 'The notes are silent while writing'"
                    aria-label="Hear the notes while writing" @click="emit('hear', !hear)">
                    <font-awesome-icon icon="headphones" />
                </button>
                <button type="button" class="tb" :title="`Invert + and − (now + is ${invertDuration ? 'shorter' : 'longer'})`" @click="emit('invert', !invertDuration)">+/−</button>
                <button type="button" class="tb" title="Track: add, change or delete" @click="emit('run', 'trackSettings')">
                    <font-awesome-icon icon="guitar" /> <span class="tx">Track</span>
                </button>
                <button type="button" class="tb" title="Search every action (Ctrl+K)" @click="emit('run', 'commands')">
                    <font-awesome-icon icon="magnifying-glass" /> <span class="tx">All</span>
                </button>
            </div>
        </div>
        <div v-for="row in shownRows()" :key="row.id" class="tool-row" role="group" :aria-label="row.label">
            <span class="row-name">{{ row.label }}</span>
            <button v-for="button in row.buttons" :key="button.action" type="button" class="tb" :class="{ unavailable: !!whyNot(button) }"
                :aria-pressed="button.action in pressed ? pressed[button.action] : undefined" :aria-label="actionById.get(button.action)?.label" :title="fullTitle(button)"
                draggable="true" @dragstart="tools.dragStart($event, button.action)" @dragend="tools.dragEnd" @contextmenu="tools.openMenu($event, button.action)"
                @click="tools.click($event, button.action)">
                <ToolIcon :button="button" />
                <span v-if="button.text && button.text !== button.icon" class="tx">{{ button.action === "timeSignature" && meter ? meter : button.text }}</span>
            </button>
        </div>
    </div>
</template>

<style scoped lang="scss">
@use "../styles/tool-button" as *;

.note-bar {
    display: flex;
    flex-direction: column;
    gap: 2px;
    /* With many rows shown, the bar scrolls by itself and the score stays in view */
    max-height: 40dvh;
    padding: 2px 16px 6px;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    border-top: 1px solid var(--line);
    /* Listening, it stays where it is, so that the score does not move */
    &.off {
        opacity: 0.35;
        pointer-events: none;
    }
    &.icons-only .tool-row .tx {
        display: none;
    }
}
.row-switch {
    position: sticky;
    top: 0;
    z-index: 1;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 4px 12px;
    padding: 2px 0;
    background: var(--surface);
}
.chips,
.tools-end,
.voices {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px;
}
.tools-end {
    gap: 2px 6px;
}
.chip {
    padding: 2px 10px;
    border: 1px solid var(--edge);
    border-radius: 999px;
    background: none;
    color: var(--ink);
    font-size: 0.8rem;
    font-weight: 600;
    &[aria-pressed="true"] {
        border-color: var(--ink);
        background: var(--ink);
        color: var(--surface);
    }
}
/* A row of one group: what does not fit goes on in the next line, so every button stays in view */
.tool-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px;
    padding-top: 3px;
    border-top: 1px dashed var(--line);
}
.row-name {
    flex: none;
    width: 86px;
    color: var(--muted, #888);
    font-size: 0.72rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
}
.voices .row-name {
    width: auto;
    margin-right: 4px;
}
.tb {
    @include tool-button;
}
</style>
