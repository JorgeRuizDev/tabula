<script lang="ts">
import { defineComponent } from "vue";

/** Text input that hands over what was typed when it is confirmed. As in NumberField, a render of the page does not wipe it out. */
export default defineComponent({
    props: {
        value: { type: String, required: true },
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
            (this.$el as HTMLInputElement).value = this.value;
        },
        commit() {
            this.$emit("commit", (this.$el as HTMLInputElement).value.trim());
            // Also when it was not accepted
            this.$nextTick(() => this.show());
        },
    },
});
</script>

<template>
    <input type="text" @change="commit" />
</template>
