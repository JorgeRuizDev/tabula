<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from "vue";
import { type CatalogTrack, type Entry, family, shortTuning, tuningLabel } from "../catalog.ts";
import { useRouter } from "vue-router";
import { dayLabel } from "../last-practice.ts";

/** One arrangement of the library. `matches` are the tracks that the filters found. */
const props = defineProps<{ entry: Entry; matches: CatalogTrack[] }>();
defineEmits<{ fav: [] }>();
defineSlots<{ default: () => unknown; menu?: () => unknown }>();

const contents = { tab: "", score: "Score", chords: "Chords" };
interface Names {
    text: string;
    /** How many are left out */
    rest: number;
    all: string;
}
/** Only the first names of a column: a band can have twenty of them. */
function shorten(names: string[], shownCount: number, empty: string): Names {
    const write = (some: string[]) => some.join(", ").replace(/^./, (letter) => letter.toUpperCase());
    const shown = names.slice(0, shownCount);
    return { text: write(shown) || empty, rest: names.length - shown.length, all: write(names) };
}
const instruments = computed(() => {
    const counts = new Map<string, number>();
    for (const track of props.entry.tracks ?? []) counts.set(family(track), (counts.get(family(track)) ?? 0) + 1);
    return shorten([...counts].map(([name, count]) => name + (count > 1 ? " ×" + count : "")), 2, "Not read yet");
});
const kind = computed(() => props.entry.content ? contents[props.entry.content] : "");
const unique = (values: (string | undefined)[]) => shorten([...new Set(values.filter((value) => !!value) as string[])], 1, "–");
const tunings = computed(() => unique((props.entry.tracks ?? []).map(({ tuning }) => tuning.length ? shortTuning(tuning) : "")));
const songLevels = computed(() => unique((props.entry.tracks ?? []).map(({ level }) => level && level[0].toUpperCase() + level.slice(1))));

// With a single match, open it
const address = computed(() => `/tab/${props.entry.id}${props.matches.length === 1 ? `?track=${props.matches[0].index}` : ""}`);
const router = useRouter();

/** The whole row opens the song, except its own links and buttons and the text that is being selected. */
function openSong(event: MouseEvent) {
    if ((event.target as Element).closest("a, button, .menu") || getSelection()?.toString()) return;
    if (event.ctrlKey || event.metaKey || event.button === 1) {
        open(router.resolve(address.value).href, "_blank");
    } else if (event.button === 0) {
        router.push(address.value);
    }
}

const button = ref<HTMLButtonElement>();
const isOpen = ref(false);
const isUp = ref(false);

function onPointer(event: PointerEvent) {
    if (!button.value!.parentElement!.contains(event.target as Node)) close();
}
function close() {
    isOpen.value = false;
    document.removeEventListener("pointerdown", onPointer);
}
function toggle() {
    if (isOpen.value) return close();
    const { top, bottom } = button.value!.getBoundingClientRect();
    isUp.value = bottom + 340 > innerHeight && top > 340;
    isOpen.value = true;
    document.addEventListener("pointerdown", onPointer);
}
function escape() {
    if (!isOpen.value) return;
    close();
    button.value!.focus();
}
onBeforeUnmount(close);
</script>

<template>
    <tr class="song-row" :data-id="entry.id" @click="openSong" @auxclick="openSong">
        <td class="star">
            <button
                class="fav-btn"
                :class='{ "fav-active": entry.fav }'
                :aria-pressed="entry.fav"
                :aria-label="`Favorite: ${entry.title}`"
                @click='$emit("fav")'
            >
                <font-awesome-icon :icon='entry.fav ? "star" : ["far", "star"]' />
            </button>
        </td>

        <th scope="row" class="song">
            <router-link class="info" :to="address">
                <span class="title">{{ entry.title }}</span>
                <span v-if="entry.arrangement" class="arrangement">{{ entry.arrangement }}</span>
            </router-link>
            <div class="details">
                <router-link v-if="entry.artist" :to="{ name: 'artist', params: { artist: entry.artist } }">{{ entry.artist }}</router-link>
                <span v-if="kind">{{ kind }}</span>
                <span class="narrow" :title="instruments.all">{{ instruments.text }}<span v-if="instruments.rest" class="rest">+{{ instruments.rest }}</span></span>
            </div>
            <ul v-if="matches.length" class="matches" aria-label="Matching tracks">
                <li v-for="track in matches" :key="track.index">
                    <router-link :to="`/tab/${entry.id}?track=${track.index}`">{{ track.name || family(track) }}</router-link>
                    <span>{{ [track.tuning.length ? tuningLabel(track.tuning) : "", track.level ?? "level unknown"].filter(Boolean).join(" · ") }}</span>
                </li>
            </ul>
        </th>

        <td v-for="(names, i) in [instruments, tunings, songLevels]" :key="i" class="wide" :title="names.all">
            <span class="names"><span class="shown">{{ names.text }}</span><span v-if="names.rest" class="rest">+{{ names.rest }}</span></span>
        </td>
        <td class="wide">{{ entry.lastAccessAt ? dayLabel(entry.lastAccessAt) : "–" }}</td>

        <td class="actions">
            <div role="group" :aria-label="`Actions for ${entry.title}`" @keydown.esc="escape">
                <slot />
                <template v-if="$slots.menu">
                    <button ref="button" type="button" class="more" :aria-expanded="isOpen" :aria-label="`More actions for ${entry.title}`" @click="toggle">
                        <font-awesome-icon icon="ellipsis" />
                    </button>
                    <div v-if="isOpen" class="menu" :class="{ up: isUp }" @click="close">
                        <slot name="menu" />
                    </div>
                </template>
            </div>
        </td>
    </tr>
</template>

<style scoped lang="scss">
td,
th {
    padding: 8px 12px 8px 0;
    border-bottom: 1px solid var(--line);
    font-weight: 400;
}

.song-row {
    cursor: pointer;
}

// In one line, and what is left out is always counted
.names {
    display: flex;
    gap: 6px;
    white-space: nowrap;
}

.shown {
    overflow: hidden;
    text-overflow: ellipsis;
}

.rest {
    flex: none;
    color: var(--muted);
}

.narrow .rest {
    margin-left: 6px;
}

.song-row:hover > * {
    background: var(--raised);
}

.star,
.actions {
    padding: 0;
}

.fav-btn,
.more {
    width: 44px;
    height: 52px;
    border: 0;
    background: none;
    color: var(--ink);
}

.fav-btn:not(.fav-active) {
    color: var(--edge);
}

.song {
    overflow-wrap: anywhere;
}

.info,
.info:hover {
    color: var(--ink);
}

.title {
    font-size: 1.07rem;
    font-weight: 700;
}

.arrangement {
    margin-left: 8px;
    color: var(--muted);
}

.info:hover .title {
    text-decoration: underline;
    text-underline-offset: 3px;
}

.details {
    display: flex;
    flex-wrap: wrap;
    gap: 0 12px;
    color: var(--muted);

    a {
        color: inherit;

        &:hover {
            color: var(--ink);
            text-decoration: underline;
        }
    }
}

.wide {
    max-width: 210px;
}

.narrow {
    display: none;
}

.matches {
    margin: 6px 0 0;
    padding: 0;
    list-style: none;
    color: var(--muted);

    a {
        margin-right: 8px;
        text-decoration: underline;
        text-underline-offset: 3px;
    }
}

.actions > div {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 6px;
}

.menu {
    position: absolute;
    z-index: 3;
    top: 48px;
    right: 0;
    width: 230px;
    padding: 6px 0;
    border-radius: 3px;
    background: #141414;
    box-shadow: 0 6px 24px #0005;

    &.up {
        top: auto;
        bottom: 48px;
    }

    > :deep(*) {
        display: flex;
        align-items: center;
        width: 100%;
        min-height: 44px;
        padding: 0 16px;
        border: 0;
        background: none;
        color: #ffffff;
        text-align: left;

        &:hover,
        &:focus-visible {
            background: #333331;
        }
        &:focus-visible {
            outline-offset: -3px;
        }
    }
    > :deep(.danger) {
        color: #ff9c8f;
    }
}

:root[data-bs-theme="dark"] .menu {
    background: #2b2b29;

    > :deep(:is(*:hover, *:focus-visible)) {
        background: #3c3c3a;
    }
}

@media (max-width: 900px) {
    .wide {
        display: none;
    }
    .narrow {
        display: inline;
    }
}
</style>
