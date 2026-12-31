<script setup lang="ts">
import ControlHelp from "./ControlHelp.vue";
import type { Command, ValueControl } from "./controls.ts";
import ValueInput from "./ValueInput.vue";

const props = defineProps<{ control: ValueControl; expanded: boolean }>();
const emit = defineEmits<{ command: [command: Command, value: number]; configure: [] }>();
function contextMenu(event: MouseEvent) {
    event.preventDefault();
    emit("configure");
}
const change = (command: Command, value: number) => !props.control.reason && emit("command", command, value);
</script>

<template>
    <div class="control value-control" :class="{ disabled: control.reason }" role="group" :aria-label="control.label" @contextmenu="contextMenu">
        <div class="steps">
            <button type="button" class="step" :aria-label="control.less" :disabled="!!control.reason" @click="change(control.step, -1)">−</button>
            <button type="button" class="configure" :class="{ expanded }" :aria-label="'Configure ' + control.label" :aria-expanded="expanded"
                @click="$emit('configure')"><i class="arrow" aria-hidden="true"></i></button>
            <button type="button" class="step" :aria-label="control.more" :disabled="!!control.reason" @click="change(control.step, 1)">+</button>
        </div>
        <div class="fields">
            <div class="top">
                <label v-for="field in control.fields" :key="field.command">
                    <ValueInput :id="field.command" :aria-label="field.label" :aria-description="control.reason" :disabled="!!control.reason" :value="field.value" :min="field.min" :max="field.max"
                        @commit="change(field.command, $event)" />
                    <span v-if="field.unit" aria-hidden="true">{{ field.unit }}</span>
                </label>
            </div>
            <span class="caption" aria-hidden="true">{{ control.label }}</span>
        </div>
        <ControlHelp v-if="!expanded" :action="control.reason || 'Write the ' + control.label.toLowerCase()" :label="control.label" :shortcut="control.shortcut" :settings-key="control.settingsKey"
            configurable />
    </div>
</template>

<style scoped lang="scss">
@use "control";

.steps {
    display: flex;
    flex: none;
    height: var(--tab-height);
    gap: 1px;

    .configure {
        height: 100%;
    }
}

.fields {
    display: flex;
    flex: 1;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 3px;
    padding: 0 7px;

    label {
        display: flex;
        align-items: center;
        gap: 5px;
        font-size: .85rem;
        white-space: nowrap;
    }
    input {
        width: 40px;
        height: 24px;
        padding: 0;
        border: 0;
        border-bottom: 1px solid var(--muted);
        border-radius: 0;
        background: transparent;
        color: var(--ink);
        font-size: 1.05rem;
        font-weight: 700;
        text-align: center;

        &:focus {
            outline: 0;
            border-bottom: 2px solid var(--accent);
            background: var(--raised);
        }
    }
    #bpm {
        width: 46px;
    }
}

.step {
    flex: 1;
    min-width: 28px;
    padding: 0;
    line-height: 1;
    border: 0;
    background: var(--raised);
    color: var(--ink);
    font-size: 1.15rem;

    &:hover:not(:disabled) {
        background: var(--edge);
    }
}

.disabled .fields,
.step:disabled {
    color: var(--muted);
    input {
        color: var(--muted);
    }
}
</style>
