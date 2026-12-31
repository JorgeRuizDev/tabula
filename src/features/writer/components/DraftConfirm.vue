<script setup lang="ts">
/** Before the draft replaces the score of the song, becomes a new arrangement or is discarded */
import WriterModal from "./WriterModal.vue";

defineProps<{
    action: "apply" | "applyCopy" | "discard";
    /** The earlier file the draft was made on, when the song has another one now */
    earlierFile: string;
}>();
const emit = defineEmits<{
    close: [];
    discard: [];
    apply: [copy: boolean];
    downloadOriginal: [];
}>();
</script>

<template>
    <WriterModal @close="emit('close')">
        <div class="confirm" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title">
            <template v-if="action === 'discard'">
                <h2 id="confirm-title">Discard the draft?</h2>
                <p>Every change of this draft is lost. The score file of the song stays as it is.</p>
                <div class="buttons">
                    <button type="button" class="btn btn-secondary" autofocus @click="emit('close')">Keep the draft</button>
                    <button type="button" class="btn btn-danger" @click="emit('discard')">Discard</button>
                </div>
            </template>
            <template v-else-if="action === 'apply'">
                <h2 id="confirm-title">Use the draft as the score of this song?</h2>
                <p>The song will have a new Guitar Pro file made from the draft. Cues and strumming patterns follow the bars that did not change.</p>
                <p class="warn-text">
                    The new file is written by alphaTab: sounds, mixer settings and styles of the original file may be lost. This song does not keep its earlier file yet: download it
                    first to keep it.
                </p>
                <p v-if="earlierFile" class="warn-text">This draft started from an earlier file ({{ earlierFile }}). Its changes replace the file the song has now.</p>
                <div class="buttons">
                    <button type="button" class="btn btn-outline-secondary me-auto" @click="emit('downloadOriginal')">Download the current file</button>
                    <button type="button" class="btn btn-secondary" autofocus @click="emit('close')">Cancel</button>
                    <button type="button" class="btn btn-primary" @click="emit('apply', false)">Use as the score</button>
                </div>
            </template>
            <template v-else>
                <h2 id="confirm-title">Save the draft as a new arrangement?</h2>
                <p>A copy of this song is made with the draft as its score. This song keeps its file.</p>
                <p class="warn-text">The new file is written by alphaTab: sounds, mixer settings and styles of the original file may be lost.</p>
                <p v-if="earlierFile" class="warn-text">This draft started from an earlier file ({{ earlierFile }}). Its changes replace the file the song has now.</p>
                <div class="buttons">
                    <button type="button" class="btn btn-secondary" autofocus @click="emit('close')">Cancel</button>
                    <button type="button" class="btn btn-primary" @click="emit('apply', true)">Save as new</button>
                </div>
            </template>
        </div>
    </WriterModal>
</template>
