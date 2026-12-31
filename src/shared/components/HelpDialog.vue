<script setup lang="ts">
import { ref } from "vue";

/** A question mark that opens what would be too much text next to the controls. `large` next to tabs. */
defineProps<{ title: string; large?: boolean }>();
const dialog = ref<HTMLDialogElement>();
</script>

<template>
    <button class="btn help" :class="{ large }" type="button" :aria-label="`Help with ${title}`" :title="`Help with ${title}`" @click="dialog!.showModal()">
        <font-awesome-icon icon="circle-question" />
    </button>
    <dialog ref="dialog" :aria-label="`Help with ${title}`" @keydown.stop @click.self="dialog!.close()">
        <header>
            <strong>{{ title }}</strong>
            <button type="button" class="btn-close" aria-label="Close help" @click="dialog!.close()"></button>
        </header>
        <slot />
    </dialog>
</template>

<style scoped>
.help {
    flex: none;
    padding: 2px 6px;
    color: var(--accent);
    font-size: 1.05rem;
}
.help.large {
    padding: 5px 9px;
    font-size: 1.15rem;
}
.help:hover {
    background: var(--raised);
    color: var(--ink);
}
dialog {
    width: 460px;
    max-width: calc(100vw - 24px);
    max-height: 85dvh;
    border: 1px solid var(--edge);
    border-radius: 8px;
    padding: 18px;
    background: var(--surface);
    color: var(--ink);
}
dialog::backdrop {
    background: rgb(0 0 0 / 65%);
}
header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding-bottom: 12px;
    margin-bottom: 14px;
    border-bottom: 1px solid var(--line);
}
dialog :slotted(p) {
    margin: 0 0 12px;
    color: var(--ink);
    font-size: .92rem;
    line-height: 1.5;
}
dialog :slotted(p:last-child) {
    margin-bottom: 0;
}
</style>
