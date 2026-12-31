<script setup lang="ts">
/** A question of the writer (questions.ts): its fields, and OK to answer it */
import { onMounted, reactive, ref } from "vue";
import WriterModal from "./WriterModal.vue";
import type { Question } from "../questions.ts";

const props = defineProps<{ question: Question }>();
const emit = defineEmits<{
    close: [];
    answer: [values: Record<string, string>];
    /** Another action, from the buttons of a track */
    run: [id: string];
}>();

// The question keeps its first values: the dialog edits a copy
const fields = reactive(props.question.fields.map((field) => ({ ...field })));
const form = ref<HTMLFormElement>();

onMounted(() => form.value?.querySelector<HTMLElement>("input, select")?.focus());

function submit() {
    emit("answer", Object.fromEntries(fields.map((field) => [field.key, String(field.value).trim()])));
}
</script>

<template>
    <WriterModal @close="emit('close')">
        <form ref="form" class="confirm" role="dialog" aria-modal="true" :aria-label="question.title" @submit.prevent="submit">
            <h2>{{ question.title }}</h2>
            <p v-if="question.text">{{ question.text }}</p>
            <label v-for="field in fields" :key="field.key" class="field">
                <span>{{ field.label }}</span>
                <select v-if="field.type === 'select'" v-model="field.value" class="form-select">
                    <option v-for="option in field.options" :key="option.value" :value="option.value">{{ option.label }}</option>
                </select>
                <textarea v-else-if="field.type === 'textarea'" v-model="field.value" class="form-control" rows="6"></textarea>
                <input v-else v-model="field.value" class="form-control" :type="field.type" :inputmode="field.type === 'number' ? 'numeric' : undefined">
                <small v-if="field.hint">{{ field.hint }}</small>
            </label>
            <div class="buttons">
                <template v-if="question.trackActions">
                    <button type="button" class="btn btn-outline-secondary me-auto" @click="emit('run', 'addTrack')">Add a track…</button>
                    <button type="button" class="btn btn-outline-secondary" @click="emit('run', 'duplicateTrack')">Duplicate</button>
                    <button type="button" class="btn btn-outline-danger" @click="emit('run', 'deleteTrack')">Delete…</button>
                </template>
                <button type="button" class="btn btn-secondary" @click="emit('close')">Cancel</button>
                <button type="submit" class="btn btn-primary">OK</button>
            </div>
        </form>
    </WriterModal>
</template>
