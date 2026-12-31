<script setup lang="ts">
// Preferences of this browser, saved as they change. Each field is a row of the list below.
import { ref, watch } from "vue";
import StorageSettings from "../features/library/components/StorageSettings.vue";
import { applyTheme, generalError, getSetting, successMessage } from "./app.ts";
import { ScrollMode, type Setting, SettingSchema } from "./settings.ts";

type Key = keyof Setting;
interface Field {
    key: Key;
    label: string;
    options: [value: Setting[Key], text: string][];
    /** Why it can not be changed now, if it can not */
    lockedBy?: (setting: Setting) => string | false;
}

const yesNo: Field["options"] = [[true, "Yes"], [false, "No"]];
/** The horizontal tab is one line that scrolls smoothly */
const horizontal = (setting: Setting) => setting.scoreStyle === "horizontal-tab";

const sections: { title: string; fields: Field[] }[] = [
    {
        title: "Tab Player",
        fields: [
            { key: "scoreStyle", label: "Style", options: [["tab", "Tab"], ["score", "Score"], ["score-tab", "Tab + Score"], ["horizontal-tab", "Horizontal Tab"]] },
            { key: "scoreColor", label: "Paper of the Tabs and Pages", options: [["light", "Light"], ["dark", "Dark"]] },
            { key: "preferredInstrument", label: "Preferred Instrument", options: [["none", "None"], ["bass", "Bass"], ["guitar", "Guitar"]] },
            { key: "scale", label: "Tab/Score Display Scale", options: [0.8, 1, 1.1, 1.2, 1.3, 1.4, 1.5, 2, 3].map((scale) => [scale, `${Math.round(scale * 100)}%`]) },
            {
                key: "barsPerRow",
                label: "Bars per Line",
                options: [[0, "As many as fit"], ...Array.from({ length: 8 }, (_, i): [number, string] => [i + 1, String(i + 1)])],
                lockedBy: (setting) => horizontal(setting) && "one line with the horizontal tab",
            },
            {
                key: "scrollMode",
                label: "Scroll",
                options: [[ScrollMode.Continuous, "Scroll"], [ScrollMode.Off, "Off"], [ScrollMode.Smooth, "Smooth Scroll"]],
                lockedBy: (setting) => horizontal(setting) && "always smooth with the horizontal tab",
            },
            { key: "showKeySignature", label: "Show Key Signature", options: yesNo },
            { key: "showSyncOffset", label: "Show Sync Offset in Tab View", options: yesNo },
            { key: "toolbarAutoHide", label: "Compact toolbar", options: [[false, "No"], [true, "Yes"]] },
        ],
    },
    {
        title: "Assists",
        fields: [{ key: "noteColor", label: "Tab Number Color", options: [["none", "No Color"], ["rocksmith", "Rocksmith 2014 Color Scheme"], ["five-string", "5-string Bass Color Scheme"]] }],
    },
    { title: "Tab List", fields: [{ key: "groupByArtist", label: "Group tabs by folder", options: [[false, "No"], [true, "Yes"]] }] },
];

const setting = ref<Setting>(getSetting());

watch(setting, (changed) => {
    localStorage.setItem("userSetting", JSON.stringify(SettingSchema.parse(changed)));
    applyTheme(false);
}, { deep: true });

function resetAll() {
    if (!confirm("Are you sure you want to reset your local settings?")) return;
    try {
        setting.value = SettingSchema.parse({});
        successMessage("Reset to default settings successfully");
    } catch (error) {
        generalError(error);
    }
}
</script>

<template>
    <div class="container my-container preferences">
        <h1>Settings</h1>
        <section v-for="section in sections" :key="section.title">
            <h2>{{ section.title }}</h2>
            <div v-for="field in section.fields" :key="field.key" class="row-setting">
                <label :for="field.key">
                    {{ field.label }}<span v-if="field.lockedBy?.(setting)"> ({{ field.lockedBy(setting) }})</span>
                </label>
                <select :id="field.key" v-model="setting[field.key]" class="form-select" :disabled="!!field.lockedBy?.(setting)">
                    <option v-for="[value, text] in field.options" :key="String(value)" :value="value">{{ text }}</option>
                </select>
            </div>
        </section>

        <StorageSettings />

        <section>
            <h2>Others</h2>
            <div class="row-setting">
                <button class="btn btn-danger" @click="resetAll">Reset Local</button>
            </div>
        </section>
    </div>
</template>

<style scoped lang="scss">
.preferences {
    h1 {
        margin-bottom: 1rem;
    }

    h2 {
        margin: 2.5rem 0 12px;
        color: var(--accent);
    }

    section:first-of-type h2 {
        margin-top: 1.5rem;
    }
}

.row-setting {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
    align-items: center;
    padding: 12px 0;
    border-bottom: 1px solid var(--edge);

    label {
        margin: 0;
        color: var(--ink);
    }

    > .btn {
        justify-self: start;
    }

    @media (max-width: 580px) {
        grid-template-columns: 1fr;
        gap: 8px;
    }
}
</style>
