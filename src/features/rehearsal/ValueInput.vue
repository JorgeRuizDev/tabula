<script setup lang="ts">
import { onMounted, ref, watch } from "vue";

/** A number typed on the bar. It is not touched while it is being written, and a wrong one goes back to the last one. */
const props = defineProps<{ value: string; min: number; max: number }>();
const emit = defineEmits<{ commit: [value: number] }>();
const input = ref<HTMLInputElement>();

function show() {
    input.value!.value = props.value;
}

function commit() {
    const text = input.value!.value.trim().replace(",", ".");
    const number = Number(text);
    if (text !== "" && Number.isFinite(number) && number >= props.min && number <= props.max && text !== props.value) {
        emit("commit", number);
    }
}

function leave() {
    commit();
    // The value may come back rounded, or not change at all
    setTimeout(() => input.value && document.activeElement !== input.value && show());
}

function discard() {
    show();
    input.value!.blur();
}

watch(() => props.value, () => {
    if (document.activeElement !== input.value) show();
});
onMounted(show);
</script>

<template>
    <input ref="input" type="text" inputmode="decimal" autocomplete="off" @focus="input!.select()" @blur="leave" @keydown.esc.stop.prevent="discard" />
</template>
