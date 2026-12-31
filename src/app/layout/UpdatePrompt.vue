<!-- Says that a new version is ready. It waits for the musician: reloading would stop the song. -->
<script setup lang="ts">
import { ref } from "vue";
import { update } from "../pwa.ts";

const later = ref(false);
</script>

<template>
    <div v-if="update.ready && !later" class="update" role="status">
        <span>A new version of Tabula is ready.</span>
        <button class="btn btn-sm btn-primary" @click="update.install()">Reload</button>
        <button class="btn btn-sm btn-link" @click="later = true">Later</button>
    </div>
</template>

<style scoped lang="scss">
@use "../../shared/styles/vars.scss" as *;

.update {
    position: fixed;
    left: 50%;
    bottom: 16px;
    z-index: 1080;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 8px 8px 16px;
    border-radius: 6px;
    background: $surface-dark;
    color: #fff;
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.3);
    transform: translateX(-50%);
    white-space: nowrap;

    .btn-link {
        color: #fff;
    }
}
</style>
