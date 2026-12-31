<script setup lang="ts">
/**
 * The frame of the writer's dialogs: a shade over the page that closes them with Escape or a
 * click outside. The keys stay in the dialog: the writer and rehearsal do not get them.
 */
import { onMounted, ref } from "vue";

const emit = defineEmits<{ close: [] }>();
const shade = ref<HTMLElement>();

// The focus goes into the dialog, so that its keys, Escape first, reach it. A dialog may then
// move it to the field it asks for.
onMounted(() => {
    if (shade.value?.contains(document.activeElement)) return;
    shade.value?.querySelector<HTMLElement>("[autofocus], input, select, textarea, button")?.focus();
});

function onKey(e: KeyboardEvent) {
    if (e.key === "Escape") emit("close");
}
</script>

<template>
    <div ref="shade" class="modal-shade writer-modal" @keydown.stop="onKey" @click.self="emit('close')">
        <slot />
    </div>
</template>

<style lang="scss">
// Not scoped: the dialogs inside are the slot of the frame
.writer-modal {
    position: fixed;
    inset: 0;
    z-index: 1050;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgb(0 0 0 / 55%);

    .confirm {
        display: flex;
        flex-direction: column;
        gap: 10px;
        width: min(520px, calc(100vw - 24px));
        max-height: 85dvh;
        overflow: auto;
        padding: 18px;
        border: 1px solid var(--edge);
        border-radius: 8px;
        background: var(--surface);
        color: var(--ink);
    }
    h2 {
        margin: 0;
        font-size: 1.15rem;
    }
    p {
        margin: 0;
    }
    .field {
        display: flex;
        flex-direction: column;
        gap: 4px;
        small {
            color: var(--muted);
        }
    }
    .warn-text {
        color: #d9a441;
    }
    .buttons {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        justify-content: flex-end;
    }
}
</style>
