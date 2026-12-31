<script setup lang="ts">
import { computed } from "vue";
import type { Entry } from "../catalog.ts";
import { dayLabel, readLastPractice } from "../last-practice.ts";

/** The song under the pointer or, without one, the last that was opened, with what was being played. */
const props = defineProps<{ entry: Entry }>();

const last = computed(() => readLastPractice(props.entry.id));
const day = computed(() => dayLabel(props.entry.lastAccessAt ?? "").replace(/^(Today|Yesterday)$/, (word) => word.toLowerCase()).replace(/^(?=\d)/, "on "));
const summary = computed(() => {
    if (!props.entry.lastAccessAt) return "You have not opened it yet.";
    if (!last.value) return `You opened it ${day.value}.`;
    const { from, to, bpm } = last.value;
    const place = !to ? `You were at bar ${from}` : to === from ? `You left bar ${from} looping` : `You left bars ${from}–${to} looping`;
    return `${place} at ${bpm} BPM, ${day.value}.`;
});

const GAP = 13;
const TOP = 30;
const bars = computed(() => {
    const preview = last.value?.preview;
    if (!preview) return [];
    const place = (x: number) => 8 + x * 90 + "%";
    return preview.bars.map(({ chords, beats }) => ({
        width: Math.max(165, beats.length * 24),
        chords: chords.map(({ x, name }) => ({ name, left: place(x) })),
        notes: beats.flatMap(({ x, notes }) => notes.map(([string, text]) => ({ text, left: place(x), top: TOP + string * GAP + "px" }))),
        stems: beats.filter(({ stem }) => stem).map(({ x }) => place(x)),
        beams: beats.flatMap(({ x, beam }, i) => beam && beats[i + 1] ? [{ left: place(x), width: (beats[i + 1].x - x) * 90 + "%" }] : []),
    }));
});
const strings = computed(() => last.value?.preview?.strings ?? 6);
const height = computed(() => (strings.value - 1) * GAP);
</script>

<template>
    <section class="keep-practicing" aria-label="Keep practicing">
        <div class="what">
            <h2>{{ entry.title }}</h2>
            <p class="by">{{ [entry.artist, entry.arrangement].filter(Boolean).join(" · ") || "Unknown artist" }}</p>
            <p>{{ summary }}</p>
            <router-link class="go" :to="`/tab/${entry.id}`">{{ entry.lastAccessAt ? "Keep practicing" : "Open the song" }}</router-link>
        </div>
        <div v-if="bars.length" class="bars" aria-hidden="true">
            <div v-for="(bar, i) in bars" :key="i" class="bar" :style='{ flexBasis: bar.width + "px", height: height + TOP + 46 + "px" }'>
                <span v-for="chord in bar.chords" :key="chord.left" class="chord" :style="{ left: chord.left }">{{ chord.name }}</span>
                <span class="lines" :style='{ height: height + 1 + "px" }'></span>
                <span v-for="left in bar.stems" :key="left" class="stem" :style='{ left, top: height + TOP + 14 + "px" }'></span>
                <span v-for="beam in bar.beams" :key="beam.left" class="beam" :style='{ ...beam, top: height + TOP + 31 + "px" }'></span>
                <span v-for="note in bar.notes" :key="note.left + note.top" class="note" :style="{ left: note.left, top: note.top }">{{ note.text }}</span>
            </div>
        </div>
    </section>
</template>

<style scoped lang="scss">
.keep-practicing {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 24px 56px;
    // The same for every song, so that the list does not move under the pointer
    min-height: 268px;
    padding: 24px var(--gutter);
    background: var(--band);
    color: var(--on-band);
}

.what {
    flex: 1 1 300px;
    min-width: 0;
}

h2 {
    margin: 0;
    font-size: clamp(1.9rem, 3vw, 2.4rem);
    line-height: 1.05;
    overflow-wrap: anywhere;

    // It changes with the row under the pointer, which has the whole title and must not move
    @media (hover: hover) and (min-width: 768px) {
        display: -webkit-box;
        overflow: hidden;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
    }
}

p {
    margin: 4px 0 18px;
    font-size: 1.07rem;
}

.by {
    margin: 8px 0 0;
    font-weight: 600;
    overflow-wrap: anywhere;
}

.go {
    display: inline-flex;
    align-items: center;
    min-height: 48px;
    padding: 0 24px;
    border-radius: 3px;
    background: var(--play);
    color: #ffffff;
    font-size: 1rem;
    font-weight: 700;

    &:hover {
        background: #b32512;
    }
}

.bars {
    flex: 2 1 300px;
    min-width: 0;
    display: flex;
    overflow: hidden;
}

.bar {
    position: relative;
    flex: 1 0 165px;

    span {
        position: absolute;
    }
}

.chord {
    top: 0;
    transform: translateX(-30%);
    font-size: 1.1rem;
    font-weight: 700;
}

.lines {
    top: 38px;
    right: 0;
    left: 0;
    border-left: 1px solid var(--on-band);
    background: repeating-linear-gradient(to bottom, #55796b 0 1px, transparent 1px 13px);
}

.note {
    transform: translateX(-50%);
    padding: 0 3px;
    background: var(--band);
    font-weight: 700;
    line-height: 17px;
}

.stem {
    width: 1.5px;
    height: 20px;
    background: var(--on-band);
}

.beam {
    height: 4px;
    background: var(--on-band);
}
</style>
