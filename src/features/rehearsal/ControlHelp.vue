<script setup lang="ts">
import { clamp } from "@/shared/math.ts";
import { onBeforeUnmount, onMounted, ref } from "vue";
import { freeSpace } from "./free-space.ts";

/** What a control does and its keys. The same is in its description for screen readers. */
defineProps<{ action: string; detail?: string; label: string; shortcut?: string; settingsKey?: string; configurable: boolean }>();

const help = ref<HTMLElement>();

/** Over its control, moved to the side only as much as the window and the corner ask for */
function place() {
    const box = help.value;
    if (!box?.offsetWidth) return;
    const control = box.parentElement!.getBoundingClientRect();
    const { min, max, lift } = freeSpace(box.offsetWidth);
    const left = clamp(control.left + control.width / 2 - box.offsetWidth / 2, min, max - box.offsetWidth);
    box.style.left = `${left - control.left}px`;
    box.style.setProperty("--lift", `${lift}px`);
}
// Being shown is also a change of size
const size = new ResizeObserver(place);
onMounted(() => size.observe(help.value!));
onBeforeUnmount(() => size.disconnect());
</script>

<template>
    <div ref="help" class="help" aria-hidden="true">
        <div>{{ action }} <kbd>{{ shortcut || "No shortcut" }}</kbd></div>
        <div v-if="detail"><span>{{ detail }}</span></div>
        <div v-if="configurable">Configure {{ label }} <kbd>{{ settingsKey || "Right-click" }}</kbd></div>
    </div>
</template>

<style scoped lang="scss">
.help {
    display: none;
    position: absolute;
    bottom: calc(100% + var(--help-gap, 8px) + var(--lift, 0px));
    left: 0;
    width: max-content;
    max-width: min(280px, 85vw);
    padding: 10px 12px;
    background: var(--raised);
    border: 1px solid var(--edge);
    border-radius: 3px;
    pointer-events: none;
    font-size: .82rem;
    line-height: 1.35;
    color: var(--ink);
    z-index: 2;

    div {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
    }
    div + div {
        margin-top: 6px;
    }
    kbd {
        white-space: nowrap;
        color: var(--accent);
        background: var(--surface);
    }
}
</style>
