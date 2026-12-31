<script setup lang="ts">
import { FontAwesomeIcon } from "../../../app/icon.ts";

/**
 * The name of the song and what can be done with it, over the score. Compact while the score is scrolled:
 * one line with what is used while playing, and the rest comes back when scrolling up.
 */
defineProps<{
    song: { id?: string; title?: string; artist?: string; arrangement?: string; fav?: boolean };
    songId: string | number;
    libraryPath: string;
    /** The songs before and after this one in the list it was opened from */
    neighbors: { previous?: string; next?: string };
    keySignature: string;
    compact: boolean;
    /** The score is there, so its actions can be used */
    ready: boolean;
    writing: boolean;
    settingsOpen: boolean;
    /** Beginner mode (R78) is on */
    beginner: boolean;
    /** An earlier state of the score, opened from its history: nothing of it can be changed */
    readOnly?: boolean;
}>();
const emit = defineEmits<{ favorite: []; lists: []; edit: []; export: []; settings: []; beginner: []; history: [] }>();
</script>

<template>
    <div class="heading" :class="{ compact }">
        <router-link class="compact-only back" :to="libraryPath" aria-label="Library">
            <FontAwesomeIcon icon="arrow-left" />
        </router-link>
        <div class="names">
            <h1>{{ song.title }}</h1>
            <h2 v-if="song.artist || song.arrangement">
                <router-link v-if="song.artist" :to="{ name: 'artist', params: { artist: song.artist } }">{{ song.artist }}</router-link>
                <span v-if="song.arrangement">{{ song.artist ? " · " : "" }}{{ song.arrangement }}</span>
            </h2>
            <div v-if="keySignature" class="key-signature badge bg-secondary">{{ keySignature }}</div>
        </div>
        <div v-if="ready && !readOnly" class="song-actions">
            <button type="button" :aria-pressed="!!song.fav" aria-label="Favorite" @click="emit('favorite')">
                <FontAwesomeIcon :icon="[song.fav ? 'fas' : 'far', 'star']" /> <span>Favorite</span>
            </button>
            <!-- Also in the compact header: on a phone it is the way into the neck and out of it -->
            <button v-if="!writing" type="button" :aria-pressed="beginner" aria-label="Beginner" title="Beginner mode: a fixed neck where the notes and chords come to you (B)"
                @click="emit('beginner')">
                <FontAwesomeIcon icon="gamepad" /> <span>Beginner</span>
            </button>
            <button type="button" class="secondary" aria-label="Lists" @click="emit('lists')"><FontAwesomeIcon icon="list" /> <span>Lists</span></button>
            <button type="button" class="secondary" aria-label="Sync and video" title="Edit the video, the sync with the score and the cues" @click="emit('edit')">
                <FontAwesomeIcon icon="stopwatch" /> <span>Sync & video</span>
            </button>
            <router-link v-if="writing" class="secondary" :to="`/tab/${songId}`" aria-label="Back to rehearsal" title="Back to rehearsal, keeping the draft (E)">
                <FontAwesomeIcon icon="play" /> <span>Rehearse</span>
            </router-link>
            <router-link v-else class="secondary" :to="`/tab/${songId}/write`" aria-label="Score" title="Write notes and rhythm in the score file">
                <FontAwesomeIcon icon="guitar" /> <span>Score</span>
            </router-link>
            <button type="button" class="secondary" aria-label="File history" title="Every state of the score file: listen to one, download it or restore it" @click="emit('history')">
                <FontAwesomeIcon icon="clock-rotate-left" /> <span>History</span>
            </button>
            <router-link class="secondary" :to="`/tab/${songId}/edit/info`" title="Title, artist, arrangement and the other details">Details</router-link>
            <button type="button" class="secondary" aria-label="Export" @click="emit('export')"><FontAwesomeIcon icon="arrow-up-from-bracket" /> <span>Export</span></button>
            <router-link v-if="neighbors.previous" :to="`/tab/${neighbors.previous}`" aria-label="Previous song">
                <FontAwesomeIcon icon="chevron-left" /> <span>Previous</span>
            </router-link>
            <router-link v-if="neighbors.next" :to="`/tab/${neighbors.next}`" aria-label="Next song"><span>Next</span> <FontAwesomeIcon icon="chevron-right" /></router-link>
            <button type="button" class="compact-only" :aria-expanded="settingsOpen" aria-label="Settings" @click="emit('settings')"><FontAwesomeIcon icon="gear" /></button>
        </div>
    </div>
</template>

<style scoped lang="scss">
.heading {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px 32px;
    margin: 0 var(--gutter) 14px;
    padding: 12px 0;
    border-bottom: 2px solid var(--ink);
}

.names {
    flex: 1 1 340px;
    min-width: 0;
}

h1 {
    margin: 0;
    font-size: clamp(1.6rem, 2.6vw, 2.2rem);
    font-weight: 750;
    line-height: 1.1;
}

h2 {
    margin: 4px 0 0;
    color: var(--muted);
    font-size: 1rem;
    font-weight: 400;

    a {
        color: inherit;
        text-decoration: underline;
        text-underline-offset: 3px;
    }
}

.key-signature {
    margin-top: 6px;
}

/* Square buttons with an icon, and their name when there is room */
.song-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;

    > * {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        min-width: 44px;
        min-height: 44px;
        padding: 0 12px;
        border: 1px solid var(--edge);
        border-radius: 3px;
        background: none;
        color: var(--ink);

        &:hover {
            background: var(--raised);
        }
    }
}

.compact-only {
    display: none;
}

.song-actions > [aria-label="Beginner"][aria-pressed="true"] {
    border-color: var(--accent);
    background: var(--accent);
    color: var(--on-accent);
}

@media (max-width: 680px) {
    .song-actions span {
        display: none;
    }
}

/* One line: the names cut short, and only the actions used while playing */
.compact {
    flex-wrap: nowrap;
    gap: 8px;
    margin-bottom: 0;
    padding: 4px 0;
    border-bottom: 0;

    .names {
        display: flex;
        flex: 1 1 auto;
        align-items: baseline;
        gap: 10px;
        white-space: nowrap;
    }
    h1,
    h2 {
        flex: 0 1 auto;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
    }
    h1 {
        font-size: 1.1rem;
    }
    h2 {
        margin: 0;
        font-size: 0.9rem;
    }
    .key-signature {
        flex: none;
        margin: 0;
    }
    .song-actions {
        flex: none;
        flex-wrap: nowrap;
        gap: 2px;

        > * {
            min-width: 40px;
            min-height: 40px;
            padding: 0 8px;
            border-color: transparent;
        }
        span,
        .secondary {
            display: none;
        }
    }
    .compact-only {
        display: inline-flex;
    }
    .back {
        flex: none;
        align-items: center;
        justify-content: center;
        min-width: 40px;
        min-height: 40px;
        margin-left: -8px;
        border-radius: 3px;
        color: var(--ink);

        &:hover {
            background: var(--raised);
        }
    }
}

@media (max-width: 680px) {
    .compact h2 {
        display: none;
    }
}
</style>
