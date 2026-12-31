<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from "vue";
import type { model } from "@coderline/alphatab";
import { resolveMarks, type SyncMark } from "../sync-map.ts";
import { type BarMap, routeOf } from "../../player/bar-map.ts";
import { beatTicks, writtenClock } from "../media-map.ts";
import { tapSources, ticksOf } from "../tap-source.ts";
import { listeningWindow, matchTaps, mediaRatio, MIN_TAPS, nextSection, sectionStates, type Take, takeOf, type TapSection, tapSections, timeline, withEnds, withTake } from "../tap-sync.ts";

/** Sync by tapping some notes of one section or two. The score gives the rest (R54). */
const props = defineProps<{
    marks: SyncMark[];
    bars: BarMap;
    tracks: model.Track[];
    /** Position of the video, null while it does not advance */
    tapTime: () => number | null;
    isPreviewing: boolean;
}>();
const emit = defineEmits<{
    marks: [marks: SyncMark[]];
    /** Play from there to tap. Without a time, from where the video is. */
    roll: [from: { ms: number; tick: number } | null, rate: number];
    halt: [];
    audition: [window: ReturnType<typeof listeningWindow>, markMs: number | null, rate: number];
    stop: [];
    /** The note to tap now, to show it in the score */
    point: [place: { bar: number; position: number } | null];
}>();

const LEAD_KEY = "tap-sync-lead-ms";
const SOURCE_KEY = "tap-sync-source";
/** Bars that are heard before the first tap */
const LEAD_BARS = 2;
/** Without taps for this long, the take is over */
const SILENCE_MS = 1500;

const sections = computed(() => tapSections(props.bars));
const points = computed(() => resolveMarks(props.marks, routeOf(props.bars)).points);
const states = computed(() => sectionStates(props.bars, sections.value, points.value));
const suggested = computed(() => nextSection(states.value));
const sources = computed(() => tapSources(props.tracks));
const chosen = ref(sessionStorage.getItem(SOURCE_KEY) ?? "beat");
const source = computed({
    get: () => sources.value.some(({ id }) => id === chosen.value) ? chosen.value : "beat",
    set: (id) => sessionStorage.setItem(SOURCE_KEY, chosen.value = id),
});
const targets = computed(() => ticksOf(source.value, props.tracks, props.bars));
const rate = ref(1);
const isFree = ref(false);
/** Taps of this musician come this late or early, learned from the corrections. Added to each tap. */
const lead = ref(Number(localStorage.getItem(LEAD_KEY)) || 0);

const mode = ref<"list" | "taps" | "review">("list");
const index = ref(0);
const first = ref(0);
const taps = ref<number[]>([]);
const adjustment = ref(0);
const take = ref<Take | null>(null);
const problem = ref("");
const listening = ref(-1);
/** The marks before this take, which every correction starts from */
let before: SyncMark[] = [];
let takeLead = 0;
let takeRatio = 1;
let silence: ReturnType<typeof setTimeout> | undefined;
let lastTapAt = 0;
let longestGap = 0;

const section = computed<TapSection | undefined>(() => sections.value[index.value]);
const minTaps = computed(() => isFree.value ? 2 : MIN_TAPS);
const nextTarget = computed(() => {
    const matched = matchTaps(targets.value, writtenClock(props.bars), first.value, taps.value, takeRatio);
    return matched.length ? Math.min(targets.value.length - 1, matched[matched.length - 1].target + 1) : first.value;
});
const isListening = (i: number) => props.isPreviewing && listening.value === i;

function firstTargetOf({ start, end }: TapSection): number {
    return targets.value.findIndex((tick) => tick >= start && tick < end);
}

function placeName(target: number): string {
    const tick = targets.value[target];
    const bar = props.bars.at(tick);
    return bar ? `bar ${bar.index + 1}, beat ${Number((1 + (tick - bar.start) / beatTicks(bar)).toFixed(2))}` : "";
}

function sectionName({ name, pass }: TapSection): string {
    return pass ? `${name} (time ${pass + 1})` : name;
}

function point(target: number | null) {
    const tick = target === null ? undefined : targets.value[target];
    const bar = tick === undefined ? undefined : props.bars.at(tick);
    emit("point", bar ? { bar: bar.index, position: (tick! - bar.start) / (bar.end - bar.start) } : null);
}

function stateText(i: number): string {
    const state = states.value[i];
    if (state.kind === "check") {
        return `Check: the video goes ${Math.abs(state.percent)} % ${state.percent > 0 ? "slower" : "faster"} here. It may have a cut or another part.`;
    }
    return { marked: "Tapped", calculated: "Worked out", none: "Not known yet" }[state.kind];
}

function start(i: number) {
    problem.value = "";
    index.value = i;
    first.value = firstTargetOf(sections.value[i]);
    if (first.value < 0) {
        mode.value = "list";
        problem.value = `${sectionName(sections.value[i])} has nothing to tap in that track. Choose another one, or the beat.`;
        return;
    }
    before = props.marks;
    roll();
}

function roll() {
    clearTimeout(silence);
    const clock = writtenClock(props.bars);
    takeRatio = mediaRatio(points.value, clock);
    takeLead = lead.value;
    taps.value = [];
    adjustment.value = 0;
    longestGap = 0;
    take.value = null;
    problem.value = "";
    mode.value = "taps";
    // A key pressed on a button would press it
    (document.activeElement as HTMLElement | null)?.blur();
    removeEventListener("keydown", keys, true);
    addEventListener("keydown", keys, true);

    const { bars } = props.bars;
    const from = bars[Math.max(0, props.bars.positionAt(targets.value[first.value]) - LEAD_BARS)].start;
    emit("roll", points.value.length ? { ms: Math.max(0, timeline(props.bars, points.value)(from)), tick: from } : null, rate.value);
    point(first.value);
}

function tap() {
    const ms = props.tapTime();
    if (mode.value !== "taps" || ms === null) {
        return;
    }
    const now = performance.now();
    if (taps.value.length) {
        longestGap = Math.max(longestGap, now - lastTapAt);
    }
    lastTapAt = now;
    taps.value = [...taps.value, ms + takeLead];
    point(nextTarget.value);

    clearTimeout(silence);
    if (!isFree.value && taps.value.length >= MIN_TAPS) {
        const clock = writtenClock(props.bars);
        const next = nextTarget.value;
        const rest = next > 0 ? ((clock(targets.value[next]) - clock(targets.value[next - 1])) * takeRatio) / rate.value : 0;
        silence = setTimeout(finish, Math.max(SILENCE_MS, 2.2 * longestGap, rest + SILENCE_MS / 2));
    }
}

function keys(event: KeyboardEvent) {
    if (event.key === "Escape") {
        cancel();
    } else if (event.code !== "Space") {
        return;
    } else if (!event.repeat) {
        tap();
    }
    event.preventDefault();
    event.stopImmediatePropagation();
}

/** The big button taps on press. Its click only counts when it comes from a key or an assistive tool. */
function clicked(event: MouseEvent) {
    if (event.detail === 0) tap();
}

function leaveTaps() {
    clearTimeout(silence);
    removeEventListener("keydown", keys, true);
    point(null);
}

function finish() {
    leaveTaps();
    mode.value = "review";
    if (!apply()) {
        emit("halt");
    }
}

/** Work the marks out again from the taps, and listen to them. */
function apply(): boolean {
    problem.value = "";
    try {
        const shifted = taps.value.map((ms) => ms + adjustment.value);
        take.value = takeOf(props.bars, targets.value, first.value, shifted, takeRatio, isFree.value);
        const marks = withEnds(props.bars, withTake(props.bars, before, section.value!, take.value.marks));
        const [wrong] = resolveMarks(marks, routeOf(props.bars)).problems;
        if (wrong) {
            throw new Error(`${wrong}. Tap again, or tap that other section.`);
        }
        emit("marks", marks);
        listen(index.value, marks);
        return true;
    } catch (error) {
        take.value = null;
        problem.value = (error as Error).message;
        return false;
    }
}

function listen(i: number, marks = props.marks) {
    if (isListening(i) && marks === props.marks) {
        emit("stop");
        return;
    }
    listening.value = i;
    const own = i === index.value ? take.value : null;
    const tick = own ? targets.value[first.value] : sections.value[i].start;
    // Until there is another take, the tempo comes from this one
    const [from, to] = own?.marks ?? [];
    const single = resolveMarks(own?.marks ?? [], routeOf(props.bars)).points;
    const clock = writtenClock(props.bars);
    const pace = to && !isFree.value ? (to.ms - from.ms) / (clock(single[1].tick) - clock(single[0].tick)) : undefined;
    emit("audition", listeningWindow(props.bars, marks, tick, pace), own?.marks[0].ms ?? null, rate.value);
}

function shift(by: number) {
    first.value += by;
    apply();
}

function nudge(ms: number) {
    adjustment.value += ms;
    lead.value += ms;
    localStorage.setItem(LEAD_KEY, String(lead.value));
    apply();
}

function forgetLead() {
    lead.value = 0;
    localStorage.removeItem(LEAD_KEY);
}

function accept() {
    emit("stop");
    take.value = null;
    mode.value = "list";
}

function acceptAndGoOn() {
    const next = suggested.value;
    accept();
    if (next !== null) start(next);
}

function cancel() {
    leaveTaps();
    emit("halt");
    mode.value = "list";
}

function discard() {
    emit("stop");
    emit("marks", before);
    take.value = null;
    problem.value = "";
    mode.value = "list";
}

onBeforeUnmount(() => {
    if (mode.value === "taps") {
        leaveTaps();
        emit("halt");
    }
});
</script>

<template>
    <section class="tap-sync" aria-label="Tap sync">
        <template v-if="mode === 'list'">
            <div class="options">
                <label>Tap
                    <select class="form-select form-select-sm" aria-label="What to tap" v-model="source">
                        <option v-for="{ id, name } in sources" :key="id" :value="id">{{ name }}</option>
                    </select>
                </label>
                <label>Video
                    <select class="form-select form-select-sm" aria-label="Speed to tap" v-model.number="rate">
                        <option v-for="value in [0.5, 0.75, 1]" :key="value" :value="value">×{{ value }}</option>
                    </select>
                </label>
            </div>
            <p class="hint" v-if="!points.length">Move the video to a few seconds before <strong>{{ sections[0] && sectionName(sections[0]) }}</strong>. Then start and tap about 8 times.</p>
            <p class="hint" v-else-if="points.length < 2 || suggested !== null">Tap this section too, and the rest is worked out.</p>
            <p class="hint" v-else>The whole song is aligned. Listen to a section to check it, and tap only the ones that sound off.</p>
            <button type="button" class="btn btn-primary go" v-if="suggested !== null" @click="start(suggested)">Tap {{ sectionName(sections[suggested]) }}</button>
            <p class="problem" role="alert" v-if="problem">{{ problem }}</p>

            <ul>
                <li v-for="(item, i) in sections" :key="item.start" :class="states[i].kind">
                    <div>
                        <strong>{{ sectionName(item) }}</strong> <small>Bar {{ item.bar + 1 }}</small>
                        <span>{{ stateText(i) }}</span>
                    </div>
                    <button type="button" class="btn btn-secondary btn-sm" v-if="points.length" :aria-label="`${isListening(i) ? 'Stop' : 'Listen to'} ${sectionName(item)}`" @click="listen(i)">
                        {{ isListening(i) ? "Stop" : "Listen" }}
                    </button>
                    <button type="button" class="btn btn-secondary btn-sm" :aria-label="`Tap ${sectionName(item)} from the list`" @click="start(i)">Tap</button>
                </li>
            </ul>
            <label class="free"><input type="checkbox" class="form-check-input" v-model="isFree" /> Free tempo: keep every bar as I tap it</label>
            <p class="hint" v-if="lead">Your taps are moved {{ lead > 0 ? "+" : "−" }}{{ Math.abs(lead) }} ms, as you corrected.
                <button type="button" class="btn btn-link btn-sm" @click="forgetLead()">Reset</button>
            </p>
        </template>

        <template v-else-if="mode === 'taps'">
            <p><strong>{{ sectionName(section!) }}</strong> · {{ sources.find(({ id }) => id === source)!.name }}</p>
            <button type="button" class="tap" @pointerdown.prevent="tap()" @click="clicked">
                <b>{{ taps.length ? taps.length : "Tap" }}</b>
                <span>{{ taps.length ? "Next" : "Start on" }}: {{ placeName(nextTarget) }}</span>
                <span class="dots" aria-hidden="true"><i v-for="n in 8" :key="n" :class="{ on: n <= taps.length }"></i></span>
            </button>
            <p class="hint">Space bar or this button. You can skip some. {{ isFree ? "Finish when you have the bars you want." : "Stop after about 8 and you will hear the result." }}</p>
            <div class="actions">
                <button type="button" class="btn btn-secondary" @click="cancel()">Cancel</button>
                <button type="button" class="btn btn-secondary" @click="roll()">Start again</button>
                <button type="button" class="btn btn-primary" :disabled="taps.length < minTaps" @click="finish()">Finish</button>
            </div>
        </template>

        <template v-else>
            <p><strong>{{ sectionName(section!) }}</strong></p>
            <p class="problem" role="alert" v-if="problem">{{ problem }}</p>
            <p class="hint" role="status" v-if="take">
                {{ take.used }} taps<template v-if="!isFree"> · ±{{ Math.round(take.errorMs) }} ms</template><template v-if="take.ignored"> · {{ take.ignored }} left out</template>.
                The low horn marks {{ placeName(first) }}. Does the click fit?
            </p>
            <div class="actions" v-if="take">
                <button type="button" class="btn" :class="suggested === null ? 'btn-primary' : 'btn-secondary'" @click="accept()">Done</button>
                <button type="button" class="btn btn-primary" v-if="suggested !== null" @click="acceptAndGoOn()">Good, tap {{ sectionName(sections[suggested]) }}</button>
            </div>
            <div class="actions" role="group" aria-label="Correct the take">
                <button type="button" class="btn btn-secondary" title="Your first tap was the one before" :disabled="first === 0"
                    @click="shift(-1)">−1 {{ source === "beat" ? "beat" : "note" }}</button>
                <button type="button" class="btn btn-secondary" title="Your first tap was the one after" :disabled="first >= targets.length - 1"
                    @click="shift(1)">+1 {{ source === "beat" ? "beat" : "note" }}</button>
                <button type="button" class="btn btn-secondary" title="Click earlier" :disabled="!take" @click="nudge(-10)">−10 ms</button>
                <button type="button" class="btn btn-secondary" title="Click later" :disabled="!take" @click="nudge(10)">+10 ms</button>
            </div>
            <div class="actions">
                <button type="button" class="btn btn-secondary" @click="discard()">Discard</button>
                <button type="button" class="btn btn-secondary" @click="roll()">Tap again</button>
                <button type="button" class="btn btn-secondary" :disabled="!take" @click="listen(index)">{{ isListening(index) ? "Stop" : "Listen" }}</button>
            </div>
        </template>
    </section>
</template>

<style scoped lang="scss">
.tap-sync {
    margin-bottom: 14px;
}

p {
    margin-bottom: 8px;
}

.hint {
    color: var(--muted);
    font-size: .85rem;
}

.problem {
    color: #f0c674;
}

.options,
.actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-bottom: 8px;
}

.options label {
    display: flex;
    flex: 0 1 auto;
    align-items: center;
    gap: 6px;
    min-width: 0;
    white-space: nowrap;

    &:first-child {
        flex: 1 1 180px;
    }
}

.actions .btn {
    flex: 1 1 auto;
}

.go {
    width: 100%;
    margin-bottom: 10px;
}

ul {
    margin: 0 0 8px;
    padding: 0;
    list-style: none;
}

li {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 7px 4px 7px 10px;
    border-bottom: 1px solid var(--line);
    border-left: 3px solid transparent;

    > div {
        flex: 1;
        min-width: 0;
        overflow-wrap: anywhere;
    }
    small,
    span {
        color: var(--muted);
    }
    span {
        display: block;
        font-size: .8rem;
    }
    &.marked {
        border-left-color: var(--accent);
    }
    &.check {
        border-left-color: #d9a441;

        span {
            color: #f0c674;
        }
    }
}

.free {
    display: block;
    margin-bottom: 8px;
    font-size: .85rem;
}

.tap {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
    width: 100%;
    min-height: 150px;
    margin-bottom: 8px;
    border: 2px solid var(--accent);
    border-radius: 6px;
    background: var(--raised);
    color: var(--ink);
    // Two quick taps must not zoom the page
    touch-action: manipulation;
    user-select: none;

    b {
        font-size: 2.2rem;
        line-height: 1;
    }
    &:active {
        background: var(--accent);
        color: var(--on-accent);
    }
}

.dots {
    display: flex;
    gap: 6px;

    i {
        width: 9px;
        height: 9px;
        border: 1px solid currentColor;
        border-radius: 50%;

        &.on {
            background: currentColor;
        }
    }
}
</style>
