<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { generalError } from "../app.ts";
import { searchLibrary } from "../../features/library/order.ts";
import { shownLists } from "../../features/library/shown-lists.ts";
import { library } from "../../features/library/library.ts";
import { openTuner, tuner } from "../../features/tuner/state.ts";
import { APP_NAME } from "@/shared/brand.ts";
// Inline, so that it takes the colours of the theme
import logo from "../../../public/icons/logo.svg?raw";

/** The way to the rest of the application. Over a score it takes one line, and its settings open there. */
withDefaults(defineProps<{ libraryPath?: string; settings?: boolean; isSong?: boolean }>(), { libraryPath: "/" });
defineEmits<{ settings: [] }>();

const route = useRoute();
const router = useRouter();
const query = ref("");

function search() {
    if (!query.value.trim()) return;
    searchLibrary(query.value.trim());
    router.push("/");
}

onMounted(async () => {
    shownLists.value = await library.listLists().catch((error) => (generalError(error), []));
});
</script>

<template>
    <header class="top-bar" :class="{ site: !isSong }">
        <router-link class="brand" to="/" :aria-label="APP_NAME" v-html="logo" />
        <nav aria-label="Main">
            <router-link class="library-link" :to="libraryPath">Library</router-link>
            <router-link to="/recent">Recent</router-link>
            <router-link to="/favorites">Favorites</router-link>
            <router-link v-for="list in shownLists" :key="list.id" :to="`/list/${list.id}`">{{ list.name }}</router-link>
        </nav>
        <!-- The library searches as it is written -->
        <div v-if="route.meta.library" id="library-search" class="search"></div>
        <form v-else class="search" role="search" @submit.prevent="search" @keydown.enter.stop>
            <input v-model="query" type="search" class="form-control" placeholder="Title, artist, arrangement or folder" aria-label="Search the library" />
        </form>
        <button type="button" class="settings-button tuner-button" :aria-expanded="tuner.isOpen" aria-label="Tuner"
            @click="openTuner"><font-awesome-icon icon="gauge-simple" /> <span>Tuner</span></button>
        <button v-if="isSong" type="button" class="settings-button" :aria-expanded="settings" aria-label="Settings"
            @click="$emit('settings')"><font-awesome-icon icon="gear" /> <span>Settings</span></button>
        <router-link v-else class="settings-button" to="/settings"><font-awesome-icon icon="gear" /> <span>Settings</span></router-link>
        <router-link v-if="!isSong" class="settings-button" to="/community"><font-awesome-icon icon="users" /> <span>Community</span></router-link>
        <slot />
        <router-link class="add" to="/new-tab" aria-label="Add a tab"><font-awesome-icon icon="plus" /> <span>Add a tab</span></router-link>
    </header>
</template>

<style scoped lang="scss">
.top-bar {
    display: flex;
    align-items: center;
    gap: 4px 8px;
    padding: 5px var(--gutter);
    border-bottom: 1px solid var(--line);
}

.brand {
    display: inline-flex;
    flex: none;
    align-items: center;
    margin-right: 14px;

    :deep(svg) {
        width: 142px;
        height: 30px;
    }
}

nav {
    display: flex;
    flex: 1;
    min-width: 0;
    overflow-x: auto;
    scrollbar-width: none;
}

nav a,
.settings-button,
.add {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    padding: 0 12px;
    border: 0;
    background: none;
    color: var(--ink);
    font-weight: 500;
    white-space: nowrap;

    &:hover {
        text-decoration: underline;
        text-underline-offset: 5px;
    }
    // The bar cuts what is out of it
    &:focus-visible {
        outline-offset: -3px;
    }
}

.search {
    flex: 0 1 220px;

    :deep(.form-control) {
        width: 100%;
        height: 44px;
        border-radius: 3px;
    }
}

.site {
    padding-block: 6px;

    .search {
        flex-basis: 360px;

        :deep(.form-control) {
            font-size: 1rem;
        }
    }
    nav a {
        border-bottom: 3px solid transparent;

        &.router-link-exact-active {
            border-color: var(--mark);
            font-weight: 700;
        }
    }
}

.add {
    padding: 0 16px;
    border-radius: 3px;
    background: var(--ink);
    color: var(--canvas);
    font-weight: 700;
}

@media (max-width: 860px) {
    .top-bar:not(.site) .search,
    .top-bar:not(.site) :is(.settings-button, .add) span {
        display: none;
    }
    .brand {
        margin-right: 4px;

        :deep(svg) {
            width: 123px;
            height: 26px;
        }
    }
    .top-bar:not(.site) :is(.settings-button, .add) {
        justify-content: center;
        width: 44px;
        padding: 0;
    }
    .site {
        flex-wrap: wrap;

        .brand {
            margin-right: auto;

            :deep(svg) {
                width: 142px;
                height: 30px;
            }
        }
        .search {
            order: 1;
            flex: 1 0 100%;
        }
        nav {
            order: 2;
            flex: 1 0 100%;
        }
        .svg-inline--fa {
            display: none;
        }
    }
}
</style>
