<script setup lang="ts">
/** A scale diagram over a beat: its root, its scale and the fret where it starts */
import { computed, onMounted, reactive, ref } from "vue";
import * as chords from "../chords.ts";
import FretDiagram from "./FretDiagram.vue";
import WriterModal from "./WriterModal.vue";

const props = defineProps<{
    mark: chords.ScaleMark;
    /** Open notes from the lowest string */
    tuning: number[];
}>();
const emit = defineEmits<{
    close: [];
    /** null takes the diagram out */
    save: [mark: chords.ScaleMark | null];
}>();

const mark = reactive({ ...props.mark });
const first = ref<HTMLSelectElement>();
// The number fields may give text while they are typed in
const chosen = computed<chords.ScaleMark>(() => ({ root: Number(mark.root), scale: mark.scale, position: Number(mark.position) }));

onMounted(() => first.value?.focus());
</script>

<template>
    <WriterModal @close="emit('close')">
        <form class="confirm scale-dialog" role="dialog" aria-modal="true" aria-label="Scale diagram" @submit.prevent="emit('save', chosen)">
            <h2>Scale diagram</h2>
            <p>It is written over the beat, so it stays in the Guitar Pro file as a text.</p>
            <div class="scale-fields">
                <label class="field"><span>Root</span>
                    <select ref="first" v-model.number="mark.root" class="form-select">
                        <option v-for="(name, i) in chords.NOTE_NAMES" :key="name" :value="i">{{ name }}</option>
                    </select>
                </label>
                <label class="field"><span>Scale</span>
                    <select v-model="mark.scale" class="form-select">
                        <option v-for="(item, key) in chords.SCALES" :key="key" :value="key">{{ item.label }}</option>
                    </select>
                </label>
                <label class="field"><span>From fret</span>
                    <input v-model.number="mark.position" class="form-control" type="number" min="0" max="20">
                </label>
            </div>
            <FretDiagram class="preview" :strings="tuning.length" :from="chosen.position" :dots="chords.scaleDots(chosen, tuning)" label="Preview" />
            <div class="buttons">
                <button type="button" class="btn btn-outline-danger me-auto" @click="emit('save', null)">Remove</button>
                <button type="button" class="btn btn-secondary" @click="emit('close')">Cancel</button>
                <button type="submit" class="btn btn-primary">OK</button>
            </div>
        </form>
    </WriterModal>
</template>

<style scoped lang="scss">
.scale-fields {
    display: flex;
    gap: 10px;
    > * {
        flex: 1;
    }
}
.preview {
    align-self: center;
    margin: 20px 0;
    transform: scale(1.6);
}
</style>
