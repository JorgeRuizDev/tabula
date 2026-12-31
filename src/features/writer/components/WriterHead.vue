<script setup lang="ts">
/**
 * The head of the writer: write or listen, whether the draft is saved, where the cursor is,
 * the last message, undo and redo, the keys, and the menu of the draft.
 */
import { ref } from "vue";
import { type Action, actionById } from "../actions.ts";
import type { PlaceInfo } from "../cursor-state.ts";
import type { SaveState } from "../composables/useDraft.ts";

const props = defineProps<{
    listening: boolean;
    saveState: SaveState;
    saveLabel: string;
    info: PlaceInfo | null;
    selectionSize: number;
    /** The first digit of a fret, waiting for a second one */
    pendingText: string;
    message: { text: string; error: boolean };
    /** The draft is open: its actions show */
    ready: boolean;
    busy: boolean;
    undoLabel: string | null;
    redoLabel: string | null;
    unavailable: (item: Action) => string | null;
}>();
const emit = defineEmits<{
    mode: [listening: boolean];
    save: [];
    download: [];
    undo: [];
    redo: [];
    keys: [];
    run: [id: string];
}>();

const menuOpen = ref(false);
const can = (id: string) => !props.unavailable(actionById.get(id)!);

/** The menu closes when the focus goes out of it, not when it moves inside */
function focusOut(e: FocusEvent) {
    const next = e.relatedTarget as Node | null;
    if (next && !(e.currentTarget as HTMLElement).contains(next)) menuOpen.value = false;
}
</script>

<template>
    <div class="writer-head" role="toolbar" aria-label="Writing the score">
        <div class="mode" role="radiogroup" aria-label="Mode (M)">
            <button type="button" role="radio" :aria-checked="!listening" title="Write: clicks and keys write the score (M)" @click="emit('mode', false)">
                <font-awesome-icon icon="pen" /> Write
            </button>
            <button type="button" role="radio" :aria-checked="listening" title="Listen: click, drag and loop as in rehearsal (M)" @click="emit('mode', true)">
                <font-awesome-icon icon="headphones" /> Listen
            </button>
        </div>
        <div class="state" :class="saveState" role="status" aria-live="polite">
            <span>{{ saveLabel }}</span>
            <template v-if="saveState === 'failed'">
                <button type="button" class="btn btn-sm btn-warning" @click="emit('save')">Retry</button>
                <button type="button" class="btn btn-sm btn-outline-secondary" @click="emit('download')">Download a copy</button>
            </template>
        </div>
        <div class="status" v-if="info">
            <span>{{ info.track }}</span>
            <span>Bar <strong>{{ info.bar }}</strong>/{{ info.bars }} ({{ info.meter }}{{ info.bar === 1 && info.anacrusis ? ", pickup" : "" }})</span>
            <span>Beat <strong>{{ info.beat }}</strong>/{{ info.beats }}</span>
            <span v-if="info.strings">String <strong>{{ info.line }}</strong> ({{ info.stringName }})</span>
            <span>Voice {{ info.voice }}</span>
            <span>{{ info.figure }} · {{ info.content }}</span>
            <span v-if="selectionSize">{{ selectionSize }} selected</span>
            <span v-if="pendingText" class="pending">{{ pendingText }}</span>
        </div>
        <span class="message" :class="{ error: message.error }" role="status" aria-live="polite" :title="message.text">{{ message.text }}</span>
        <div class="actions" v-if="ready">
            <button type="button" class="btn btn-sm" :disabled="!undoLabel || busy" :title="`Undo ${undoLabel ?? ''} (Ctrl+Z)`" aria-label="Undo" @click="emit('undo')">
                <font-awesome-icon icon="rotate-left" />
            </button>
            <button type="button" class="btn btn-sm" :disabled="!redoLabel || busy" :title="`Redo ${redoLabel ?? ''} (Ctrl+Y)`" aria-label="Redo" @click="emit('redo')">
                <font-awesome-icon icon="rotate-right" />
            </button>
            <button type="button" class="btn btn-sm" title="Keys of the editor" aria-label="Keys of the editor" @click="emit('keys')"><font-awesome-icon icon="circle-question" /></button>
            <div class="menu" @focusout="focusOut">
                <button type="button" class="btn btn-sm btn-primary" :aria-expanded="menuOpen" aria-haspopup="menu" :disabled="busy" @click="menuOpen = !menuOpen">
                    Draft <font-awesome-icon icon="chevron-down" />
                </button>
                <ul v-if="menuOpen" class="menu-list" role="menu" @click="menuOpen = false" @keydown.escape.stop="menuOpen = false">
                    <li><button role="menuitem" type="button" @click="emit('download')">Download as .gp</button></li>
                    <li><button role="menuitem" type="button" :disabled="!can('apply')" @click="emit('run', 'apply')">Use as the score of this song…</button></li>
                    <li><button role="menuitem" type="button" :disabled="!can('applyCopy')" @click="emit('run', 'applyCopy')">Save as a new arrangement…</button></li>
                    <li><button role="menuitem" type="button" class="danger" :disabled="!can('discard')" @click="emit('run', 'discard')">Discard the draft…</button></li>
                </ul>
            </div>
        </div>
    </div>
</template>

<style scoped lang="scss">
.mode {
    display: inline-flex;
    border: 1px solid var(--edge);
    border-radius: 7px;
    overflow: hidden;
    button {
        display: inline-flex;
        gap: 6px;
        align-items: center;
        padding: 3px 10px;
        border: 0;
        background: none;
        color: var(--ink);
        font-weight: 600;
        font-size: 0.85rem;
        &[aria-checked="true"] {
            background: var(--ink);
            color: var(--surface);
        }
        & + button {
            border-left: 1px solid var(--edge);
        }
    }
}
.writer-head {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px 14px;
    padding: 6px 16px;
    font-size: 0.88rem;
}
.state {
    display: flex;
    gap: 6px;
    align-items: center;
    color: var(--muted);
    &.failed {
        color: #e5534b;
        font-weight: 600;
    }
}
.status {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 12px;
    color: var(--muted);
    strong {
        color: var(--ink);
    }
    .pending {
        color: var(--accent);
    }
}
/* It takes the room left and is cut, so a message never moves the bar or the score */
.message {
    flex: 1 1 0;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    text-align: right;
    color: var(--ink);
    &.error {
        color: #e5534b;
    }
}
.actions {
    display: flex;
    gap: 4px;
    align-items: center;
    .btn:not(.btn-primary) {
        color: var(--ink);
        border: 1px solid var(--line);
    }
}
.menu {
    position: relative;
    .menu-list {
        position: absolute;
        right: 0;
        top: calc(100% + 4px);
        z-index: 25;
        list-style: none;
        margin: 0;
        padding: 4px;
        min-width: 260px;
        background: var(--surface);
        border: 1px solid var(--edge);
        border-radius: 6px;
        box-shadow: 0 8px 24px rgb(0 0 0 / 35%);
        button {
            width: 100%;
            text-align: left;
            background: none;
            border: 0;
            border-radius: 4px;
            padding: 6px 10px;
            color: var(--ink);
            &:hover:not(:disabled),
            &:focus-visible {
                background: var(--raised);
            }
            &:disabled {
                opacity: 0.5;
            }
            &.danger {
                color: #e5534b;
            }
        }
    }
}
</style>
