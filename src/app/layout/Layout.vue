<!-- The frame of every page: the page itself, the drop zone for files, the tuner, the notices and the new version -->
<script setup lang="ts">
import { Notifications } from "@kyvg/vue3-notification";
import { computed, defineAsyncComponent } from "vue";
import { useRoute } from "vue-router";
import TabDropZone from "../../features/library/components/TabDropZone.vue";
import { tuner } from "../../features/tuner/state.ts";
import UpdatePrompt from "./UpdatePrompt.vue";

const Tuner = defineAsyncComponent(() => import("../../features/tuner/Tuner.vue"));
const route = useRoute();

/** The player stays when only the readable part of its address changes: the name of the song */
const pageKey = computed(() => {
    if (route.name === "editor") return route.path;
    if (route.name === "tab") return route.fullPath.replace(route.path, `/tab/${route.params.id}`);
    return route.fullPath;
});
const isPlayer = computed(() => route.path.startsWith("/tab/"));
const version = __APP_VERSION__;
</script>

<template>
    <RouterView :key="pageKey" />
    <footer v-if="!route.meta.hideFooter">Tabula <span class="version">{{ version }}</span></footer>
    <TabDropZone />
    <Tuner v-if="tuner.isOpen" />
    <UpdatePrompt />
    <!-- In the player the rehearsal bar is at the bottom, and nothing covers it -->
    <Notifications :position="isPlayer ? 'top center' : 'bottom right'" />
</template>

<style lang="scss" scoped>
footer {
    margin: 3rem 0;
    color: var(--muted);
    font-size: 0.9rem;
    text-align: center;
    opacity: 0.8;
}
</style>
