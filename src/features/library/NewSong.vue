<script setup lang="ts">
// Adds songs to the library: from files, or a blank score to write in.
import { reactive, ref } from "vue";
import { useRouter } from "vue-router";
import { notify } from "@kyvg/vue3-notification";
import Vue3Dropzone from "@jaxtheprime/vue3-dropzone";
import "@jaxtheprime/vue3-dropzone/dist/style.css";
import { generalError } from "../../app/app.ts";
import { blankTracks } from "./catalog.ts";
import { importFormats } from "./formats.ts";
import { createTab, importTabs } from "./import-tab.ts";

const router = useRouter();
const files = ref<{ file: File }[]>([]);
const isBusy = ref(false);
const blank = reactive({ title: "", artist: "", numerator: 4, denominator: 4, tempo: 120, track: "guitar" as keyof typeof blankTracks });
const arrangement = ref("");

async function importFiles() {
    if (files.value.length === 0) return notify({ text: "Please select at least one file to upload", type: "error" });
    isBusy.value = true;
    try {
        const first = await importTabs(files.value.map(({ file }) => file));
        if (first) await router.push(`/tab/${first}`);
    } finally {
        isBusy.value = false;
    }
}

async function createBlank() {
    isBusy.value = true;
    try {
        await router.push(`/tab/${await createTab({ ...blank, title: blank.title.trim() }, arrangement.value)}`);
    } catch (error) {
        generalError(error);
    } finally {
        isBusy.value = false;
    }
}

const dropzoneError = (error: { type?: string }) => notify({ text: error.type ?? "The file was not accepted", type: "error" });

/** Places with scores that may be downloaded */
const resources = [
    { name: "Ultimate Guitar", url: "https://www.ultimate-guitar.com/", note: "Some free tabs in *.gp format" },
    { name: "911Tabs", url: "https://www.911tabs.com/", note: "Search engine for tabs" },
    { name: "MuseScore", url: "https://musescore.com/sheetmusic?instrument=72%2C73&recording_type=free-download", note: "Free downloads in MusicXML format" },
    { name: "GProTab", url: "https://gprotab.net/", note: "Free Guitar Pro tabs in *.gp format" },
];
</script>

<template>
    <div class="container my-container new-song">
        <h1 class="mb-4">Import tabs</h1>

        <Vue3Dropzone v-model="files" :maxFileSize="500" :multiple="true" :maxFiles="10" @error="dropzoneError">
            <template #placeholder-img>
                <font-awesome-icon class="upload-mark" icon="file-arrow-up" />
            </template>
            <template #title>Drop scores here, or choose them</template>
            <template #description>Supports {{ importFormats }}</template>
        </Vue3Dropzone>
        <button class="btn btn-primary w-100 mt-4" :disabled="isBusy" @click="importFiles">{{ isBusy ? "Importing..." : "Import" }}</button>

        <form class="mt-5 pt-4 border-top" @submit.prevent="createBlank">
            <h2 class="h4 mb-3">Create a blank tab</h2>
            <div class="row g-3">
                <label class="col-md-6">Title<input v-model="blank.title" class="form-control" required pattern=".*\S.*" maxlength="512"></label>
                <label class="col-md-6">Artist (optional)<input v-model="blank.artist" class="form-control" maxlength="512"></label>
                <label class="col-md-6">Arrangement name (optional)<input v-model="arrangement" class="form-control" maxlength="512" placeholder="Study, live, easy..."></label>
                <label class="col-md-6">
                    First track
                    <select v-model="blank.track" class="form-select">
                        <option v-for="(track, key) in blankTracks" :key="key" :value="key">{{ track.name }}</option>
                    </select>
                </label>
                <label class="col-sm-4">Beats per bar<input v-model.number="blank.numerator" type="number" class="form-control" required min="1" max="32"></label>
                <label class="col-sm-4">
                    Beat value
                    <select v-model.number="blank.denominator" class="form-select">
                        <option v-for="value in [2, 4, 8, 16]" :key="value" :value="value">1/{{ value }}</option>
                    </select>
                </label>
                <label class="col-sm-4">Tempo (BPM)<input v-model.number="blank.tempo" type="number" class="form-control" required min="20" max="400"></label>
            </div>
            <div class="mt-3 d-flex gap-2">
                <button class="btn btn-primary" :disabled="isBusy">{{ isBusy ? "Creating..." : "Create" }}</button>
                <router-link to="/" class="btn btn-secondary">Cancel</router-link>
            </div>
        </form>

        <h2 class="h4 mt-5">Where to find tabs</h2>
        <ul class="resources">
            <li v-for="place in resources" :key="place.url">
                <a :href="place.url" target="_blank" rel="noopener">{{ place.name }}</a><br>{{ place.note }}
            </li>
        </ul>
    </div>
</template>

<style lang="scss">
.img-details {
    opacity: 1 !important;
    visibility: visible !important;
}

.new-song label :is(input, select) {
    margin-top: 6px;
}

.resources li {
    margin-bottom: 15px;
}
</style>
