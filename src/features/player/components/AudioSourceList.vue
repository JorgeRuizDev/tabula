<script setup lang="ts">
/** What plays the song: the synthesizer, the backing track of the file, a video or a recording (the Audio panel). */
interface Video {
    videoID: string;
}
interface Recording {
    filename: string;
}

const props = defineProps<{
    songId: string | number;
    /** "synth", "none", "backingTrack", "youtube-<id>" or "audio-<file name>" */
    current: string;
    hybrid: boolean;
    /** The state of the Rust engine, while it is the one chosen */
    engineState: string;
    hasBackingTrack: boolean;
    videos: Video[];
    recordings: Recording[];
    /** The recording in use has marks that can be edited */
    canEditMarks: boolean;
}>();
const emit = defineEmits<{ synth: [rust: boolean]; backingTrack: []; source: [source: string]; marks: []; close: [] }>();

const isSynth = (rust: boolean) => props.current === "synth" && props.hybrid === rust;
</script>

<template>
    <div class="audio-list list">
        <div class="p-2 text-end list-header">
            <button class="btn-close" aria-label="Close" @click="emit('close')"></button>
        </div>

        <button type="button" class="audio item" :class="{ active: isSynth(false) }" @click="emit('synth', false)">
            <div class="name">Synth</div>
        </button>
        <button type="button" class="audio item" :class="{ active: isSynth(true) }" title="Modelled instruments in Rust. SoundFont plays what they do not cover."
            @click="emit('synth', true)">
            <div class="name">Synth · Rust</div>
            <small v-if="isSynth(true)" class="ms-2">{{ engineState || "Preparing" }}</small>
        </button>
        <button v-if="hasBackingTrack" type="button" class="audio item" :class="{ active: current === 'backingTrack' }" @click="emit('backingTrack')">
            <div class="name">Embedded Backing Track</div>
        </button>
        <button v-for="{ videoID } in videos" :key="videoID" type="button" class="audio item" :class="{ active: current === `youtube-${videoID}` }"
            @click="emit('source', `youtube-${videoID}`)">
            <div class="name">Youtube: {{ videoID }}</div>
        </button>
        <button v-for="{ filename } in recordings" :key="filename" type="button" class="audio item" :class="{ active: current === `audio-${filename}` }"
            @click="emit('source', `audio-${filename}`)">
            <div class="name">{{ filename }}</div>
        </button>
        <button type="button" class="audio item" :class="{ active: current === 'none' }" @click="emit('source', 'none')">
            <div class="name">No Audio (Mute)</div>
        </button>

        <button v-if="canEditMarks" type="button" class="btn btn-secondary ms-4 mt-3" @click="emit('marks')">Sync marks…</button>
        <div class="ms-4 me-4 mt-3 mb-3">
            <router-link :to="`/tab/${songId}/edit?section=youtube`">Add YouTube video</router-link>
            <router-link class="ms-3" :to="`/tab/${songId}/edit/audio`">Audio files</router-link>
        </div>
    </div>
</template>

<style scoped>
.audio-list {
    padding: 12px 16px 16px;
}
/* One button per source, the chosen one in the accent color */
.item {
    display: block;
    width: 100%;
    margin-bottom: 2px;
    padding: 12px;
    border: 0;
    background: var(--raised);
    color: var(--ink);
    text-align: left;
}
.item:hover {
    background: var(--edge);
}
.item.active {
    background: var(--accent);
    color: var(--on-accent);
}
</style>
