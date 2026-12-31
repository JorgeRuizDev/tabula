<script setup lang="ts">
import { FontAwesomeIcon } from "../../../app/icon.ts";

/**
 * Over the score, what the musician must know of its file (R71): that it is an earlier state opened to
 * listen to it, or that it was just replaced and can be undone.
 */
defineProps<{
    /** When the earlier state that is open was saved */
    listening?: string;
    /** The score was just replaced */
    replaced?: boolean;
    busy?: boolean;
}>();
const emit = defineEmits<{ back: []; undo: []; dismiss: [] }>();
</script>

<template>
    <div v-if="listening" class="state-notice alert alert-warning" role="status">
        <span>You are listening to the score as it was on {{ listening }}. Nothing you change here is saved.</span>
        <button type="button" class="btn btn-sm btn-primary" @click="emit('back')">Back to the current one</button>
    </div>
    <div v-else-if="replaced" class="state-notice alert alert-info" role="status">
        <span>Score replaced. The previous one is in File history.</span>
        <button type="button" class="btn btn-sm btn-primary" :disabled="busy" @click="emit('undo')">Undo</button>
        <button type="button" class="btn btn-sm btn-secondary" aria-label="Close" @click="emit('dismiss')"><FontAwesomeIcon icon="xmark" /></button>
    </div>
</template>

<style scoped lang="scss">
.state-notice {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 14px;
    margin: 0 var(--gutter) 12px;
    padding: 8px 14px;

    span {
        flex: 1 1 280px;
    }
}
</style>
