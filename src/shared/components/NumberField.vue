<script lang="ts">
import { defineComponent } from "vue";

/**
 * Number input that hands over the value when it is confirmed, then shows what
 * was accepted. A plain `:value` is written again on every render of the page,
 * several times per bar while playing, and wipes out what is being typed.
 */
export default defineComponent({
    props: {
        value: { type: Number, required: true },
    },
    emits: { commit: (value: string) => typeof value === "string" },
    watch: {
        value: "show",
    },
    mounted() {
        this.show();
    },
    methods: {
        show() {
            (this.$el as HTMLInputElement).value = String(this.value);
        },
        commit() {
            const text = (this.$el as HTMLInputElement).value.trim();
            if (text !== "") {
                this.$emit("commit", text);
            }
            this.$nextTick(() => this.show());
        },
    },
});
</script>

<template>
    <input type="number" @change="commit" />
</template>
