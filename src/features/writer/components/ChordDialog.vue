<script setup lang="ts">
/** Naming the chord of a beat, and writing it with one of the ways it is played */
import { computed, onMounted, ref } from "vue";
import * as chords from "../chords.ts";
import FretDiagram from "./FretDiagram.vue";
import WriterModal from "./WriterModal.vue";
import type { Place } from "../score-ops.ts";

const props = defineProps<{
    place: Place;
    /** The name the beat has, if any */
    name: string;
    /** Whether its diagram shows over the score */
    diagram: boolean;
    /** Open notes from the lowest string */
    tuning: number[];
    /** The chord the notes of the beat make, null when they make none */
    detect: () => string | null;
}>();
const emit = defineEmits<{
    close: [];
    /** Only the name, with its diagram or not. An empty name takes the chord out. */
    name: [name: string, diagram: boolean];
    /** The name, and the beat played with these frets (-1: string not played) */
    fingering: [name: string, frets: number[]];
    problem: [text: string];
}>();

const name = ref(props.name);
const diagram = ref(props.diagram);
const input = ref<HTMLInputElement>();

const fullName = computed(() => chords.chordName(name.value) ?? name.value.trim());
const unknown = computed(() => !!name.value.trim() && !chords.parseChord(name.value));
const choices = computed(() => props.tuning.length >= 3 ? chords.fingerings(name.value, props.tuning).slice(0, 12) : []);

const fretsText = (frets: number[]) => frets.map((fret) => fret < 0 ? "x" : fret).join(" ");

onMounted(() => input.value?.focus());

function detect() {
    const found = props.detect();
    if (found) name.value = found;
    else emit("problem", "The notes of this beat do not make a chord that can be named");
}
</script>

<template>
    <WriterModal @close="emit('close')">
        <form class="confirm chord-dialog" role="dialog" aria-modal="true" aria-label="Chord" @submit.prevent="emit('name', fullName, diagram)">
            <h2>Chord at bar {{ place.bar + 1 }}, beat {{ place.beat + 1 }}</h2>
            <label class="field">
                <span>Name, such as Am7, Cmaj7 or D/F#</span>
                <span class="name-row">
                    <input ref="input" v-model="name" class="form-control" autocomplete="off">
                    <button type="button" class="btn btn-outline-secondary" title="Name it from the notes of the beat (Shift+A)" @click="detect">Detect</button>
                </span>
                <small v-if="unknown">This name is written as it is, but its fingerings cannot be found.</small>
            </label>
            <label class="check"><input v-model="diagram" type="checkbox"> Show its diagram over the score</label>
            <div v-if="choices.length" class="choices">
                <span>Write it in the beat, played as (Alt+F goes through them later):</span>
                <div class="grid">
                    <button v-for="(frets, i) in choices" :key="i" type="button" class="choice" :title="fretsText(frets)" @click="emit('fingering', fullName, frets)">
                        <FretDiagram :strings="tuning.length" :frets="frets" :label="`${fullName} ${fretsText(frets)}`" />
                    </button>
                </div>
            </div>
            <div class="buttons">
                <button type="button" class="btn btn-outline-danger me-auto" @click="emit('name', '', false)">Remove</button>
                <button type="button" class="btn btn-secondary" @click="emit('close')">Cancel</button>
                <button type="submit" class="btn btn-primary">Name only</button>
            </div>
        </form>
    </WriterModal>
</template>

<style scoped lang="scss">
.chord-dialog {
    width: min(640px, calc(100vw - 24px));
}
.name-row {
    display: flex;
    gap: 6px;
    input {
        flex: 1;
        min-width: 0;
    }
    .btn {
        flex: none;
        white-space: nowrap;
    }
}
.check {
    display: flex;
    gap: 8px;
    align-items: center;
    input {
        width: 18px;
        height: 18px;
        margin: 0;
        accent-color: var(--ink);
    }
}
.grid {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 6px;
}
.choice {
    padding: 4px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: none;
    color: var(--ink);
    &:hover,
    &:focus-visible {
        border-color: var(--accent);
        background: var(--raised);
    }
}
</style>
