<script setup lang="ts">
/**
 * The favorite buttons, in a column on the left (the right side may have the video). A button
 * comes here with a right click or by dragging it, and leaves when it is dragged away.
 */
import { type Action, actionById } from "../actions.ts";
import ToolIcon from "./ToolIcon.vue";
import type { ToolButton } from "../toolbar.ts";
import type { WriterTools } from "../composables/useWriterTools.ts";

const props = defineProps<{
    tools: WriterTools;
    listening: boolean;
    pressed: Record<string, boolean>;
    unavailable: (item: Action) => string | null;
}>();

const whyNot = (button: ToolButton) => props.unavailable(actionById.get(button.action)!);

function choose(id: string, on: boolean) {
    props.tools.setFavorite(id, on);
    props.tools.closeMenu();
}
</script>

<template>
    <nav class="favorites" :class="{ target: !!tools.dragging, off: listening }" aria-label="Favorite buttons" :inert="listening" @mousedown="tools.keepFocus"
        @dragover="tools.dragOver" @dragleave="tools.dropAt = null" @drop="tools.drop">
        <span class="fav-title" title="Favorites: right click a button, or drag it here"><font-awesome-icon icon="star" /></span>
        <template v-for="(button, index) in tools.favoriteButtons" :key="button.action">
            <span v-if="tools.dropAt === index" class="drop-mark"></span>
            <button type="button" class="tb fav" :class="{ unavailable: !!whyNot(button) }" :aria-pressed="button.action in pressed ? pressed[button.action] : undefined"
                :aria-label="actionById.get(button.action)?.label" :title="tools.title(button)" draggable="true" @dragstart="tools.dragStart($event, button.action, true)"
                @dragend="tools.dragEnd" @contextmenu="tools.openMenu($event, button.action)" @click="tools.click($event, button.action)">
                <ToolIcon :button="button" />
            </button>
        </template>
        <span v-if="tools.dropAt === tools.favoriteButtons.length" class="drop-mark"></span>
        <span v-if="!tools.favoriteButtons.length" class="fav-hint">Right click or drag a button here</span>
    </nav>
    <div v-if="tools.menu" class="favorite-menu" role="menu" :style="{ left: `${tools.menu.x}px`, top: `${tools.menu.y}px` }" @keydown.esc.stop="tools.closeMenu()">
        <button v-if="!tools.favorites.includes(tools.menu.id)" type="button" role="menuitem" @click="choose(tools.menu.id, true)">
            <font-awesome-icon icon="star" /> Add to favorites
        </button>
        <button v-else type="button" role="menuitem" @click="choose(tools.menu.id, false)">
            <font-awesome-icon :icon="['far', 'star']" /> Take out of favorites
        </button>
    </div>
</template>

<style scoped lang="scss">
@use "../styles/tool-button" as *;

.favorites {
    position: fixed;
    top: calc(var(--writer-top, 0px) + 8px);
    left: 6px;
    z-index: 16;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    width: 46px;
    max-height: calc(100dvh - var(--writer-top, 0px) - var(--bar-height, 0px) - 24px);
    padding: 6px 3px;
    overflow-y: auto;
    scrollbar-width: none;
    border: 1px solid var(--edge);
    border-radius: 10px;
    background: var(--surface);
    box-shadow: 0 2px 10px rgb(0 0 0 / 12%);
    &.target {
        border-color: var(--accent);
        border-style: dashed;
    }
    &.off {
        opacity: 0.35;
        pointer-events: none;
    }
}
.fav-title {
    padding-bottom: 2px;
    color: var(--muted, #888);
    font-size: 0.75rem;
}
.tb {
    @include tool-button;
}
.fav {
    justify-content: center;
    width: 38px;
    padding: 0;
}
.fav-hint {
    padding: 6px 0;
    color: var(--muted, #888);
    font-size: 0.72rem;
    writing-mode: vertical-rl;
}
.drop-mark {
    flex: none;
    width: 30px;
    height: 3px;
    border-radius: 2px;
    background: var(--accent);
}
.favorite-menu {
    position: fixed;
    z-index: 1040;
    padding: 4px;
    border: 1px solid var(--edge);
    border-radius: 8px;
    background: var(--raised);
    box-shadow: 0 4px 14px rgb(0 0 0 / 20%);
    button {
        display: flex;
        align-items: center;
        gap: 8px;
        width: 100%;
        padding: 6px 12px;
        border: 0;
        border-radius: 6px;
        background: none;
        color: var(--ink);
        font-size: 0.85rem;
        white-space: nowrap;
        &:hover,
        &:focus-visible {
            background: var(--surface);
        }
    }
}
</style>
