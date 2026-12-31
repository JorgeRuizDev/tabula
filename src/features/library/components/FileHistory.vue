<script setup lang="ts">
/**
 * Every state of the score of a song (R71): listen to it, download it, restore it, note it or remove
 * its file. It loads apart, like the export (N15). See specs/06b-historico-archivos.md.
 */
import { computed, nextTick, onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import { branches, canPurge } from "@/data/history.ts";
import type { SongHistory } from "@/data/repository.ts";
import type { HistoryEntry } from "@/data/types.ts";
import { formatBytes } from "@/shared/bytes.ts";
import { generalError, successMessage } from "../../../app/app.ts";
import { FontAwesomeIcon } from "../../../app/icon.ts";
import { contextOf, downloadStateFile, loadFileHistory, noteState, originLabels, removeStates, restoredMessage, restoreState } from "../file-history.ts";
import { library } from "../library.ts";
import { describeContext } from "../score-history.ts";
import { syncState } from "../sync.ts";

const props = defineProps<{ id: string; title: string }>();
const emit = defineEmits<{ close: []; restored: [] }>();
const router = useRouter();

const dialog = ref<HTMLDialogElement | null>(null);
const history = ref<SongHistory | null>(null);
const bytes = ref(0);
const isBusy = ref(false);
const menu = ref("");
const noting = ref("");
const note = ref("");
const noteInput = ref<HTMLInputElement[] | null>(null);

const forked = computed(() => branches(history.value?.entries ?? []));
const when = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const isCurrent = (entry: HistoryEntry) => entry.id === history.value?.current;
const isKept = (entry: HistoryEntry) => !!history.value?.kept.has(entry.file.key);
const states = (n: number) => (n === 1 ? "1 state" : `${n} states`);

function status(entry: HistoryEntry): string {
    if (entry.purgedAt) return "File removed";
    if (!isKept(entry)) return "Cloud only";
    if (syncState.connected && !entry.synced) return "Waiting to upload";
    return "";
}

async function load() {
    const [found, sizes] = await Promise.all([loadFileHistory(props.id), library.historyBytes()]);
    history.value = found;
    bytes.value = sizes.get(props.id) ?? 0;
}

onMounted(async () => {
    dialog.value?.showModal();
    try {
        await load();
    } catch (error) {
        generalError(error);
        emit("close");
    }
});

/** Every action leaves the list as it is saved */
async function run(action: () => Promise<unknown>) {
    isBusy.value = true;
    menu.value = "";
    try {
        await action();
    } catch (error) {
        generalError(error);
    }
    await load().catch(generalError);
    isBusy.value = false;
}

function listen(entry: HistoryEntry) {
    emit("close");
    router.push(`/tab/${props.id}/history/${entry.id}`);
}

function restore(entry: HistoryEntry) {
    const question = [
        `Restore ${entry.file.filename}, from ${when.format(new Date(entry.createdAt))}?`,
        describeContext(contextOf(history.value!.entries, entry.id)),
        "The current state stays in the history.",
    ];
    if (!confirm(question.join("\n\n"))) return;
    run(async () => {
        const restored = await restoreState(props.id, entry.id);
        successMessage(restoredMessage(restored));
        if (restored.entry) emit("restored");
    });
}

async function startNote(entry: HistoryEntry) {
    menu.value = "";
    noting.value = entry.id;
    note.value = entry.note ?? "";
    await nextTick();
    noteInput.value?.[0]?.focus();
}

function saveNote(entry: HistoryEntry) {
    noting.value = "";
    if ((entry.note ?? "") !== note.value.trim()) run(() => noteState(props.id, entry.id, note.value));
}

function removeFile(entry: HistoryEntry) {
    if (
        !confirm(
            `Remove the file of this state (${entry.file.filename}, ${
                formatBytes(entry.file.size)
            }), here and in the cloud? It stays listed, but it can no longer be heard nor restored. This cannot be undone.`,
        )
    ) return;
    run(() => removeStates(props.id, [entry.id]));
}

function freeCopy(entry: HistoryEntry) {
    run(() => removeStates(props.id, [entry.id], true));
}
</script>

<template>
    <dialog ref="dialog" class="history-dialog" :aria-label="`File history of ${title}`" @close="emit('close')" @keydown.stop>
        <div class="top">
            <h4>File history · {{ title }}</h4>
            <button type="button" class="btn btn-sm btn-secondary" aria-label="Close" @click="dialog?.close()"><FontAwesomeIcon icon="xmark" /></button>
        </div>
        <p v-if="!history" class="text-secondary">Reading the history…</p>
        <template v-else>
            <p class="text-secondary">
                {{ states(history.entries.length) }} · {{ formatBytes(bytes) }} of earlier states in this browser.
                <template v-if="syncState.historyMissing"> The cloud project has no history yet: it is kept only here, and the sync removes no score from the cloud.</template>
            </p>
            <ol class="states" :aria-busy="isBusy">
                <li v-for="entry in history.entries" :key="entry.id" class="state" :class="{ current: isCurrent(entry) }">
                    <div class="summary">
                        <strong>{{ originLabels[entry.origin] }}</strong>
                        <span>{{ when.format(new Date(entry.createdAt)) }}</span>
                        <span v-if="isCurrent(entry)" class="badge text-bg-primary">Current</span>
                        <span v-if="forked.has(entry.id)" class="badge text-bg-warning" title="Changed on two devices from the same state">Branch</span>
                        <span v-if="status(entry)" class="badge text-bg-secondary">{{ status(entry) }}</span>
                    </div>
                    <div class="detail">{{ entry.file.filename }} · {{ formatBytes(entry.file.size) }} · {{ entry.device }}</div>
                    <form v-if="noting === entry.id" class="note-form" @submit.prevent="saveNote(entry)">
                        <input ref="noteInput" v-model="note" class="form-control form-control-sm" maxlength="512" aria-label="Note" @keydown.esc.stop.prevent="noting = ''" />
                        <button class="btn btn-sm btn-primary">Save</button>
                        <button type="button" class="btn btn-sm btn-secondary" @click="noting = ''">Cancel</button>
                    </form>
                    <p v-else-if="entry.note" class="note">“{{ entry.note }}”</p>
                    <div class="actions">
                        <template v-if="!entry.purgedAt">
                            <button type="button" class="btn btn-sm btn-secondary" :disabled="isBusy" @click="listen(entry)">Listen</button>
                            <button type="button" class="btn btn-sm btn-secondary" :disabled="isBusy" @click="run(() => downloadStateFile(id, entry))">Download</button>
                            <button v-if="!isCurrent(entry)" type="button" class="btn btn-sm btn-primary" :disabled="isBusy" @click="restore(entry)">Restore</button>
                        </template>
                        <div class="more">
                            <button
                                type="button"
                                class="btn btn-sm btn-outline-secondary"
                                :aria-expanded="menu === entry.id"
                                :aria-controls="`more-${entry.id}`"
                                :disabled="isBusy"
                                @click="menu = menu === entry.id ? '' : entry.id"
                            >
                                More
                            </button>
                            <ul v-if="menu === entry.id" :id="`more-${entry.id}`" class="menu" @keydown.esc.stop="menu = ''">
                                <li><button type="button" @click="startNote(entry)">{{ entry.note ? "Change note" : "Add note" }}</button></li>
                                <li v-if="canPurge(entry, history.current)"><button type="button" class="danger" @click="removeFile(entry)">Remove file</button></li>
                                <li v-if="!entry.purgedAt && entry.synced && isKept(entry) && !isCurrent(entry)">
                                    <button type="button" @click="freeCopy(entry)">Free the copy of this browser</button>
                                </li>
                            </ul>
                        </div>
                    </div>
                </li>
            </ol>
        </template>
    </dialog>
</template>

<style scoped lang="scss">
.history-dialog {
    width: 620px;
    max-width: calc(100vw - 20px);
    max-height: calc(100vh - 40px);
    padding: 22px;
    border: 0;
    border-radius: 6px;
    background: var(--surface);
    color: var(--ink);

    &::backdrop {
        background: rgba(0, 0, 0, 0.6);
    }
}

.top {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
}

.states {
    margin: 0;
    padding: 0;
    list-style: none;

    > li {
        padding: 12px 0 12px 14px;
        border-top: 1px solid var(--edge);
        border-left: 3px solid transparent;

        &.current {
            border-left-color: var(--accent);
        }
    }
}

.summary {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 10px;
}

.detail,
.note {
    margin: 2px 0 0;
    color: var(--muted);
    overflow-wrap: anywhere;
}

.note-form {
    display: flex;
    gap: 6px;
    margin-top: 6px;
}

.actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 8px;
}

.more {
    position: relative;
}

.menu {
    position: absolute;
    z-index: 2;
    right: 0;
    min-width: 230px;
    margin: 4px 0 0;
    padding: 4px 0;
    border: 1px solid var(--edge);
    border-radius: 4px;
    background: var(--raised);
    list-style: none;

    button {
        width: 100%;
        padding: 6px 12px;
        border: 0;
        background: none;
        color: inherit;
        text-align: left;

        &:hover,
        &:focus-visible {
            background: var(--soft-accent);
        }

        &.danger {
            color: var(--bs-danger);
        }
    }
}
</style>
