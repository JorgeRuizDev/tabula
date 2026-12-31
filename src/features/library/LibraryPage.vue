<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { generalError, getSetting, successMessage } from "../../app/app.ts";
import KeepPracticing from "./components/KeepPracticing.vue";
import ListsDialog from "./components/ListsDialog.vue";
import SongRow from "./components/SongRow.vue";
import {
    type Entry,
    families,
    filterEntries,
    type Filters,
    filtersTracks,
    levels,
    matchingTracks,
    normalize,
    searchText,
    type Sort,
    sortEntries,
    sorts,
    standardTunings,
    tuningLabel,
    tuningsOf,
} from "./catalog.ts";
import { noteName } from "@/shared/music/pitch.ts";
import { adoptGuests, guestSongs, syncState } from "./sync.ts";
import { saveOrder } from "./order.ts";
import { shownLists as lists } from "./shown-lists.ts";
import { duplicateSong, library, type Song, type SongList } from "./library.ts";

const PAGE = 50;
const route = useRoute();
const router = useRouter();
// The layout creates the page again for each address, so the view never changes
const view = route.meta.library as "all" | "recent" | "favorites" | "created" | "trash" | "artist" | "list";
const listId = view === "list" ? String(route.params.id) : "";
const artist = view === "artist" ? String(route.params.artist) : "";

const entries = shallowRef<Entry[]>([]);
const deleted = shallowRef<Entry[]>([]);
const ready = ref(false);

/** What to recover when coming back to this view */
const noFilters: Filters = { query: "", instrument: "", tuning: "", level: "" };
const defaultSort: Sort | "list" = view === "list" ? "list" : view === "recent" ? "opened" : view === "all" && getSetting().groupByArtist ? "folder" : view === "all" ? "added" : "title";
const stateKey = "library:" + route.path;
const state = reactive({ ...noFilters, sort: defaultSort, custom: false, limit: PAGE, scroll: 0 });
try {
    Object.assign(state, JSON.parse(sessionStorage.getItem(stateKey) ?? "{}"));
} catch {
    // Start without filters
}
function saveState() {
    sessionStorage.setItem(stateKey, JSON.stringify({ ...state, scroll: window.scrollY }));
    if (view !== "trash") saveOrder({ path: route.fullPath, ids: results.value.map(({ id }) => id) });
}
// Before the page changes, while the position is still the one of the list
const stopSaving = router.beforeEach(saveState);

const byId = computed(() => new Map(entries.value.map((entry) => [entry.id, entry])));
const currentList = computed(() => lists.value.find(({ id }) => id === listId));
const listEntries = (songs: SongList) => songs.songs.flatMap((id) => byId.value.get(id) ?? []);
const inView = computed(() => {
    switch (view) {
        case "recent":
            return entries.value.filter((entry) => entry.lastAccessAt);
        case "favorites":
            return entries.value.filter((entry) => entry.fav);
        case "created":
            return entries.value.filter((entry) => entry.created);
        case "trash":
            return deleted.value;
        case "artist":
            return entries.value.filter((entry) => normalize(entry.artist) === normalize(artist));
        case "list":
            return currentList.value ? listEntries(currentList.value) : [];
        default:
            return entries.value;
    }
});
const sorted = computed(() => state.sort === "list" ? inView.value : sortEntries(inView.value, state.sort));
const results = computed(() => filterEntries(sorted.value, state));
/** Rows to draw, with the folder where each one starts */
const rows = computed(() => {
    let last = "";
    return results.value.slice(0, state.limit).map((entry) => {
        const folder = entry.folder.join(" / ") || "Unfiled";
        const heading = state.sort === "folder" && normalize(folder) !== last ? folder : "";
        last = normalize(folder);
        return { entry, heading, matches: filtersTracks(state) ? matchingTracks(entry, state) : [] };
    });
});
/** Offered on the first page, unless something is being looked for */
/** The song under the pointer or with the focus */
const pointed = shallowRef<Entry>();
const last = computed(() => view === "all" && !filtered.value ? sortEntries(entries.value.filter((entry) => entry.lastAccessAt), "opened")[0] : undefined);
const filtered = computed(() => !!state.query.trim() || filtersTracks(state));
const unread = computed(() => entries.value.filter((entry) => !entry.tracks));
const tunings = computed(() => {
    const found = tuningsOf(inView.value, state.instrument);
    // Keep the chosen one visible even when the instrument does not have it
    return state.tuning && !state.custom && !found.includes(state.tuning) ? [...found, state.tuning] : found;
});
const headings = { all: "All tabs", recent: "Recent", favorites: "Favorites", created: "My creations", trash: "Trash", artist, list: "" };
const heading = computed(() => view === "list" ? currentList.value?.name ?? "List unavailable" : headings[view]);
const counts = computed(() => ({
    recent: entries.value.filter((entry) => entry.lastAccessAt).length,
    favorites: entries.value.filter((entry) => entry.fav).length,
    created: entries.value.filter((entry) => entry.created).length,
}));

watch(() => [state.query, state.instrument, state.tuning, state.level, state.sort], () => state.limit = PAGE);

function clearFilters() {
    Object.assign(state, noFilters, { custom: false });
}

const customNotes = computed(() => state.tuning.split(",").map(Number));
function chooseTuning(value: string) {
    state.custom = value === "custom";
    // Start from the tuning that was chosen, or from the standard one
    if (!state.custom) state.tuning = value;
    else if (!state.tuning) state.tuning = standardTunings[state.instrument === "bass" ? 4 : 6].join();
}
function setString(index: number, note: string) {
    state.tuning = customNotes.value.map((current, i) => i === index ? Number(note) : current).join();
}
function stringName(index: number) {
    const number = index + 1;
    return "String " + number + (index === 0 ? " (highest)" : number === customNotes.value.length ? " (lowest)" : "");
}

function toEntry({ id, data, createdAt, lastAccessAt }: Song): Entry {
    const { title, artist, folder, arrangement = "", fav = false, created = false, content, tracks, score } = data!;
    const entry = { id, title, artist, folder, arrangement, fav, created, content, tracks, createdAt, lastAccessAt, originalFilename: score.filename };
    return { ...entry, text: searchText(entry) };
}

async function refresh() {
    try {
        const [songs, trashed, saved] = await Promise.all([library.listSongs(), library.listTrash(), library.listLists()]);
        entries.value = songs.filter((song) => song.data).map(toEntry);
        deleted.value = trashed.map(toEntry);
        lists.value = saved;
        ready.value = true;
    } catch (error) {
        generalError(error);
    }
}

/** Every change is saved whole or not at all, and the page always shows what is saved. */
async function run(failure: string, action: () => Promise<unknown>, success = "") {
    try {
        await action();
        if (success) successMessage(success);
        return true;
    } catch (error) {
        generalError(new Error(`${failure} Nothing was changed. ${error instanceof Error ? error.message : ""}`));
        return false;
    } finally {
        await refresh();
    }
}

const nameOf = (entry: Entry) => [entry.title, entry.arrangement].filter(Boolean).join(" · ");

function toggleFav(entry: Entry) {
    return run(`Could not update “${nameOf(entry)}”.`, () => library.editSong(entry.id, (data) => data.fav = !entry.fav));
}

function remove(entry: Entry) {
    const affected = lists.value.filter(({ songs }) => songs.includes(entry.id)).map(({ name }) => name);
    const question = [
        `Move “${nameOf(entry)}” to the trash?`,
        affected.length ? "It will leave these lists: " + affected.join(", ") : "",
        "You can restore it from the trash.",
    ].filter(Boolean).join("\n");
    if (confirm(question)) run(`Could not delete “${nameOf(entry)}”.`, () => library.deleteSong(entry.id), "Moved to the trash");
}

async function purge(entry: Entry) {
    const states = (await library.listEntries(entry.id)).length;
    const history = states ? `, its audio and ${states === 1 ? "1 state" : `${states} states`} of its file history` : " and its audio";
    if (confirm(`Delete “${nameOf(entry)}”${history} permanently${syncState.connected ? ", also in the cloud" : ""}? This cannot be undone.`)) {
        run(`Could not delete “${nameOf(entry)}”.`, () => library.purgeSongs([entry.id]));
    }
}

function duplicate(entry: Entry) {
    run(`Could not duplicate “${nameOf(entry)}”.`, () => duplicateSong(entry.id), "Duplicated as an independent arrangement");
}

// It brings the code of the score, which the library does not need
const ExportDialog = defineAsyncComponent(() => import("./components/ExportDialog.vue"));
const exporting = ref("");

function download(entry: Entry, project: boolean) {
    // Packing loads zip.js and the schema of a song: not before it is needed
    import("./files.ts").then(({ exportSong }) => exportSong(entry.id, project)).catch(generalError);
}

const newList = ref("");
async function addList() {
    if (await run("Could not create the list.", () => library.createList(newList.value))) newList.value = "";
}

const renaming = ref<string | null>(null);
async function rename() {
    if (await run(`Could not rename “${heading.value}”.`, () => library.renameList(listId, renaming.value!))) renaming.value = null;
}

async function removeList() {
    const { name } = currentList.value!;
    const count = listEntries(currentList.value!).length;
    if (!confirm(`Delete the list “${name}”? It has ${count} ${count === 1 ? "reference" : "references"}. The tabs stay in the library.`)) return;
    if (await run(`Could not delete “${name}”.`, () => library.deleteList(listId))) router.push("/");
}

function moveCurrentList(offset: number) {
    run(`Could not move “${heading.value}”.`, () => library.moveList(listId, offset));
}

function removeFromList(entry: Entry) {
    run(`Could not remove “${nameOf(entry)}” from “${heading.value}”.`, () => library.setInList(listId, entry.id, false));
}

function moveEntry(entry: Entry, offset: number) {
    // The neighbor on screen, because a reference to a song in the trash is not shown
    const target = inView.value[inView.value.indexOf(entry) + offset];
    if (target) run(`Could not move “${nameOf(entry)}” in “${heading.value}”.`, () => library.moveInList(listId, entry.id, target.id));
}

const choosing = shallowRef<Entry>();

const reading = ref(0);
async function readTracks() {
    const { catalogSong } = await import("./import-tab.ts");
    const pending = unread.value;
    reading.value = pending.length;
    for (const entry of pending) {
        await catalogSong(entry.id).catch((error) => generalError(new Error(`${nameOf(entry)}: ${error.message}`)));
        reading.value--;
    }
    await refresh();
}

const uploadDialog = ref<HTMLDialogElement>();
const selected = ref<string[]>([]);
const uploading = ref(false);
async function uploadLocal() {
    uploading.value = true;
    try {
        await adoptGuests(selected.value);
        selected.value = [];
        uploadDialog.value!.close();
    } catch (error) {
        generalError(error);
    } finally {
        uploading.value = false;
    }
}

onMounted(async () => {
    library.events.addEventListener("refresh", refresh);
    window.addEventListener("pagehide", saveState);
    const { scroll } = state;
    await refresh();
    await nextTick();
    window.scrollTo(0, scroll);
});
onBeforeUnmount(() => {
    library.events.removeEventListener("refresh", refresh);
    window.removeEventListener("pagehide", saveState);
    stopSaving();
});
</script>

<template>
    <div class="library">
        <dialog ref="uploadDialog" class="rounded border p-4">
            <h4>Move local songs to {{ syncState.email }}</h4>
            <p>Selected songs and their audio will sync with this account.</p>
            <div class="mb-3" v-for="song in guestSongs" :key="song.id">
                <label class="d-flex gap-2">
                    <input type="checkbox" v-model="selected" :value="song.id">
                    {{ [song.data!.title, song.data!.arrangement, song.data!.artist].filter(Boolean).join(" · ") }}
                </label>
            </div>
            <div class="d-flex gap-2">
                <button class="btn btn-secondary" @click="uploadDialog!.close()" :disabled="uploading">Cancel</button>
                <button class="btn btn-primary" @click="uploadLocal" :disabled="uploading || !selected.length">Move and sync ({{ selected.length }})</button>
            </div>
        </dialog>

        <Teleport defer to="#library-search">
            <input
                v-model="state.query"
                type="search"
                class="form-control search-input"
                placeholder="Title, artist, arrangement or folder"
                aria-label="Search tabs"
            >
        </Teleport>

        <KeepPracticing v-if="ready && last" :entry="pointed ?? last" />

        <div class="columns" v-if="ready">
            <nav aria-label="Library">
                <router-link to="/">All tabs <span>{{ entries.length }}</span></router-link>
                <router-link to="/recent">Recent <span>{{ counts.recent }}</span></router-link>
                <router-link to="/favorites">Favorites <span>{{ counts.favorites }}</span></router-link>
                <router-link to="/created">My creations <span>{{ counts.created }}</span></router-link>
                <router-link to="/trash">Trash <span>{{ deleted.length }}</span></router-link>
                <div class="lists">
                    <router-link v-for="item in lists" :key="item.id" class="list-link" :to="`/list/${item.id}`">{{ item.name }} <span>{{ listEntries(item).length }}</span></router-link>
                    <form @submit.prevent="addList">
                        <input v-model="newList" class="form-control" placeholder="New list" aria-label="New list name" maxlength="512">
                        <button class="btn btn-secondary" :disabled="!newList.trim()">Create</button>
                    </form>
                </div>
                <div class="location">{{ syncState.connected ? syncState.email : "Kept in this browser" }}</div>
                <button v-if="syncState.guests.length" class="btn btn-primary" @click="uploadDialog!.showModal()">Upload local songs ({{ syncState.guests.length }})</button>
            </nav>

            <main class="home-col-tablist">
                <h1 v-if='view === "all"' class="visually-hidden">{{ heading }}</h1>
                <div v-else class="heading">
                    <form v-if="renaming !== null" class="d-flex gap-2" @submit.prevent="rename">
                        <input v-model="renaming" class="form-control" aria-label="List name" maxlength="512">
                        <button class="btn btn-primary" :disabled="!renaming.trim()">Save</button>
                        <button class="btn btn-secondary" type="button" @click="renaming = null">Cancel</button>
                    </form>
                    <template v-else>
                        <h1>{{ heading }}</h1>
                        <template v-if="currentList">
                            <button class="btn btn-secondary" @click="renaming = currentList.name">Rename list</button>
                            <button class="btn btn-secondary" :disabled="lists[0] === currentList" @click="moveCurrentList(-1)">Move list up</button>
                            <button class="btn btn-secondary" :disabled="lists[lists.length - 1] === currentList" @click="moveCurrentList(1)">Move list down</button>
                            <button class="btn btn-danger" @click="removeList">Delete list</button>
                        </template>
                    </template>
                </div>

                <search class="filters">
                    <div role="group" aria-label="Instrument" class="instruments">
                        <button type="button" :aria-pressed="!state.instrument" @click='state.instrument = ""'>All</button>
                        <button v-for="name in families" :key="name" type="button" :aria-pressed="state.instrument === name"
                            @click="state.instrument = name">{{ name[0].toUpperCase() + name.slice(1) }}</button>
                    </div>
                    <label>
                        Tuning
                        <select :value='state.custom ? "custom" : state.tuning' class="form-select" aria-label="Tuning" @change="chooseTuning(($event.target as HTMLSelectElement).value)">
                            <option value="">Any</option>
                            <option v-for="tuning in tunings" :key="tuning" :value="tuning">{{ tuningLabel(tuning.split(",").map(Number)) }}</option>
                            <option value="custom">Custom tuning…</option>
                        </select>
                    </label>
                    <label>
                        Level
                        <select v-model="state.level" class="form-select" aria-label="Level">
                            <option value="">Any</option>
                            <option v-for="level in levels" :key="level" :value="level">{{ level[0].toUpperCase() + level.slice(1) }}</option>
                            <option value="unknown">Unknown</option>
                        </select>
                    </label>
                    <label>
                        Sort
                        <select v-model="state.sort" class="form-select" aria-label="Sort by">
                            <option v-if='view === "list"' value="list">List order</option>
                            <option v-for="(name, key) in sorts" :key="key" :value="key">{{ name }}</option>
                        </select>
                    </label>
                    <span class="result-count" role="status">{{ filtered ? `${results.length} of ${inView.length}` : inView.length }} {{ inView.length === 1 ? "tab" : "tabs" }}</span>
                    <button v-if="filtered" class="btn btn-secondary" @click="clearFilters">Clear filters</button>
                </search>

                <fieldset v-if="state.custom" class="custom-tuning">
                    <legend>Custom tuning, from the lowest string to the highest</legend>
                    <label>
                        Strings
                        <select class="form-select form-select-sm" :value="customNotes.length" @change="state.tuning = standardTunings[Number(($event.target as HTMLSelectElement).value)].join()">
                            <option v-for="count in Object.keys(standardTunings)" :key="count">{{ count }}</option>
                        </select>
                    </label>
                    <label v-for="index in customNotes.map((_, i) => i).reverse()" :key="index">
                        {{ stringName(index) }}
                        <select class="form-select form-select-sm" :value="customNotes[index]" @change="setString(index, ($event.target as HTMLSelectElement).value)">
                            <option v-for="note in 61" :key="note" :value="note + 11">{{ noteName(note + 11) }}</option>
                        </select>
                    </label>
                </fieldset>

                <div v-if="unread.length && view !== 'trash'" class="alert alert-info d-flex flex-wrap align-items-center gap-2 my-2">
                    {{ unread.length }} {{ unread.length === 1 ? "tab has" : "tabs have" }} not been read yet, so the filters do not find {{ unread.length === 1 ? "it" : "them" }}.
                    <button class="btn btn-sm btn-primary" :disabled="reading > 0" @click="readTracks">{{ reading ? `Reading… ${reading} left` : "Read tracks" }}</button>
                </div>

                <table v-if="results.length" class="songs">
                    <thead>
                        <tr>
                            <th scope="col" class="star"><span class="visually-hidden">Favorite</span></th>
                            <th scope="col">Title</th>
                            <th scope="col" class="wide tracks">Tracks</th>
                            <th scope="col" class="wide">Tuning</th>
                            <th scope="col" class="wide">Level</th>
                            <th scope="col" class="wide">Opened</th>
                            <th scope="col" :class="view"><span class="visually-hidden">Actions</span></th>
                        </tr>
                    </thead>
                    <tbody @mouseleave="pointed = undefined" @focusout="pointed = undefined">
                        <template v-for='{ entry, heading: folder, matches } in rows' :key="entry.id">
                            <tr v-if="folder" class="folder">
                                <th colspan="7" scope="colgroup">{{ folder }}</th>
                            </tr>
                            <SongRow :entry="entry" :matches="matches" @mouseenter="pointed = entry" @focusin="pointed = entry" @fav="toggleFav(entry)">
                                <template v-if='view === "trash"'>
                                    <button class="btn btn-sm btn-primary" @click="run(`Could not restore “${nameOf(entry)}”.`, () => library.restoreSong(entry.id), 'Restored')">Restore</button>
                                    <button class="btn btn-sm btn-danger" @click="purge(entry)">Delete permanently</button>
                                </template>
                                <template v-else-if='view === "list" && state.sort === "list" && !filtered'>
                                    <button class="btn btn-sm btn-secondary" :disabled="inView[0] === entry" @click="moveEntry(entry, -1)" aria-label="Move up">↑</button>
                                    <button class="btn btn-sm btn-secondary" :disabled="inView[inView.length - 1] === entry" @click="moveEntry(entry, 1)" aria-label="Move down">↓</button>
                                </template>
                                <template v-if='view !== "trash"' #menu>
                                    <router-link :to="`/tab/${entry.id}/edit/info`">Details</router-link>
                                    <button type="button" @click="choosing = entry">Lists…</button>
                                    <button v-if='view === "list"' type="button" @click="removeFromList(entry)">Remove from this list</button>
                                    <button type="button" @click="duplicate(entry)">Duplicate</button>
                                    <button type="button" @click="download(entry, false)">Original file ({{ entry.originalFilename.split(".").pop()!.toUpperCase() }})</button>
                                    <button type="button" @click="download(entry, true)">Song with media (GPC)</button>
                                    <button type="button" @click="exporting = entry.id">Export…</button>
                                    <button type="button" class="danger" @click="remove(entry)">Move to trash</button>
                                </template>
                            </SongRow>
                        </template>
                    </tbody>
                </table>

                <button v-if="results.length > state.limit" class="btn btn-secondary w-100 my-3" @click="state.limit += PAGE">
                    Show {{ Math.min(PAGE, results.length - state.limit) }} more
                </button>

                <div v-if="!results.length" class="empty-state">
                    <h2>{{ filtered ? "No tabs match these filters" : "Nothing here yet" }}</h2>
                    <p v-if="!filtered && view !== 'trash'" class="text-muted">Drop a tab file here to open it.</p>
                    <router-link v-if='view !== "trash"' to="/new-tab" class="btn btn-primary">Create or import a tab</router-link>
                </div>
            </main>
        </div>

        <ListsDialog v-if="choosing" :id="choosing.id" :name="nameOf(choosing)" @changed="refresh" @close="choosing = undefined" />
        <ExportDialog v-if="exporting" :id="exporting" @close="exporting = ''" />
    </div>
</template>

<style scoped lang="scss">
.columns {
    display: flex;
    gap: 20px 48px;
    padding: 26px var(--gutter) 48px;
}

nav {
    flex: 0 0 200px;
    display: flex;
    flex-direction: column;

    a {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        min-height: 44px;
        border-bottom: 2px solid transparent;
        overflow-wrap: anywhere;

        span {
            color: var(--muted);
            font-weight: 400;
        }
        &:hover {
            text-decoration: underline;
            text-underline-offset: 4px;
        }
        &.router-link-exact-active {
            border-color: var(--mark);
            font-weight: 700;
        }
    }

    form {
        display: flex;
        gap: 6px;
        margin-top: 8px;

        .form-control {
            padding-inline: 10px;
        }
        .btn {
            --bs-btn-padding-x: .6rem;
            flex: none;
        }
    }
}

.lists {
    margin-top: 24px;
}

.location {
    margin: 24px 0 8px;
    color: var(--muted);
    font-size: .87rem;
    overflow-wrap: anywhere;
}

main {
    flex: 1;
    min-width: 0;
}

.heading {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-bottom: 18px;

    h1 {
        margin: 0 14px 0 0;
    }
}

.filters {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 20px;
    margin-bottom: 10px;

    label {
        display: flex;
        align-items: center;
        gap: 8px;
    }
    select {
        width: auto;
        max-width: 170px;
        height: 44px;
    }
}

.instruments {
    display: flex;
    flex-wrap: wrap;

    button {
        min-height: 44px;
        margin-right: -1px;
        padding: 0 16px;
        border: 1px solid var(--ink);
        background: none;
        color: var(--ink);

        &:hover {
            background: var(--raised);
        }
        &[aria-pressed="true"] {
            background: var(--ink);
            color: var(--canvas);
        }
    }
}

.result-count {
    margin-left: auto;
    color: var(--muted);
}

.custom-tuning {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    margin: 16px 0;
    legend {
        font-size: 1rem;
    }
    label {
        font-size: .87rem;
    }
}

.songs {
    width: 100%;
    border-collapse: separate;
    border-spacing: 0;

    thead th {
        padding: 10px 12px 10px 0;
        border-bottom: 2px solid var(--ink);
        font-weight: 600;
    }
    .star {
        width: 57px;
    }
    .wide {
        width: 12%;
    }
    .tracks {
        width: 19%;
    }
}

.folder th {
    padding: 22px 0 8px;
    border-bottom: 1px solid var(--line);
    font-weight: 700;
}

.empty-state {
    margin-top: 28px;
}

@media (max-width: 900px) {
    .columns {
        flex-direction: column;
    }
    nav {
        flex: none;
        flex-flow: row wrap;
        gap: 0 20px;
    }
    .lists {
        display: contents;
    }
    nav form,
    .location {
        width: 100%;
        margin: 8px 0 0;
    }
    main {
        width: 100%;
    }
    .songs .wide {
        display: none;
    }
    .songs .star {
        width: 44px;
    }
}
</style>
