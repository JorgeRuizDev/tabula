<script lang="ts">
import { defineComponent, markRaw, type PropType } from "vue";
import type { model } from "@coderline/alphatab";
import { resolveMarks, type SyncMark } from "../../sync/sync-map.ts";
import { autoSync, type Heard, type Listener } from "../../sync/auto-sync.ts";
import { type BarMap, routeOf, type TickRange } from "../../player/bar-map.ts";
import { halve } from "../../../audio/decimate.ts";
import {
    barRuns,
    countPoints,
    differences,
    estimateGaps,
    joinRanges,
    keep,
    MAX_MEASURED,
    MAX_POINTS,
    type MeasuredNote,
    measuredOf,
    mergeExpression,
    noteOf,
    type Part,
    partsOf,
    type Range,
    reconcileStrings,
    secondsOf,
    type Target,
    targetsOf,
    type TrackExpression,
} from "../../pitch/expression.ts";
import type { MarkedPart } from "../../sync/bar-marks.ts";
import { HeardStore } from "../../sync/heard-cache.ts";
import type { Ear, OnHeard, StereoPiece } from "../../sync/listener.ts";
import { MediaMap } from "../../sync/media-map.ts";
import { PitchClient } from "../../pitch/pitch-client.ts";
import { readBeats, readEvents, readNotes } from "../../sync/score-notes.ts";

const RATE = 44100;

export type { Ear };

function clockText(seconds: number): string {
    const whole = Math.max(0, Math.round(seconds));
    return whole < 90 ? `${whole} s` : `${Math.floor(whole / 60)} min ${whole % 60} s`;
}

function barsText(bars: number[]): string {
    const [first, last] = [bars[0] + 1, bars.at(-1)! + 1];
    return first === last ? `Bar ${first}` : `Bars ${first}–${last}`;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Seconds of a range that are not kept from another time */
function unheard({ from, to }: Range, kept: Range[]): number {
    let left = to - from;
    for (const range of kept) left -= Math.max(0, Math.min(to, range.to) - Math.max(from, range.from));
    return Math.max(0, left);
}

/** A part as the list shows it */
type PartRow = Part & { key: string; seconds: number; isKept: boolean };

type Phase = "idle" | "marks" | "choose" | "listen" | "measure";
type StepKey = Exclude<Phase, "idle">;

const STEPS: Record<StepKey, string> = {
    marks: "Find the beats and place the marks",
    choose: "Choose what to measure",
    listen: "Listen to the chosen parts",
    measure: "Measure notes, bends, vibrato and tremolo",
};
const ORDER: StepKey[] = ["marks", "choose", "listen", "measure"];

/** Stops a wait for the musician */
class Stopped extends Error {}

/** Listens to the recording to place the sync marks and to measure bends, vibrato and tremolo. */
export default defineComponent({
    props: {
        score: { type: Object as PropType<model.Score>, required: true },
        bars: { type: Object as PropType<BarMap>, required: true },
        getRange: { type: Function as PropType<() => TickRange | null>, default: () => null },
        track: { type: Number, required: true },
        /** Name of the recording in the list of sources */
        source: { type: String, required: true },
        isVideo: { type: Boolean, required: true },
        /** Confirmed marks, null without them */
        sync: { type: Object as PropType<MediaMap | null>, default: null },
        /** What is measured, null where it cannot be kept */
        expression: { type: Array as PropType<TrackExpression[] | null>, default: null },
        /** Starts to listen. It asks for permission with a video. */
        open: { type: Function as PropType<(sampleRate: number) => Promise<Ear>>, required: true },
        /** Of a video in seconds, without listening to it */
        getDuration: { type: Function as PropType<() => number>, default: () => 0 },
    },
    emits: ["marks", "measured", "forget", "busy", "parts"],
    data() {
        return {
            wantsMarks: !this.sync,
            wantsPitch: this.expression !== null,
            phase: "idle" as Phase,
            /** The steps of this time */
            planned: [] as StepKey[],
            summaries: {} as Partial<Record<StepKey, string>>,
            /** What happens now, and how far it is, null when it cannot be told */
            detail: "",
            progress: null as number | null,
            /** The browser needs a click to share the tab */
            needsShare: false,
            error: "",
            results: [] as string[],
            hasDoubts: false,
            /** Marks found this time, before they are confirmed */
            placed: null as MediaMap | null,
            /** Parts to measure, by their bars */
            chosen: [] as string[],
            selection: null as TickRange | null,
            cancelled: false,
            /** Seconds of the recording heard another time */
            kept: [] as Range[],
            /** The part pointed at in the list */
            hovered: null as string | null,
            /** What is being heard to measure */
            hearing: null as Range | null,
        };
    },
    computed: {
        notes(): (bar: number) => ReturnType<typeof readNotes> {
            const track = this.score.tracks[this.track];
            const read = new Map<number, ReturnType<typeof readNotes>>();
            return (bar) => read.get(bar) ?? (read.set(bar, readNotes(track, bar)), read.get(bar)!);
        },
        noteCount(): number {
            let count = 0;
            for (let bar = 0; bar < this.bars.barCount; bar++) count += this.notes(bar).length;
            return count;
        },
        measures(): boolean {
            return this.expression !== null && this.wantsPitch && this.noteCount > 0;
        },
        map(): MediaMap | null {
            return this.placed ?? this.sync;
        },
        /** Measured before in this recording */
        measured(): MeasuredNote[] {
            return this.expression?.find(({ track, source }) => track === this.track && source === this.source)?.notes ?? [];
        },
        found(): ReturnType<typeof targetsOf> | null {
            if (!this.measures || !this.map) return null;
            const map = this.map;
            return targetsOf(this.bars, this.notes, (tick) => map.cueTimeAt(tick), this.getDuration() || Infinity, undefined, true);
        },
        parts(): PartRow[] {
            if (!this.found) return [];
            return partsOf(this.found.bars, this.measured).map((part) => {
                const ranges = joinRanges(this.found!.bars.filter(({ position }) => part.positions.includes(position!)).map(({ range }) => range));
                const seconds = secondsOf(ranges);
                return { ...part, key: part.positions.join(","), seconds, isKept: seconds > 0 && ranges.every((range) => unheard(range, this.kept) < 0.05) };
            });
        },
        chosenParts(): PartRow[] {
            return this.parts.filter(({ key }) => this.chosen.includes(key));
        },
        /** What has to be played to measure the chosen parts */
        chosenRanges(): Range[] {
            const positions = new Set(this.chosenParts.flatMap((part) => part.positions));
            return joinRanges((this.found?.bars ?? []).filter((item) => positions.has(item.position!)).map(({ range }) => range));
        },
        estimate(): string {
            const ranges = this.chosenRanges;
            if (!ranges.length) return "";
            const left = this.isVideo ? ranges.reduce((sum, range) => sum + unheard(range, this.kept), 0) : 0;
            return left < 1 ? (this.isVideo ? "already heard" : "") : clockText(left);
        },
        trackName(): string {
            return this.score.tracks[this.track].name || `Track ${this.track + 1}`;
        },
        /** What the tab shows over its bars */
        marked(): { parts: MarkedPart[]; focus: number | null } {
            const isShown = this.phase === "idle" || this.phase === "choose" || this.phase === "listen";
            if (!isShown || !this.parts.length) return { parts: [], focus: null };
            const parts = this.parts.map((part, i) => ({ bars: part.bars, label: `Part ${i + 1}`, isChosen: this.chosen.includes(part.key) }));
            const hearing = this.hearing;
            const focus = hearing ? this.parts.findIndex(({ from, to }) => from < hearing.to && to > hearing.from) : this.parts.findIndex(({ key }) => key === this.hovered);
            return { parts, focus: focus < 0 ? null : focus };
        },
        isRunning(): boolean {
            return this.phase !== "idle";
        },
        /** The video is played by parts, and nothing else may move it */
        isLocked(): boolean {
            return this.isRunning && this.phase !== "choose";
        },
        steps(): { key: StepKey; label: string; state: "done" | "now" | "next"; summary?: string }[] {
            const now = ORDER.indexOf(this.phase as StepKey);
            return this.planned.map((key) => {
                const at = ORDER.indexOf(key);
                return { key, label: STEPS[key], state: at < now ? "done" : at === now ? "now" : "next", summary: this.summaries[key] };
            });
        },
        canStart(): boolean {
            return this.wantsMarks || (this.measures && !!this.sync && this.chosenParts.length > 0);
        },
    },
    watch: {
        marked: {
            handler(value: { parts: MarkedPart[]; focus: number | null }) {
                this.$emit("parts", value);
            },
            immediate: true,
        },
        isLocked(value: boolean) {
            this.$emit("busy", value);
        },
        /** What is ticked at first, each time other parts are found */
        parts: {
            handler(parts: { key: string; isSuggested: boolean }[], before?: { key: string }[]) {
                if (!parts.length || parts.map(({ key }) => key).join(" ") === before?.map(({ key }) => key).join(" ")) return;
                // Replacing sync marks briefly clears the map. Preserve explicit choices through that transition.
                if (this.isRunning && this.chosen.length && this.chosen.every((key) => parts.some((part) => part.key === key))) return;
                this.selection = null;
                this.chosen = parts.filter(({ isSuggested }) => isSuggested).map(({ key }) => key);
            },
            immediate: true,
        },
    },
    created() {
        /** To go on listening where the marks are not sure */
        this.heard = [] as Heard[];
        this.syncTuning = NaN;
        if (this.isVideo) {
            void HeardStore.open(this.source, RATE).then((store) => {
                this.store = store;
                this.kept = store.ranges;
            }).catch((error) => console.warn("What was heard before cannot be read", error));
        }
    },
    beforeUnmount() {
        this.stop();
        // Nothing is watched after this
        if (this.isLocked) this.$emit("busy", false);
        this.$emit("parts", { parts: [], focus: null });
    },
    methods: {
        barsText,
        plural,
        stop() {
            this.cancelled = true;
            this.client?.close();
            this.ear?.close?.();
            this.waiting?.reject(new Stopped("Listening was stopped."));
        },
        /** The measurements of some bars of this track go, and they can be measured again */
        forget(part?: PartRow) {
            if (!this.expression) return;
            if (!part && !confirm(`Delete all the measurements in ${this.trackName}? You can measure them again.`)) return;
            this.$emit(
                "forget",
                part
                    ? mergeExpression(
                        this.expression,
                        { track: this.track, source: this.source, notes: [] },
                        part.bars,
                        new Set(part.positions.map((p) => `${this.bars.bars[p].index}:${this.bars.placeOf(this.bars.bars[p].start)!.pass}`)),
                    )
                    : this.expression.filter(({ track }) => track !== this.track),
            );
        },
        choose(which: "suggested" | "all" | "none") {
            this.selection = null;
            this.chosen = this.parts.filter(({ isSuggested }) => which === "all" || (which === "suggested" && isSuggested)).map(({ key }) => key);
        },
        chooseSelection() {
            const range = this.getRange();
            if (!range) return;
            this.selection = { ...range };
            this.chosen = this.parts.filter((part) =>
                part.positions.some((position) => {
                    const bar = this.bars.bars[position];
                    return bar.start < range.endTick && bar.end > range.startTick;
                })
            ).map((part) => part.key);
        },
        partText(part: Part & { seconds: number }): string {
            const what = [part.bends && plural(part.bends, "bend"), part.vibratos && plural(part.vibratos, "vibrato"), part.tremolos && plural(part.tremolos, "tremolo")].filter(Boolean);
            const all = part.bends + part.vibratos + part.tremolos;
            return `${what.join(", ") || "Notes"} · ${clockText(part.seconds)}${part.measured && part.measured < all ? ` · ${part.measured} measured` : ""}`;
        },
        /** Waits for a button of the musician. False if it says no. */
        wait(): Promise<boolean> {
            return new Promise((resolve, reject) => this.waiting = { resolve, reject });
        },
        answer(value: boolean) {
            const waiting = this.waiting;
            this.waiting = undefined;
            waiting?.resolve(value);
        },
        /** Opens the recording the first time it is needed: nothing is shared if everything was heard before. */
        async ensureEar(): Promise<Ear> {
            if (this.ear) return this.ear;
            const before = { detail: this.detail, progress: this.progress };
            // The browser only shares a tab right after a click
            if (this.isVideo && navigator.userActivation && !navigator.userActivation.isActive) {
                this.needsShare = true;
                this.detail = "Press “Share the tab's audio” to go on";
                this.progress = null;
                try {
                    await this.wait();
                } finally {
                    this.needsShare = false;
                }
            }
            this.detail = this.isVideo ? "Choose this tab and share its audio" : "Opening the recording";
            this.ear = await this.open(RATE);
            Object.assign(this, before);
            return this.ear;
        },
        /** From what was heard before, or from the recording */
        async hear(from: number, seconds: number, onHeard: OnHeard): Promise<StereoPiece> {
            const kept = await this.store?.get(from, seconds).catch(() => null);
            if (kept) return kept;
            const ear = await this.ensureEar();
            const piece = await ear.listen(from, seconds, onHeard);
            if (this.store) {
                void this.store.put(piece).then(() => this.kept = this.store!.ranges);
            }
            return piece;
        },
        async start(goesOn = false) {
            if (this.isRunning) return;
            this.cancelled = false;
            this.error = "";
            this.results = [];
            this.summaries = {};
            this.hasDoubts = false;
            const placesMarks = this.wantsMarks || goesOn;
            this.planned = ORDER.filter((key) => key === "marks" ? placesMarks : this.measures);
            if (!goesOn) {
                this.heard = [];
                this.placed = null;
            }
            this.phase = placesMarks ? "marks" : "listen";
            this.detail = "";
            this.progress = null;
            try {
                this.client = new PitchClient();
                if (!this.isVideo) await this.ensureEar();
                if (placesMarks) {
                    this.placed = markRaw(await this.place());
                    this.summaries.marks = this.results.join(" ");
                }
                if (this.measures && this.map) {
                    if (placesMarks) {
                        // The musician sees the parts with the new marks, and chooses
                        this.phase = "choose";
                        this.detail = "";
                        this.progress = null;
                        if (!await this.wait() || !this.chosenParts.length) {
                            this.summaries.choose = "Nothing measured this time";
                            return;
                        }
                    }
                    this.summaries.choose = `${plural(this.chosenParts.length, "part")} of ${this.parts.length}`;
                    await this.measure(this.map);
                }
            } catch (error) {
                if (!(error instanceof Stopped)) this.error = (error as Error).message;
            } finally {
                this.client?.close();
                this.ear?.close?.();
                this.client = undefined;
                this.ear = undefined;
                this.waiting = undefined;
                this.phase = "idle";
                this.hearing = null;
                this.detail = "";
                this.progress = null;
            }
        },
        async place(): Promise<MediaMap> {
            const beats = readBeats(this.bars);
            const events = readEvents(this.score, this.bars);
            const times = beats.map(({ time }) => time);
            const rate = RATE / 2;
            let total = 0;
            let piece = 0;
            const listener: Listener = {
                duration: this.isVideo ? this.getDuration() : this.ear!.duration,
                listen: async (from, seconds) => {
                    const done = total;
                    this.progress = 0;
                    const { time, pcm } = await this.hear(from, seconds, (heard) => {
                        this.detail = `Part ${piece}: ${clockText(heard)} of ${clockText(seconds)} · ${clockText(done + heard)} heard`;
                        this.progress = heard / seconds;
                    });
                    total += seconds;
                    this.detail = `Looking for the beats in ${clockText(total)} of the recording`;
                    this.progress = null;
                    return { time, pcm: halve(pcm) };
                },
            };
            const find = async (pieces: { time: number; pcm: Float32Array }[]) => {
                const { tuning, beats: found } = await this.client!.findBeats(pieces, rate, events, times);
                if (Number.isFinite(tuning)) this.syncTuning = tuning;
                return found;
            };
            const { marks, doubtful, heard } = await autoSync(beats, listener, rate, find, (progress) => {
                piece = progress.piece;
                total = progress.heard;
                this.detail = `Part ${piece}: getting ready`;
                this.progress = 0;
            }, this.heard);
            this.$emit("marks", marks as SyncMark[]);
            this.results.push(`${marks.length} marks placed after listening to ${clockText(heard)}${this.isVideo ? ` of ${clockText(listener.duration)}` : ""}.`);
            if (doubtful.length) {
                this.hasDoubts = true;
                this.results.push(`The tempo changes, so these bars are estimated: ${doubtful.map(({ from, to }) => from === to ? from + 1 : `${from + 1}–${to + 1}`).join(", ")}.`);
            }
            return new MediaMap(resolveMarks(marks, routeOf(this.bars)).points, this.bars);
        },
        async measure(sync: MediaMap) {
            this.phase = "listen";
            const duration = this.isVideo ? this.getDuration() : this.ear!.duration;
            const chosen = new Set(this.chosenParts.flatMap((part) => part.positions));
            const { bars } = targetsOf(this.bars, this.notes, (tick) => sync.cueTimeAt(tick), duration, undefined, true);
            const selected = bars.filter(({ position }) => chosen.has(position!));

            const targets = selected.flatMap(({ targets }) => targets).filter((target) => {
                if (!this.selection) return true;
                const tick = this.bars.bars[target.position!].start + target.written.tick;
                return tick < this.selection.endTick && tick + target.written.ticks > this.selection.startTick;
            }).sort((a, b) => a.start - b.start);
            const ranges = joinRanges(targets.map((t) => ({ from: Math.max(0, t.start - 1), to: Math.min(duration, t.end + 1) })));
            const blocks: { from: number; to: number; targets: Target[] }[] = [];
            for (const range of ranges) {
                for (let start = range.from; start < range.to; start += 20) {
                    const list = targets.filter((t) => t.start >= start && t.start < start + 20);
                    if (!list.length) continue;
                    blocks.push({
                        from: Math.max(range.from, start - 1),
                        to: Math.min(range.to, Math.max(start + 21, ...list.map((t) => t.end + 1))),
                        targets: list,
                    });
                }
            }
            const total = secondsOf(blocks);
            if (!blocks.length) throw Error("The selection has no notes inside the recording.");
            const observations: { time: number; measured: MeasuredNote }[] = [];
            const late = new Set<number>();
            let done = 0;
            for (const [i, block] of blocks.entries()) {
                this.phase = "listen";
                this.hearing = block;
                const seconds = block.to - block.from;
                const show = (heard: number) => {
                    this.detail = `Part ${i + 1} of ${blocks.length} · ${clockText(total - done - heard)} left`;
                    this.progress = (done + heard) / total;
                };
                show(0);
                const piece = await this.hear(block.from, seconds, show);
                if (this.cancelled) throw new Stopped("Listening was stopped.");
                if (piece.pcm.length / RATE < seconds - 0.05) throw Error("Incomplete recording. Try the selected part again.");
                this.phase = "measure";
                this.detail = `Measuring part ${i + 1} of ${blocks.length}`;
                const notes = block.targets.map((t) => noteOf(t, t.start - piece.time, t.end - piece.time));
                const { reports, shifts } = await this.client!.analyze([piece.pcm, ...piece.sides], RATE, notes, block.targets.map((t) => t.position!), this.syncTuning);
                for (const [j, target] of block.targets.entries()) {
                    if (shifts[j]) late.add(target.bar);
                    const note = keep(target, notes[j].start, reports[j], true);
                    if (note) observations.push({ time: target.start, measured: note });
                }
                done += seconds;
            }
            this.hearing = null;
            reconcileStrings(observations);
            const kept = observations.map(({ measured }) => measured);
            kept.forEach(estimateGaps);
            this.summaries.listen = clockText(total);
            const written = targets;
            const found = kept.filter((n) => !n.flags.includes("uncertain")).length;
            const previous = this.measured.filter((n) => !targets.some((t) => measuredOf([n], t.bar, t.written, t.pass)));
            const expression = mergeExpression(this.expression!, { track: this.track, source: this.source, notes: [...previous, ...kept] }, this.measured.map((n) => n.bar));
            if (countPoints(expression) > MAX_POINTS || expression.some((t) => t.notes.length > MAX_MEASURED) || new TextEncoder().encode(JSON.stringify(expression)).length > 1024 * 1024) {
                throw new Error("Too many measurements to save. Choose a smaller range.");
            }
            if (kept.length) this.$emit("measured", expression);
            const others = kept.filter((note) => differences(note).length).length;
            this.summaries.measure = `${found} of ${written.length} measured`;
            this.results.push(
                `${found} of ${plural(written.length, "note")} measured.${found < written.length ? " The others are covered by other instruments or do not sound clearly." : ""}`,
            );
            if (kept.length) this.results.push(`Measured in ${barRuns(kept.map(({ bar }) => bar))}: the pitch line shows them there.`);
            if (late.size) {
                this.results.push(
                    `${plural(late.size, "bar is", "bars are")} played earlier or later than written, and ${late.size === 1 ? "it was" : "they were"} measured where ${
                        late.size === 1 ? "it sounds" : "they sound"
                    }.`,
                );
            }
            if (others) this.results.push(`${others} ${others === 1 ? "is" : "are"} not played as the tab says. The pitch line shows how.`);
        },
    },
});
</script>

<template>
    <section class="listen-panel" aria-label="Listen to the recording">
        <template v-if="!isRunning">
            <label class="form-check"><input type="checkbox" class="form-check-input" v-model="wantsMarks" /> Place the sync marks</label>
            <label class="form-check" v-if="expression !== null">
                <input type="checkbox" class="form-check-input" v-model="wantsPitch" :disabled="!noteCount" />
                {{ noteCount ? `Measure notes and techniques in ${score.tracks[track].name || "this track"} (${noteCount} notes)` : "No notes to measure" }}
            </label>
            <p v-if="measures && !map">Once the marks are placed, you choose which parts to measure.</p>
        </template>

        <ol class="steps" v-if="isRunning" aria-label="Steps">
            <li v-for="(step, i) in steps" :key="step.key" :class="step.state" :aria-current="step.state === 'now' ? 'step' : undefined">
                <span class="number" aria-hidden="true">{{ step.state === "done" ? "✓" : i + 1 }}</span>
                <span class="label">
                    {{ step.label }}
                    <small v-if="step.state === 'done' && step.summary">{{ step.summary }}</small>
                    <small v-else-if="step.state === 'next' && steps[i - 1]?.state === 'now'">Next</small>
                </span>
            </li>
        </ol>

        <div class="now" v-if="isRunning && phase !== 'choose'">
            <progress :value="progress ?? undefined" max="1" :aria-label="detail || 'Working'"></progress>
            <span role="status">{{ detail }}</span>
            <button type="button" class="btn btn-primary btn-sm" v-if="needsShare" @click="answer(true)">Share the tab's audio</button>
        </div>

        <fieldset class="parts" v-if="parts.length && (phase === 'idle' || phase === 'choose')">
            <legend>{{ phase === "choose" ? "The marks are placed. Choose what to measure:" : "Parts to measure" }}</legend>
            <p class="track">In {{ trackName }}, the track you see. They are marked over the tab.</p>
            <div class="quick">
                <button type="button" class="btn btn-link btn-sm" @click='choose("suggested")'>Suggested</button>
                <button type="button" class="btn btn-link btn-sm" @click='choose("all")'>Whole song</button>
                <button type="button" class="btn btn-link btn-sm" :disabled="!getRange()" @click="chooseSelection">Selection</button>
                <button type="button" class="btn btn-link btn-sm" @click='choose("none")'>None</button>
                <button type="button" class="btn btn-link btn-sm forget" v-if="measured.length && phase === 'idle'" @click="forget()">Delete all measured</button>
            </div>
            <ul>
                <li v-for="(part, i) in parts" :key="part.key" :class="{ pointed: marked.focus === i }" @mouseenter="hovered = part.key" @mouseleave="hovered = null" @focusin="hovered = part.key"
                    @focusout="hovered = null">
                    <button type="button" class="btn btn-link btn-sm forget" v-if="part.measured && phase === 'idle'" :aria-label="`Delete what was measured in ${barsText(part.bars)}`"
                        @click="forget(part)">
                        Delete
                    </button>
                    <label class="form-check">
                        <input type="checkbox" class="form-check-input" :value="part.key" v-model="chosen" @change="selection = null" />
                        <span>Part {{ i + 1 }} · {{ barsText(part.bars) }}<template v-if="bars.placeOf(bars.bars[part.positions[0]].start)?.pass"> · Pass {{ bars.placeOf(bars.bars[part.positions[0]].start)!.pass + 1 }}</template></span>
                        <small>{{ partText(part) }}<template v-if="part.isKept && isVideo"> · heard before</template><template v-if="part.reason"> · {{ part.reason }}</template></small>
                    </label>
                </li>
            </ul>
        </fieldset>

        <div class="actions">
            <template v-if="!isRunning">
                <button type="button" class="btn btn-primary" :disabled="!canStart" @click="start()">
                    {{ !wantsMarks && measures && estimate ? `Listen (${estimate})` : "Listen" }}
                </button>
                <button type="button" class="btn btn-secondary" v-if="hasDoubts" @click="start(true)">Listen to more</button>
            </template>
            <template v-else-if="phase === 'choose'">
                <button type="button" class="btn btn-primary" :disabled="!chosenParts.length" @click="answer(true)">
                    Measure {{ plural(chosenParts.length, "part") }}{{ estimate ? ` (${estimate})` : "" }}
                </button>
                <button type="button" class="btn btn-secondary" @click="answer(false)">Not now</button>
            </template>
            <button type="button" class="btn btn-secondary" v-else @click="stop()">Stop listening</button>
        </div>
        <p v-if="isVideo && !isRunning && !results.length && !error">
            It plays only the parts it needs, at normal speed, and the video is locked meanwhile. The browser asks to share this tab with its audio. What it hears stays in this browser, so it does not
            have to play it again; you can free it in Settings. Nothing is sent.
        </p>
        <p v-if="error" class="problem" role="alert">{{ error }}</p>
        <p v-for="result in results" :key="result">{{ result }}</p>
    </section>
</template>

<style scoped lang="scss">
.listen-panel {
    margin-bottom: 12px;
    padding: 10px 12px;
    border: 1px solid var(--line);
    background: var(--raised);
}

.form-check {
    display: block;
    margin-bottom: 4px;
}

.steps {
    margin: 0 0 8px;
    padding: 0;
    list-style: none;

    li {
        display: flex;
        gap: 8px;
        align-items: baseline;
        padding: 2px 0;
        color: var(--muted);

        &.now {
            color: inherit;
            font-weight: 600;
        }
    }

    .number {
        flex: none;
        width: 1.4em;
        height: 1.4em;
        border: 1px solid currentColor;
        border-radius: 50%;
        font-size: .75rem;
        line-height: 1.3em;
        text-align: center;
    }

    .now .number {
        background: var(--accent);
        border-color: var(--accent);
        color: var(--on-accent);
    }

    small {
        display: block;
        font-weight: normal;
    }
}

.now {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;

    progress {
        flex: 1 1 100%;
        height: 6px;
        accent-color: var(--accent);
    }
}

.parts {
    margin-top: 8px;

    legend {
        font-size: .9rem;
        margin-bottom: 2px;
    }

    .quick {
        display: flex;
        gap: 4px;

        .btn {
            padding: 0 4px;
        }
    }

    ul {
        max-height: 220px;
        overflow-y: auto;
        margin: 0;
        padding: 0;
        list-style: none;
    }

    small {
        display: block;
        color: var(--muted);
    }

    .track {
        margin: 0 0 4px;
    }

    li {
        padding: 2px 4px;

        &.pointed {
            background: rgba(217, 164, 65, 0.16);
        }
    }

    .forget {
        float: right;
        padding: 0 4px;
        color: #ffc46b;
    }
}

.actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-top: 8px;
}

p {
    margin: 8px 0 0;
    color: var(--muted);
    font-size: .85rem;
}

.problem {
    color: #ffc46b;
}
</style>
