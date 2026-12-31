<script setup lang="ts">
// Details of a song that are not edited in the player: its names, its recordings and its score file.
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { formatBytes } from "@/shared/bytes.ts";
import { useRoute, useRouter } from "vue-router";
import { notify } from "@kyvg/vue3-notification";
import Vue3Dropzone from "@jaxtheprime/vue3-dropzone";
import { audioExtensionsText, scoreExtensionsText } from "./formats.ts";
import SyncOptions from "../sync/components/SyncOptions.vue";
import { FontAwesomeIcon } from "../../app/icon.ts";
import { generalError } from "../../app/app.ts";
import { library } from "./library.ts";
import { type CatalogTrack, family, levels, tuningLabel } from "./catalog.ts";
import { openLocal, saveLocalSync } from "./files.ts";
import { mediaType } from "./formats.ts";
import { inspectTab, replaceScore } from "./import-tab.ts";

type Song = Awaited<ReturnType<typeof openLocal>>;
type Recording = Song["audioList"][number];
type Part = "info" | "audio" | "tab-file";

const route = useRoute();
const router = useRouter();
const id = String(route.params.id);
const part = computed(() => route.path.split("/").pop() as Part);

const song = ref<Song["tab"] | null>(null);
const recordings = ref<Recording[]>([]);
const folder = ref("");
const subfolder = ref("");
const scoreFiles = ref<{ file: File }[]>([]);
const audioFiles = ref<{ file: File }[]>([]);
const isBusy = ref(false);
const audioDropzone = ref<{ clearFiles(): void } | null>(null);
let dispose: (() => void) | undefined;

async function load() {
    const local = await openLocal(id);
    dispose?.();
    dispose = local.dispose;
    song.value = local.tab;
    recordings.value = local.audioList;
    folder.value = local.tab.folder[0] ?? "";
    subfolder.value = local.tab.folder[1] ?? "";
}

onMounted(() => load().catch(generalError));

// The history loads when it is opened (N15)
const FileHistory = defineAsyncComponent(() => import("./components/FileHistory.vue"));
const isHistoryOpen = ref(false);
const historySummary = ref("");

async function summarizeHistory() {
    const [{ entries }, sizes] = await Promise.all([library.loadHistory(id), library.historyBytes()]);
    historySummary.value = `${entries.length === 1 ? "1 state" : `${entries.length} states`} · ${formatBytes(sizes.get(id) ?? 0)} of earlier ones in this browser.`;
}

function closeHistory() {
    isHistoryOpen.value = false;
    summarizeHistory().catch(generalError);
}

watch(part, (value) => value === "tab-file" && summarizeHistory().catch(generalError), { immediate: true });
onBeforeUnmount(() => dispose?.());

const trackLabel = (track: CatalogTrack) => [track.name, family(track), track.tuning.length ? tuningLabel(track.tuning) : ""].filter(Boolean).join(" · ");
const capitalized = (text: string) => text[0].toUpperCase() + text.slice(1);

async function saveInfo() {
    const current = song.value;
    if (!current) return;
    try {
        const top = folder.value.trim();
        const sub = subfolder.value.trim();
        if (!top && sub) throw new Error("Enter a folder before adding a subfolder");
        await library.editSong(id, (data) => {
            data.title = current.title;
            data.artist = current.artist;
            data.arrangement = current.arrangement;
            for (const track of data.tracks ?? []) {
                track.level = current.tracks?.find(({ index }) => index === track.index)?.level || undefined;
            }
            data.folder = [top, sub].filter(Boolean);
        });
        notify({ text: "Tab info updated successfully", type: "success" });
    } catch (error) {
        generalError(error);
    }
}

/** Marks edited here have to be confirmed again in the player */
function changeSync(recording: Recording, key: "syncMethod" | "advancedSync", value: string) {
    if (recording[key] === value) return;
    (recording as Record<string, unknown>)[key] = value;
    recording.route = undefined;
}

async function saveSync(recording: Recording) {
    try {
        await saveLocalSync(id, recording);
        notify({ text: "Sync saved", type: "success" });
    } catch (error) {
        generalError(error);
    }
}

async function removeRecording(recording: Recording) {
    if (!confirm("Are you sure you want to remove this audio file?")) return;
    try {
        await library.editSong(id, (data, files) => {
            data.media = data.media.filter(({ key }) => key !== recording.key);
            files.delete(recording.key);
            if (data.practice.audio === "audio-" + recording.filename) data.practice.audio = "synth";
        }, true);
        await load();
    } catch (error) {
        generalError(error);
    }
}

async function uploadRecording() {
    const file = audioFiles.value[0]?.file;
    if (!file) return notify({ text: "Please select a file to upload", type: "error" });
    isBusy.value = true;
    try {
        const type = mediaType(file.name);
        if (!type) throw new Error("Unsupported media format");
        await library.editSong(id, (data, files) => {
            const key = crypto.randomUUID();
            data.media.push({ key, filename: file.name, size: file.size, syncMethod: "simple", simpleSync: 0, advancedSync: "" });
            files.set(key, file.slice(0, file.size, type));
        }, true);
        audioDropzone.value?.clearFiles();
        await load();
    } catch (error) {
        generalError(error);
    } finally {
        isBusy.value = false;
    }
}

async function uploadScore() {
    const file = scoreFiles.value[0]?.file;
    if (!file) return notify({ text: "Please select a file to upload", type: "error" });
    isBusy.value = true;
    try {
        const inspected = await inspectTab(file, true);
        if (!inspected) return;
        const { pending, entry, previous } = await replaceScore(id, inspected.file, inspected);
        if (!entry) {
            notify({ type: "info", text: "That file is the same as the current one. Nothing changed." });
            return;
        }
        if (pending) {
            notify({ type: "warn", text: `${pending} cues or strumming patterns need a new place, because the bars changed. They are kept, without sounding, until you choose it.` });
        }
        // The player offers to undo it (R71)
        await router.push({ path: `/tab/${id}`, state: { replaced: previous } });
    } catch (error) {
        generalError(error);
    } finally {
        isBusy.value = false;
    }
}

const dropzoneError = (error: { type?: string }) => notify({ text: error.type ?? "The file was not accepted", type: "error" });
</script>

<template>
    <div class="my-container container" v-if="song">
        <div class="mb-4">
            <router-link :to="`/tab/${id}`" class="btn btn-primary">
                <font-awesome-icon :icon='["fas", "arrow-left"]' /> Back to Tab
            </router-link>
            <h1 class="mt-4 mb-1">{{ song.title }}</h1>
            <div class="text-muted">{{ song.artist }}</div>
        </div>

        <nav class="menu btn-group" aria-label="Details of the song">
            <router-link :to="`/tab/${id}/edit/info`" class="btn btn-secondary">Info</router-link>
            <router-link :to="`/tab/${id}/edit/audio`" class="btn btn-secondary">Media</router-link>
            <router-link :to="`/tab/${id}/edit/tab-file`" class="btn btn-secondary">Tab file</router-link>
        </nav>

        <form v-if='part === "info"' class="mt-4" @submit.prevent="saveInfo">
            <h2 class="mb-4">Info</h2>
            <div class="mb-3">
                <label for="tabName" class="form-label">Name</label>
                <input id="tabName" class="form-control" v-model="song.title">
            </div>
            <div class="mb-3">
                <label for="tabArtist" class="form-label">Artist</label>
                <input id="tabArtist" class="form-control" v-model="song.artist">
            </div>
            <div class="mb-3">
                <label for="tabArrangement" class="form-label">Arrangement name</label>
                <input id="tabArrangement" class="form-control" v-model="song.arrangement" maxlength="512" placeholder="Study, live, easy...">
            </div>
            <fieldset class="mb-3" v-if="song.tracks">
                <legend class="fs-6">Level of each track</legend>
                <label v-for="track in song.tracks" :key="track.index" class="d-flex flex-wrap align-items-center gap-2 mb-2">
                    <select class="form-select form-select-sm w-auto" v-model="track.level">
                        <option :value="undefined">Unknown</option>
                        <option v-for="level in levels" :key="level" :value="level">{{ capitalized(level) }}</option>
                    </select>
                    {{ trackLabel(track) }}
                </label>
            </fieldset>
            <div class="row mb-3">
                <div class="col">
                    <label for="folder" class="form-label">Folder</label>
                    <input id="folder" class="form-control" v-model="folder" maxlength="512">
                </div>
                <div class="col">
                    <label for="subfolder" class="form-label">Subfolder</label>
                    <input id="subfolder" class="form-control" v-model="subfolder" maxlength="512">
                </div>
            </div>
            <button type="submit" class="btn btn-primary">Save</button>
        </form>

        <section v-else-if='part === "audio"' class="mt-4 mb-5">
            <router-link class="btn btn-primary" :to="`/tab/${id}/edit?section=youtube`">Add or edit YouTube videos</router-link>
            <h3 class="mt-5 mb-4">Audio files</h3>
            <div v-for="recording in recordings" :key="recording.key" class="audio-item mb-3 pb-3">
                <div>
                    <audio class="mb-2 d-block" :src="recording.url" controls></audio>
                    <a :href="recording.url" target="_blank">{{ recording.filename }}</a>
                </div>
                <div class="info">
                    <SyncOptions
                        :sync-method="recording.syncMethod"
                        v-model:simple-sync="recording.simpleSync"
                        :advanced-sync="recording.advancedSync"
                        @update:sync-method='changeSync(recording, "syncMethod", $event)'
                        @update:advanced-sync='changeSync(recording, "advancedSync", $event)'
                    />
                    <button class="btn btn-primary" @click="saveSync(recording)">Save</button>
                </div>
                <button class="btn btn-danger align-self-center" @click="removeRecording(recording)">Remove</button>
            </div>

            <Vue3Dropzone ref="audioDropzone" v-model="audioFiles" :maxFileSize="500" @error="dropzoneError">
                <template #placeholder-img>
                    <font-awesome-icon class="upload-mark" icon="file-arrow-up" />
                </template>
                <template #title>Drop a recording here, or choose it</template>
                <template #description>Formats: {{ audioExtensionsText }}</template>
            </Vue3Dropzone>
            <button class="btn btn-primary w-100 mt-4" :disabled="isBusy" @click="uploadRecording">{{ isBusy ? "Uploading..." : "Upload" }}</button>
        </section>

        <section v-else-if='part === "tab-file"' class="mt-4 mb-5">
            <h2 class="mb-4">Replace the tab file</h2>
            <Vue3Dropzone v-model="scoreFiles" :maxFileSize="500" @error="dropzoneError">
                <template #placeholder-img>
                    <font-awesome-icon class="upload-mark" icon="file-arrow-up" />
                </template>
                <template #title>Drop the new score here, or choose it</template>
                <template #description>Supports {{ scoreExtensionsText }}</template>
            </Vue3Dropzone>
            <button class="btn btn-primary w-100 mt-4" :disabled="isBusy" @click="uploadScore">{{ isBusy ? "Uploading..." : "Upload" }}</button>
            <p class="text-secondary mt-2">The file it replaces stays in the file history, with its cues and patterns.</p>

            <h2 class="mt-5 mb-3">File history</h2>
            <div class="d-flex flex-wrap align-items-center gap-3">
                <span>{{ historySummary || "Every state of the score file: listen to one, download it or restore it." }}</span>
                <button type="button" class="btn btn-secondary" @click="isHistoryOpen = true">Open file history</button>
            </div>
        </section>
        <FileHistory v-if="isHistoryOpen" :id="id" :title="song.title" @close="closeHistory()" @restored="load().catch(generalError)" />
    </div>
</template>

<style scoped lang="scss">
.menu a.active {
    background: var(--soft-accent);
    border-color: var(--accent);
}

.audio-item {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 15px;
    border-bottom: 1px solid var(--edge);

    audio {
        max-width: 100%;
    }

    .info {
        flex-grow: 1;
    }
}
</style>
