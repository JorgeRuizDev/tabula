<script setup lang="ts">
import { audioContext } from "@/audio/context.ts";
import { hzOf } from "@/shared/music/pitch.ts";
import { clamp } from "@/shared/math.ts";
import { computed, onBeforeUnmount, ref, shallowRef, watch } from "vue";
import { CURVE_MS, factsOf, type MeasuredNote, type TrackExpression } from "../expression.ts";
import type { WrittenNote } from "../../sync/score-notes.ts";
import { addKey, applyShape, estimateShape, lengthOf, moveKey, rejectedPoints, removeKey, reviewState, type Shape, shapeAt, shapeOf, withTremolo, withVibrato } from "../pitch-shape.ts";

/** Corrections of the bends, vibrato and tremolo measured in a recording. Every change is staged at once. */
const props = defineProps<{
    expression: TrackExpression[];
    /** As it was saved, to go back to it */
    saved: TrackExpression[];
    track: number;
    trackName: string;
    /** The recording that is open */
    source: string;
    note: { bar: number; position: number } | null;
    notesOf: (track: number, bar: number) => WrittenNote[];
    barLength: (bar: number) => number;
}>();
const emit = defineEmits<{
    change: [expression: TrackExpression[]];
    focus: [bar: number, tick: number];
    play: [bar: number];
    source: [source: string];
    /** The recording whose notes are shown */
    shown: [source: string];
}>();

const sources = computed(() => props.expression.filter(({ track }) => track === props.track));
const chosen = ref("");
const current = computed(() => sources.value.find(({ source }) => source === chosen.value) ?? sources.value.find(({ source }) => source === props.source) ?? sources.value[0]);
const notes = computed(() => current.value?.notes ?? []);
const index = ref(0);
const measured = computed<MeasuredNote | undefined>(() => notes.value[Math.min(index.value, notes.value.length - 1)]);
const keyIndex = ref(-1);
/** The shape being dragged, before it is staged */
const dragging = shallowRef<Shape | null>(null);
const dragKey = ref(-1);
const graph = ref<HTMLDivElement>();
const notice = ref("");

const same = (a: MeasuredNote, b: MeasuredNote) => a.bar === b.bar && (a.pass ?? 0) === (b.pass ?? 0) && a.string === b.string && Math.abs(a.tick - b.tick) < 2;
const written = computed(() => {
    const note = measured.value;
    return note && props.notesOf(props.track, note.bar).find((item) => item.string === note.string && item.midi === note.midi && Math.abs(item.tick - note.tick) < 2);
});
const length = computed(() => measured.value ? lengthOf(measured.value) : 1000);
const shape = computed(() => dragging.value ?? (measured.value ? shapeOf(measured.value) : { keys: [[0, 0], [1000, 0]] } as Shape));
const toCheck = (note: MeasuredNote) => reviewState(note) === "check";
const checkCount = computed(() => notes.value.filter(toCheck).length);
const facts = computed(() => measured.value && written.value ? factsOf(measured.value, written.value) : []);
const isEdited = computed(() => !!measured.value?.flags.includes("edited"));

// A note picked in the score: the measured one closest to it in that bar
watch(() => props.note, (picked) => {
    if (!picked) return;
    const tick = picked.position * props.barLength(picked.bar);
    let best = -1;
    notes.value.forEach((note, i) => {
        if (note.bar !== picked.bar) return;
        if (best < 0 || Math.abs(note.tick - tick) < Math.abs(notes.value[best].tick - tick)) best = i;
    });
    if (best >= 0) {
        index.value = best;
        keyIndex.value = -1;
        notice.value = "";
    } else notice.value = `Nothing was measured in bar ${picked.bar + 1}.`;
}, { immediate: true });
watch(() => [props.track, chosen.value], () => index.value = 0);
watch(() => current.value?.source ?? "", (source) => emit("shown", source), { immediate: true });

function go(step: number, onlyToCheck = false) {
    if (!notes.value.length) return;
    let next = index.value;
    for (let i = 0; i < notes.value.length; i++) {
        next = (next + step + notes.value.length) % notes.value.length;
        if (!onlyToCheck || toCheck(notes.value[next])) break;
    }
    index.value = next;
    keyIndex.value = -1;
    notice.value = "";
    emit("focus", notes.value[next].bar, notes.value[next].tick);
}

/** The notes of this track and recording, replaced */
function stage(change: (notes: MeasuredNote[]) => MeasuredNote[], message = "") {
    const item = current.value;
    if (!item) return;
    const next = change(item.notes);
    const others = props.expression.filter((other) => other !== item);
    emit("change", next.length ? [...others, { ...item, notes: next }].sort((a, b) => a.track - b.track) : others);
    notice.value = message;
}

function commit(next: Shape, message = "") {
    const note = measured.value;
    if (!note) return;
    stage((all) => all.map((other) => other === note ? applyShape(note, next) : other), message);
}

function clean() {
    const note = measured.value;
    if (note) commit(estimateShape(note), "Made again from the clear readings.");
}

function cleanAll() {
    let count = 0;
    stage((all) =>
        all.map((note) => {
            if (note.flags.includes("edited") || note.curve.length < 6) return note;
            count++;
            return applyShape(note, estimateShape(note));
        })
    );
    notice.value = `${count} ${count === 1 ? "note" : "notes"} made again. Edited notes were left as they are.`;
}

function revert() {
    const note = measured.value;
    const before = note && props.saved.find(({ track, source }) => track === props.track && source === current.value?.source)?.notes.find((other) => same(other, note));
    if (!note || !before) return;
    stage((all) => all.map((other) => other === note ? before : other), "Back to the saved measurement.");
}

function forget() {
    const note = measured.value;
    if (!note) return;
    stage((all) => all.filter((other) => other !== note), "It will not be shown while rehearsing.");
    index.value = Math.max(0, index.value - 1);
}

// The graph: time across, cents up
const range = computed(() => {
    const values = [...(measured.value?.curve ?? []).filter((v): v is number => v !== null).filter((v) => Math.abs(v) <= 1200), ...shape.value.keys.map(([, c]) => c)];
    const low = Math.min(-50, ...values.map((v) => v - 30));
    const high = Math.max(250, ...values.map((v) => v + 40));
    return { low: Math.floor(low / 50) * 50, high: Math.ceil(high / 50) * 50 };
});
const W = 1000;
const H = 400;
const x = (ms: number) => (ms / length.value) * W;
const y = (cents: number) => ((range.value.high - clamp(cents, range.value.low, range.value.high)) / (range.value.high - range.value.low)) * H;
const grid = computed(() => {
    const lines = [];
    for (let c = Math.ceil(range.value.low / 100) * 100; c <= range.value.high; c += 100) {
        lines.push({ cents: c, y: y(c), top: `${(y(c) / H) * 100}%`, text: c === 0 ? "0" : `${c > 0 ? "+" : "−"}${Math.abs(c) / 200} tone` });
    }
    return lines;
});
const line = (points: [number, number | null][]) => {
    let d = "";
    let pen = false;
    for (const [ms, cents] of points) {
        if (cents === null) {
            pen = false;
            continue;
        }
        d += `${pen ? "L" : "M"}${x(ms).toFixed(1)} ${y(cents).toFixed(1)} `;
        pen = true;
    }
    return d;
};
const rawPath = computed(() => line((measured.value?.curve ?? []).map((cents, i) => [i * CURVE_MS, cents !== null && Math.abs(cents) > 1200 ? null : cents])));
const rejected = computed(() => measured.value ? rejectedPoints(measured.value.curve).map((i) => ({ x: x(i * CURVE_MS), y: y(measured.value!.curve[i]!) })) : []);
const shapePath = computed(() => {
    const points: [number, number][] = [];
    for (let ms = 0; ms <= length.value; ms += 5) points.push([ms, shapeAt(shape.value, ms)]);
    return line(points);
});
const writtenPath = computed(() => {
    const note = measured.value;
    const item = written.value;
    if (!note || !item?.bend) return "";
    return line(item.line.map(([tick, cents]) => [Math.max(0, (tick - note.late) / note.pace), cents]));
});
const vibratoBand = computed(() => shape.value.vibrato ? { x: x(shape.value.vibrato.from), w: Math.max(0, x(shape.value.vibrato.to) - x(shape.value.vibrato.from)) } : null);
const handles = computed(() =>
    shape.value.keys.map(([ms, cents], i) => ({
        i,
        left: `${(x(ms) / W) * 100}%`,
        top: `${(y(cents) / H) * 100}%`,
        label: `${pointName(i)}, ${ms} ms, ${cents} cents`,
    }))
);
const ticks = computed(() => {
    const step = length.value > 2400 ? 1000 : length.value > 1200 ? 400 : 200;
    const marks = [];
    for (let ms = 0; ms <= length.value; ms += step) marks.push({ ms, left: `${(ms / length.value) * 100}%` });
    return marks;
});

function pointName(i: number) {
    const count = shape.value.keys.length;
    if (i === 0) return "Start";
    if (i === count - 1) return "End";
    return `Point ${i + 1}`;
}

function placeOf(event: PointerEvent | MouseEvent) {
    const rect = graph.value!.getBoundingClientRect();
    const ms = ((event.clientX - rect.left) / rect.width) * length.value;
    const cents = range.value.high - ((event.clientY - rect.top) / rect.height) * (range.value.high - range.value.low);
    return { ms, cents };
}

function grab(event: PointerEvent, i: number) {
    event.preventDefault();
    keyIndex.value = i;
    dragKey.value = i;
    dragging.value = shape.value;
    graph.value!.setPointerCapture(event.pointerId);
}

function drag(event: PointerEvent) {
    if (dragKey.value < 0 || !dragging.value) return;
    const { ms, cents } = placeOf(event);
    // Shift keeps the time, to move only the height
    const key = dragging.value.keys[dragKey.value];
    dragging.value = moveKey(dragging.value, dragKey.value, event.shiftKey ? key[0] : ms, cents, length.value);
}

function drop() {
    if (dragKey.value < 0) return;
    const next = dragging.value;
    dragKey.value = -1;
    dragging.value = null;
    if (next && JSON.stringify(next.keys) !== JSON.stringify(measured.value && shapeOf(measured.value).keys)) commit(next);
}

function addPoint(event: MouseEvent) {
    if ((event.target as HTMLElement).closest("button")) return;
    const added = addKey(shape.value, placeOf(event).ms);
    if (added.index < 0) return;
    keyIndex.value = added.index;
    commit(added.shape);
}

function nudge(i: number, ms: number, cents: number) {
    const key = shape.value.keys[i];
    if (!key) return;
    keyIndex.value = i;
    commit(moveKey(shape.value, i, key[0] + ms, key[1] + cents, length.value));
}

function keyOnPoint(event: KeyboardEvent, i: number) {
    const moves: Record<string, [number, number]> = { ArrowUp: [0, 5], ArrowDown: [0, -5], ArrowLeft: [-CURVE_MS, 0], ArrowRight: [CURVE_MS, 0] };
    if (moves[event.key]) {
        const [ms, cents] = moves[event.key];
        nudge(i, ms * (event.shiftKey ? 5 : 1), cents * (event.shiftKey ? 4 : 1));
    } else if (event.key === "Delete" || event.key === "Backspace") {
        commit(removeKey(shape.value, i));
        keyIndex.value = -1;
    } else return;
    event.preventDefault();
    event.stopPropagation();
}

const selectedKey = computed(() => shape.value.keys[keyIndex.value]);

function setVibrato(change: Partial<NonNullable<Shape["vibrato"]>> | null) {
    commit(withVibrato(shape.value, change, length.value));
}
function setTremolo(change: Partial<NonNullable<Shape["tremolo"]>> | null) {
    commit(withTremolo(shape.value, change));
}

// The shape played by itself, on the pitch of the note
let audio: AudioContext | null = null;
let voice: OscillatorNode | null = null;
function hear() {
    const note = measured.value;
    if (!note) return;
    audio ??= audioContext();
    voice?.stop();
    const base = hzOf(note.midi);
    const seconds = length.value / 1000;
    const points = new Float32Array(Math.max(2, Math.ceil(length.value / 10)));
    points.forEach((_, i) => points[i] = base * 2 ** (shapeAt(shape.value, i * 10) / 1200));
    const at = audio.currentTime + 0.03;
    const oscillator = audio.createOscillator();
    oscillator.type = "sawtooth";
    oscillator.frequency.setValueCurveAtTime(points, at, seconds);
    const filter = audio.createBiquadFilter();
    filter.frequency.value = 2200;
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.18, at + 0.01);
    gain.gain.setTargetAtTime(0.06, at + 0.05, 0.4);
    if (shape.value.tremolo) {
        // The level goes up and down by the tremolo
        const lfo = audio.createOscillator();
        const depth = audio.createGain();
        lfo.frequency.value = shape.value.tremolo.hz;
        depth.gain.value = 0.06 * (1 - 10 ** (-shape.value.tremolo.db / 20));
        lfo.connect(depth).connect(gain.gain);
        lfo.start(at);
        lfo.stop(at + seconds);
    }
    gain.gain.linearRampToValueAtTime(0, at + seconds);
    oscillator.connect(filter).connect(gain).connect(audio.destination);
    oscillator.start(at);
    oscillator.stop(at + seconds + 0.02);
    voice = oscillator;
}
onBeforeUnmount(() => {
    voice?.stop();
    void audio?.close();
});

const sourceName = (source: string) => source.startsWith("youtube-") ? `YouTube ${source.slice(8)}` : source.replace(/^audio-/, "");
</script>

<template>
    <div class="pitch-editor">
        <p class="hint" v-if="!sources.length">
            Nothing was measured for {{ trackName }} yet. Open YouTube and press Listen with “how it was played” to measure the bends, vibrato and tremolo.
        </p>
        <template v-else>
            <div class="line">
                <label v-if="sources.length > 1" class="source">
                    <span class="visually-hidden">Recording</span>
                    <select class="form-select form-select-sm" :value="current?.source" @change="chosen = ($event.target as HTMLSelectElement).value">
                        <option v-for="item in sources" :key="item.source" :value="item.source">{{ sourceName(item.source) }}</option>
                    </select>
                </label>
                <span v-else class="muted">{{ sourceName(current!.source) }}</span>
                <button v-if="current && current.source !== source && current.source.startsWith('youtube-')" type="button" class="btn btn-sm btn-secondary" @click='emit("source", current.source)'>
                    Open this video
                </button>
                <span class="grow"></span>
                <span class="muted">{{ notes.length }} measured · {{ checkCount }} to check</span>
            </div>

            <div class="line" v-if="measured">
                <button type="button" class="btn btn-secondary nav" aria-label="Previous measured note" @click="go(-1)">‹</button>
                <strong
                    class="title">Bar {{ measured.bar + 1 }}<template v-if="measured.pass">, pass {{ measured.pass + 1 }}</template> · string {{ measured.string }}{{ written ? ` · fret ${written.fret}` : "" }}</strong>
                <button type="button" class="btn btn-secondary nav" aria-label="Next measured note" @click="go(1)">›</button>
                <span class="state" :class="isEdited ? 'edited' : toCheck(measured) ? 'check' : 'sure'">
                    {{ isEdited ? "Edited" : toCheck(measured) ? "To check" : "Sure" }} · {{ Math.round(measured.confidence * 100) }}%
                </span>
                <button v-if="checkCount" type="button" class="btn btn-sm btn-link" @click="go(1, true)">Next to check</button>
            </div>
            <p class="hint" role="status" v-if="notice">{{ notice }}</p>

            <template v-if="measured">
                <div class="legend" aria-hidden="true">
                    <span><i class="raw"></i>measured</span>
                    <span><i class="shape"></i>corrected</span>
                    <span v-if="writtenPath"><i class="tab"></i>tab</span>
                    <span v-if="rejected.length"><i class="bad"></i>thrown away</span>
                </div>
                <div class="plot">
                    <div class="labels" aria-hidden="true">
                        <span v-for="item in grid" :key="item.cents" :style="{ top: item.top }">{{ item.text }}</span>
                    </div>
                    <div ref="graph" class="graph" role="group" aria-label="Pitch of the note. Drag a point, or double-click the line to add one."
                        @pointermove="drag" @pointerup="drop" @pointercancel="drop" @dblclick="addPoint">
                        <svg :viewBox="`0 0 ${W} ${H}`" preserveAspectRatio="none" aria-hidden="true">
                            <rect v-if="vibratoBand" class="band" :x="vibratoBand.x" y="0" :width="vibratoBand.w" :height="H" />
                            <line v-for="item in grid" :key="item.cents" class="grid" :class="{ zero: item.cents === 0 }" x1="0" :x2="W" :y1="item.y" :y2="item.y" />
                            <path v-if="writtenPath" class="tab" :d="writtenPath" />
                            <path class="raw" :d="rawPath" />
                            <path class="shape" :d="shapePath" />
                        </svg>
                        <i v-for="(point, i) in rejected" :key="i" class="bad" :style="{ left: `${(point.x / W) * 100}%`, top: `${(point.y / H) * 100}%` }"></i>
                        <span v-if="shape.vibrato && vibratoBand" class="band-label"
                            :style="{ left: `${(vibratoBand.x / W) * 100}%` }">Vibrato {{ shape.vibrato.hz }} Hz · ±{{ shape.vibrato.cents }}¢</span>
                        <button v-for="point in handles" :key="point.i" type="button" class="point" :class="{ selected: keyIndex === point.i }" :aria-label="point.label"
                            :style="{ left: point.left, top: point.top }" @pointerdown="grab($event, point.i)" @keydown="keyOnPoint($event, point.i)" @focus="keyIndex = point.i"></button>
                    </div>
                </div>
                <div class="axis" aria-hidden="true">
                    <span v-for="mark in ticks" :key="mark.ms" :style="{ left: mark.left }">{{ mark.ms }} ms</span>
                </div>

                <div class="line actions">
                    <button type="button" class="btn btn-primary" @click="clean()" title="Find the bend, release and vibrato again in the clear readings, and make a smooth curve">Clean up</button>
                    <button type="button" class="btn btn-secondary" @click="hear()">Hear the shape</button>
                    <button type="button" class="btn btn-secondary" @click='emit("play", measured.bar)'>Play the bar</button>
                </div>

                <div class="box" v-if="selectedKey">
                    <span><b>{{ pointName(keyIndex) }}</b> <span class="muted">{{ selectedKey[0] }} ms · {{ selectedKey[1] }} ¢</span></span>
                    <div class="steps" role="group" aria-label="Move the selected point">
                        <button type="button" class="btn btn-secondary" @click="nudge(keyIndex, 0, -5)">−5 ¢</button>
                        <button type="button" class="btn btn-secondary" @click="nudge(keyIndex, 0, 5)">+5 ¢</button>
                        <button type="button" class="btn btn-secondary" :disabled="keyIndex === 0 || keyIndex === shape.keys.length - 1" @click="nudge(keyIndex, -CURVE_MS, 0)">−20 ms</button>
                        <button type="button" class="btn btn-secondary" :disabled="keyIndex === 0 || keyIndex === shape.keys.length - 1" @click="nudge(keyIndex, CURVE_MS, 0)">+20 ms</button>
                    </div>
                    <button type="button" class="btn btn-sm btn-link" :disabled="keyIndex === 0 || keyIndex === shape.keys.length - 1"
                        @click="commit(removeKey(shape, keyIndex)); keyIndex = -1">Delete point</button>
                </div>
                <p class="hint" v-else>Drag a point, or select it and use the arrows: ↑/↓ 5 cents, ←/→ 20 ms. Double-click the line to add a point. Shift keeps the time while dragging.</p>

                <div class="box">
                    <div class="box-title">
                        <b>Vibrato</b>
                        <button type="button" class="btn btn-sm btn-secondary" @click="setVibrato(shape.vibrato ? null : {})">{{ shape.vibrato ? "Remove" : "Add" }}</button>
                    </div>
                    <template v-if="shape.vibrato">
                        <div class="stepper"><span>Speed</span>
                            <button type="button" class="btn btn-secondary" aria-label="Slower vibrato" @click="setVibrato({ hz: shape.vibrato.hz - 0.2 })">−</button>
                            <output>{{ shape.vibrato.hz }} Hz</output>
                            <button type="button" class="btn btn-secondary" aria-label="Faster vibrato" @click="setVibrato({ hz: shape.vibrato.hz + 0.2 })">+</button>
                        </div>
                        <div class="stepper"><span>Width</span>
                            <button type="button" class="btn btn-secondary" aria-label="Narrower vibrato" @click="setVibrato({ cents: shape.vibrato.cents - 2 })">−</button>
                            <output>±{{ shape.vibrato.cents }} ¢</output>
                            <button type="button" class="btn btn-secondary" aria-label="Wider vibrato" @click="setVibrato({ cents: shape.vibrato.cents + 2 })">+</button>
                        </div>
                        <div class="stepper"><span>Starts</span>
                            <button type="button" class="btn btn-secondary" aria-label="Vibrato starts earlier" @click="setVibrato({ from: shape.vibrato.from - 40 })">−</button>
                            <output>{{ shape.vibrato.from }} ms</output>
                            <button type="button" class="btn btn-secondary" aria-label="Vibrato starts later" @click="setVibrato({ from: shape.vibrato.from + 40 })">+</button>
                        </div>
                    </template>
                </div>

                <div class="box" v-if="shape.tremolo || written?.tremolo">
                    <div class="box-title">
                        <b>Tremolo</b>
                        <button type="button" class="btn btn-sm btn-secondary" @click="setTremolo(shape.tremolo ? null : {})">{{ shape.tremolo ? "Remove" : "Add" }}</button>
                    </div>
                    <template v-if="shape.tremolo">
                        <div class="stepper"><span>Speed</span>
                            <button type="button" class="btn btn-secondary" aria-label="Slower tremolo" @click="setTremolo({ hz: shape.tremolo.hz - 0.5 })">−</button>
                            <output>{{ shape.tremolo.hz }} Hz</output>
                            <button type="button" class="btn btn-secondary" aria-label="Faster tremolo" @click="setTremolo({ hz: shape.tremolo.hz + 0.5 })">+</button>
                        </div>
                        <div class="stepper"><span>Depth</span>
                            <button type="button" class="btn btn-secondary" aria-label="Softer tremolo" @click="setTremolo({ db: shape.tremolo.db - 0.5 })">−</button>
                            <output>±{{ shape.tremolo.db }} dB</output>
                            <button type="button" class="btn btn-secondary" aria-label="Deeper tremolo" @click="setTremolo({ db: shape.tremolo.db + 0.5 })">+</button>
                        </div>
                    </template>
                </div>

                <ul class="facts" v-if="facts.length">
                    <li v-for="fact in facts" :key="fact.name"><b>{{ fact.name }}</b> {{ fact.text }}</li>
                </ul>

                <div class="line actions">
                    <button type="button" class="btn btn-secondary" @click="cleanAll()">Clean up all of {{ trackName }}</button>
                    <button type="button" class="btn btn-secondary" :disabled="!isEdited" @click="revert()">Back to measured</button>
                    <button type="button" class="btn btn-secondary danger" @click="forget()">Forget this note</button>
                </div>
            </template>
        </template>
    </div>
</template>

<style scoped lang="scss">
.pitch-editor {
    padding: 10px 12px 16px;
    color: var(--ink);
    display: flex;
    flex-direction: column;
    gap: 10px;
}
.line {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
}
.grow {
    flex: 1;
}
.muted,
.hint {
    color: var(--muted);
    font-size: .85rem;
}
.hint {
    margin: 0;
}
.source {
    max-width: 60%;
}
.nav {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    padding: 0;
    font-size: 1.3rem;
    line-height: 1;
}
.title {
    font-size: .95rem;
}
.state {
    padding: 2px 8px;
    border-radius: 10px;
    font-size: .75rem;
    font-weight: 600;
    &.sure {
        background: var(--soft-accent);
        color: var(--accent);
    }
    &.check {
        background: #3a2f14;
        color: #f0c674;
    }
    &.edited {
        background: #1d2b3a;
        color: #9ccbf5;
    }
}
.legend {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    font-size: .75rem;
    color: var(--muted);
    span {
        display: flex;
        align-items: center;
        gap: 5px;
    }
    i {
        display: inline-block;
        width: 16px;
        height: 0;
    }
    .raw {
        border-top: 2px solid #8a8a85;
    }
    .shape {
        border-top: 3px solid var(--accent);
    }
    .tab {
        border-top: 2px dashed var(--ink);
    }
    .bad {
        width: 8px;
        height: 8px;
        border-radius: 4px;
        background: #f0786a;
    }
}
.plot {
    display: flex;
    gap: 6px;
}
.labels {
    position: relative;
    width: 52px;
    flex: none;
    padding-right: 10px;
    font-size: .7rem;
    color: var(--muted);
    span {
        position: absolute;
        right: 0;
        transform: translateY(-50%);
        white-space: nowrap;
    }
}
.graph {
    position: relative;
    flex: 1;
    min-width: 0;
    height: 240px;
    border-radius: 6px;
    background: #141414;
    touch-action: none;
    svg {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
    }
    .grid {
        stroke: #2b2b29;
        stroke-width: 1;
        vector-effect: non-scaling-stroke;
        &.zero {
            stroke: #3c3c3a;
        }
    }
    .band {
        fill: #26352e;
        opacity: .55;
    }
    path {
        fill: none;
        vector-effect: non-scaling-stroke;
    }
    .raw {
        stroke: #8a8a85;
        stroke-width: 1.5;
    }
    .tab {
        stroke: var(--ink);
        stroke-width: 1.5;
        stroke-dasharray: 6 5;
        opacity: .7;
    }
    .shape {
        stroke: var(--accent);
        stroke-width: 3;
        stroke-linejoin: round;
    }
    .bad {
        position: absolute;
        width: 8px;
        height: 8px;
        margin: -4px 0 0 -4px;
        border-radius: 4px;
        background: #f0786a;
        pointer-events: none;
    }
    .band-label {
        position: absolute;
        top: 4px;
        margin-left: 4px;
        font-size: .7rem;
        font-weight: 600;
        color: var(--accent);
        pointer-events: none;
        white-space: nowrap;
    }
}
.point {
    position: absolute;
    width: 18px;
    height: 18px;
    margin: -9px 0 0 -9px;
    padding: 0;
    border-radius: 9px;
    border: 2px solid #141414;
    background: var(--accent);
    cursor: grab;
    &.selected {
        background: var(--ink);
        box-shadow: 0 0 0 3px #3697eb;
    }
    &:focus-visible {
        outline: 2px solid #3697eb;
        outline-offset: 2px;
    }
    // A finger needs more room than the dot
    &::after {
        content: "";
        position: absolute;
        inset: -12px;
    }
}
.axis {
    position: relative;
    height: 16px;
    margin-left: 68px;
    font-size: .7rem;
    color: var(--muted);
    span {
        position: absolute;
        transform: translateX(-50%);
        white-space: nowrap;
    }
    span:first-child {
        transform: none;
    }
    span:last-child:not(:first-child) {
        transform: translateX(-100%);
    }
}
.actions .btn {
    min-height: 38px;
}
.danger {
    color: #f0a08c;
}
.box {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px;
    border: 1px solid var(--line);
    border-radius: 8px;
}
.box-title {
    display: flex;
    align-items: center;
    justify-content: space-between;
}
.steps {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 4px;
    .btn {
        min-height: 36px;
        padding: 4px 2px;
        font-variant-numeric: tabular-nums;
    }
}
.stepper {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: .9rem;
    span {
        flex: 1;
        color: var(--muted);
    }
    .btn {
        width: 38px;
        min-height: 36px;
        padding: 0;
    }
    output {
        width: 72px;
        text-align: center;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
    }
}
.facts {
    margin: 0;
    padding-left: 18px;
    font-size: .85rem;
    color: var(--muted);
    b {
        color: var(--ink);
    }
}
</style>
