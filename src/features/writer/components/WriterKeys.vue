<script setup lang="ts">
/** The keys of the writer, grouped as help.ts groups them */
import WriterModal from "./WriterModal.vue";
import type { HelpGroup } from "../help.ts";

defineProps<{ groups: HelpGroup[] }>();
const emit = defineEmits<{ close: [] }>();
</script>

<template>
    <WriterModal @close="emit('close')">
        <div class="confirm keys" role="dialog" aria-modal="true" aria-label="Keys of the editor">
            <header>
                <h2>Keys of the editor</h2>
                <button type="button" class="btn-close" aria-label="Close" autofocus @click="emit('close')"></button>
            </header>
            <p>
                Click a string of a beat or move with the arrows, then type the fret. Two digits in a row on the same cell make a fret of 10 or more. Space plays from the cursor with the
                count-in, speed and loop of rehearsal. Ctrl+K finds any action, Shift+Enter shows those for the cursor.
            </p>
            <section v-for="group in groups" :key="group.name">
                <h3>{{ group.name }}</h3>
                <dl>
                    <template v-for="item in group.items" :key="item.label">
                        <dt>{{ item.keys }}</dt>
                        <dd>{{ item.label }}</dd>
                    </template>
                </dl>
            </section>
        </div>
    </WriterModal>
</template>

<style scoped lang="scss">
.keys {
    width: min(760px, calc(100vw - 24px));
}
header {
    display: flex;
    justify-content: space-between;
    align-items: center;
}
h3 {
    margin-top: 8px;
    font-size: 1rem;
}
dl {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 4px 14px;
    margin: 0;
}
dt {
    color: var(--accent);
    font-weight: 600;
    white-space: nowrap;
}
dd {
    margin: 0;
}
</style>
