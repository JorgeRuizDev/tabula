<script setup lang="ts">
import { computed } from "vue";
import ControlHelp from "./ControlHelp.vue";
import type { ButtonControl } from "./controls.ts";

const props = defineProps<{ control: ButtonControl; expanded: boolean }>();
const emit = defineEmits<{ activate: []; configure: [] }>();
const isToggle = computed(() => props.control.pressed !== undefined);
const configurable = computed(() => isToggle.value && !!props.control.panel);
/** The whole button opens its panel, with the same mark as the others */
const opensAbove = computed(() => props.control.key === "audio");
function contextMenu(event: MouseEvent) {
    if (!props.control.panel) return;
    event.preventDefault();
    emit("configure");
}
const action = computed(() => {
    const { pressed, label, reason, value } = props.control;
    if (reason) return reason;
    if (!isToggle.value) return value ? label + " · " + value : label;
    return (pressed ? "Turn off " : "Turn on ") + label.toLowerCase();
});
</script>

<template>
    <div class="control" :class="{ active: control.pressed, configurable }">
        <button
            v-if="configurable"
            class="configure"
            type="button"
            :class="{ expanded }"
            :aria-label="'Configure ' + control.label"
            :aria-expanded="expanded"
            @click="$emit('configure')"
            @contextmenu="contextMenu"
        ><span v-if="control.value" class="value">{{ control.value }}</span><i class="arrow" aria-hidden="true"></i></button>
        <button
            type="button"
            class="button"
            :class="{ active: control.pressed, disabled: control.reason, expanded, primary: control.command === 'play' }"
            :aria-label="control.label"
            :aria-pressed="control.pressed"
            :aria-expanded="!isToggle && control.panel ? expanded : undefined"
            :aria-disabled="control.reason ? true : undefined"
            :aria-description="[action, control.value, control.shortcut || 'No shortcut', configurable && 'Configure ' + control.label + ' · ' + (control.settingsKey || 'Right-click')].filter(Boolean).join(' · ')"
            @click="$emit('activate')"
            @contextmenu="contextMenu"
        >
            <span v-if="opensAbove" class="cap"><i class="arrow" aria-hidden="true"></i></span>
            <!-- Without an arrow: it has no settings, and pressing it is pressing the button -->
            <span v-else-if="isToggle && !configurable" class="cap value">{{ control.value || (control.pressed ? "On" : "Off") }}</span>
            <span class="top">
                <font-awesome-icon class="icon" :icon="control.icon" />
                <span v-if="control.value && !isToggle" class="value">{{ control.value }}</span>
                <i v-if="!isToggle && control.panel && !opensAbove" class="arrow" aria-hidden="true"></i>
            </span>
            <span class="caption">{{ control.caption || control.label }}</span>
        </button>
        <ControlHelp v-if="!expanded" :action="action" :detail="control.detail" :label="control.label" :shortcut="control.shortcut" :settings-key="control.settingsKey" :configurable="configurable" />
    </div>
</template>

<style scoped lang="scss">
@use "control";
</style>
