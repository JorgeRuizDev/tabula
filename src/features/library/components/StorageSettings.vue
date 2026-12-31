<script setup lang="ts">
/** What Tabula keeps in this browser, and how to free it. */
import { onMounted, ref } from "vue";
import { generalError, successMessage } from "../../../app/app.ts";
import { syncState } from "../sync.ts";
import { filesOf } from "../formats.ts";
import { library, type Song } from "../library.ts";
import { clearHeard, heardBytes } from "../../sync/heard-cache.ts";
import { clearSpeech, removeVoice, speechBytes, voiceBytes } from "../../voice/voice.ts";
import { voices } from "../../voice/voice-list.ts";

interface Row {
    name: string;
    detail: string;
    bytes: number;
    /** Without it, the row only informs */
    clean?: { label: string; question: string; done: string; action: () => Promise<void> };
}

const rows = ref<Row[]>([]);
const total = ref<{ used: number; available: number } | null>(null);
const isBusy = ref(true);

const sizeOf = (songs: Song[]) => songs.flatMap(({ data }) => data ? filesOf(data) : []).reduce((sum, { size }) => sum + size, 0);
const count = (n: number) => n === 1 ? "1 tab" : `${n} tabs`;

function formatBytes(bytes: number): string {
    const units = ["B", "KB", "MB", "GB"];
    let unit = 0;
    while (bytes >= 1000 && unit < units.length - 1) {
        bytes /= 1000;
        unit++;
    }
    return `${bytes.toFixed(unit < 2 || bytes >= 100 ? 0 : 1)} ${units[unit]}`;
}

async function measure() {
    const [own, guests, trashed, speech, heard, estimate, ...models] = await Promise.all([
        library.listSongs(),
        syncState.connected ? library.listSongs("guest") : [],
        library.listTrash(),
        speechBytes(),
        heardBytes(),
        navigator.storage?.estimate(),
        ...voices.map(({ id }) => voiceBytes(id)),
    ]);
    const songs = [...own, ...guests].filter(({ data }) => data);
    const found: Row[] = [{ name: "Library", detail: `${count(songs.length)}, including audio and recordings`, bytes: sizeOf(songs) }];
    if (trashed.length) {
        const ids = trashed.map(({ id }) => id);
        found.push({
            name: "Trash",
            detail: count(ids.length),
            bytes: sizeOf(trashed),
            clean: {
                label: "Empty trash",
                question: `Delete ${count(ids.length)} in the trash and their audio permanently? This cannot be undone.`,
                done: "Trash emptied",
                action: () => library.purgeSongs(ids),
            },
        });
    }
    voices.forEach(({ id, name }, i) => {
        if (models[i]) {
            found.push({
                name: "Cue voice",
                detail: name,
                bytes: models[i],
                clean: {
                    label: "Remove voice",
                    question: `Remove the voice “${name}”? You will have to download it again for new cues.`,
                    done: "Voice removed",
                    action: () => removeVoice(id),
                },
            });
        }
    });
    if (speech) {
        found.push({
            name: "Spoken cues",
            detail: "Copies made by the voice",
            bytes: speech,
            clean: {
                label: "Clear spoken cues",
                question: "Clear the spoken cues? The voice makes them again when you open a tab, if it is still downloaded. Your own recordings are kept.",
                done: "Spoken cues cleared",
                action: clearSpeech,
            },
        });
    }
    if (heard) {
        found.push({
            name: "Heard videos",
            detail: "What the sync marks and the bends listened to",
            bytes: heard,
            clean: {
                label: "Clear heard videos",
                question: "Clear what was heard of the videos? The marks and bends already found are kept, but listening again plays the video again.",
                done: "Heard videos cleared",
                action: clearHeard,
            },
        });
    }
    rows.value = found;
    total.value = estimate?.usage !== undefined && estimate.quota ? { used: estimate.usage, available: Math.max(0, estimate.quota - estimate.usage) } : null;
}

async function run(clean?: Row["clean"]) {
    if (clean && !confirm(clean.question)) {
        return;
    }
    isBusy.value = true;
    try {
        await clean?.action();
        if (clean) {
            successMessage(clean.done);
        }
    } catch (error) {
        generalError(error);
    }
    await measure().catch(generalError);
    isBusy.value = false;
}

onMounted(() => run());
</script>

<template>
    <section aria-labelledby="storage-heading" :aria-busy="isBusy">
        <h2 id="storage-heading" class="mt-5 mb-4">Local Storage</h2>
        <p class="text-secondary">What Tabula keeps in this browser. Cleaning up never touches the tabs in your library.</p>

        <ul class="list-group mb-3">
            <li v-for="row in rows" :key="row.name + row.detail" class="list-group-item d-flex flex-wrap align-items-center gap-2">
                <div class="me-auto">
                    {{ row.name }}
                    <div class="small text-secondary">{{ row.detail }}</div>
                </div>
                <span>{{ formatBytes(row.bytes) }}</span>
                <button v-if="row.clean" type="button" class="btn btn-sm btn-danger" :disabled="isBusy" @click="run(row.clean)">{{ row.clean.label }}</button>
            </li>
        </ul>
        <p v-if="total" class="text-secondary">
            About {{ formatBytes(total.used) }} in use, with the app itself, and {{ formatBytes(total.available) }} available. The browser may take a while to count what was freed.
        </p>
    </section>
</template>
