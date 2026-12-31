<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { importFormats } from "../formats.ts";

/** Drop a tab file anywhere in the window to add it to the library and open it. */
const route = useRoute();
const router = useRouter();
const isDragging = ref(false);
const isImporting = ref(false);

// The edit pages have their own drop areas, to replace the tab or add audio
function accepts(e: DragEvent): boolean {
    return !route.path.includes("/edit/") && !!e.dataTransfer?.types.includes("Files");
}

function onDragOver(e: DragEvent) {
    if (!accepts(e)) {
        return;
    }
    // Without this the browser opens the file itself
    e.preventDefault();
    e.stopPropagation();
    isDragging.value = true;
}

function onDragLeave(e: DragEvent) {
    // Moving between elements also fires it. Only leaving the window has no target.
    if (!e.relatedTarget) {
        isDragging.value = false;
    }
}

async function onDrop(e: DragEvent) {
    isDragging.value = false;
    if (!accepts(e)) {
        return;
    }
    e.preventDefault();
    e.stopPropagation();

    const files = [...e.dataTransfer!.files];
    if (files.length === 0 || isImporting.value) {
        return;
    }

    isImporting.value = true;
    try {
        // The importer, with the whole schema of a song, loads only when something is dropped
        const { importTabs } = await import("../import-tab.ts");
        const id = await importTabs(files);
        if (id) {
            await router.push(`/tab/${id}`);
        }
    } finally {
        isImporting.value = false;
    }
}

// Capture, to go before the drop area of the New Tab page
onMounted(() => {
    window.addEventListener("dragover", onDragOver, true);
    window.addEventListener("dragleave", onDragLeave, true);
    window.addEventListener("drop", onDrop, true);
});
onBeforeUnmount(() => {
    window.removeEventListener("dragover", onDragOver, true);
    window.removeEventListener("dragleave", onDragLeave, true);
    window.removeEventListener("drop", onDrop, true);
});
</script>

<template>
    <div v-if="isDragging" class="tab-drop-zone" role="status">
        <div class="message">
            <div class="fs-3">Drop to review the tab</div>
            <div>{{ importFormats }}</div>
        </div>
    </div>
</template>

<style lang="scss" scoped>
.tab-drop-zone {
    position: fixed;
    inset: 0;
    z-index: 2000;
    padding: 20px;
    background-color: color-mix(in srgb, var(--canvas) 92%, transparent);
    color: var(--ink);
    // The page below keeps getting the drag events
    pointer-events: none;
}

.message {
    height: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    border: 2px dashed var(--accent);
    border-radius: 6px;
    color: var(--accent);
}
</style>
