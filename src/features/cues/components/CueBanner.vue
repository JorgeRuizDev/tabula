<script lang="ts">
import { defineComponent, type PropType } from "vue";
import type { ShownCue } from "../cue-player.ts";

/** What the cues say, while they are due. */
export default defineComponent({
    props: {
        cues: { type: Array as PropType<ShownCue[]>, required: true },
        tracks: { type: Array as PropType<{ id: number; name: string }[]>, required: true },
        /** Without it, only the cues that should have sounded and could not */
        visible: { type: Boolean, required: true },
    },
    computed: {
        items(): ShownCue[] {
            return this.visible ? this.cues : this.cues.filter((item) => item.isFallback);
        },
    },
    methods: {
        nameOf(track: number | undefined): string {
            return this.tracks.find(({ id }) => id === track)?.name ?? "";
        },
    },
});
</script>

<template>
    <div class="cue-banner" :class="{ empty: !items.length }" role="status" aria-label="Cues" v-if="visible || items.length">
        <div class="cue" v-for="{ key, cue } in items" :key="key">
            <strong>{{ cue.label }}</strong>
            <span v-if="nameOf(cue.track)">{{ nameOf(cue.track) }}</span>
        </div>
        <span class="hint" v-if="!items.length">Cues</span>
    </div>
</template>

<style scoped lang="scss">
.cue-banner {
    position: fixed;
    top: 12px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 1002;
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 6px 22px;
    max-width: min(760px, calc(100vw - 30px));
    padding: 10px 22px;
    border: 1px solid #d9a441;
    border-radius: 6px;
    background-color: rgba(50, 57, 62, 0.95);
    color: white;
    font-size: 1.4rem;
    pointer-events: none;

    &.empty {
        border-color: transparent;
        opacity: 0.6;
        padding: 4px 14px;
        font-size: 0.85rem;
    }
}

.cue span {
    margin-left: 10px;
    font-size: 0.9rem;
    color: #c9ced2;
}
</style>
