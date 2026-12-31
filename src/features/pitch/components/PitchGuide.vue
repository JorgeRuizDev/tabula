<script lang="ts">
import { defineComponent, type PropType } from "vue";
import { FontAwesomeIcon } from "../../../app/icon.ts";
import type { BarMap, TickRange } from "../../player/bar-map.ts";
import { barRuns, centsAt, type Fact, factsOf, measuredLine, type MeasuredNote, measuredOf, type TrackExpression } from "../expression.ts";
import { HeardTick } from "../../player/heard-tick.ts";
import { writtenClock } from "../../sync/media-map.ts";
import { hasTechnique, type WrittenNote } from "../../sync/score-notes.ts";

/** What is seen at once, in milliseconds at the written tempo, and the part of it that already went by */
const WINDOW_MS = 4000;
const PAST = 0.3;
const HEIGHT = 180;
const TOP = 10;
/** For the frets */
const BOTTOM = 64;
const LEFT = 30;
/** In cents. The highest and lowest points of the track can ask for more. */
const HIGHEST = 220;
const LOWEST = -60;
const LINES = [-400, -300, -200, -100, 0, 100, 200, 300, 400, 500, 600];
const LINE_NAMES: Record<number, string> = { 0: "0", 100: "½", 200: "1", 300: "1½", 400: "2", 500: "2½", 600: "3" };

interface Shown {
    written: WrittenNote;
    measured?: MeasuredNote;
    line: [number, number | null][];
}

/** Pitch of the notes of a track as a line that goes by with the music. Only shown: it makes no sound. */
export default defineComponent({
    components: { FontAwesomeIcon },
    props: {
        track: { type: Number, required: true },
        trackName: { type: String, required: true },
        expression: { type: Object as PropType<TrackExpression>, default: undefined },
        getMap: { type: Function as PropType<() => BarMap>, required: true },
        getTick: { type: Function as PropType<() => number>, required: true },
        /** Ticks per millisecond, 0 when stopped */
        getRate: { type: Function as PropType<() => number>, required: true },
        getRange: { type: Function as PropType<() => TickRange | null>, required: true },
        /** Of the audio output, in ms */
        latency: { type: Number, required: true },
        notesOf: { type: Function as PropType<(track: number, bar: number) => WrittenNote[]>, required: true },
        /** Whether it can be measured in a recording */
        canMeasure: { type: Boolean, default: false },
    },
    emits: ["close", "measure"],
    data() {
        return { durationText: "", facts: [] as (Fact & { active: boolean })[], bar: 0, hasMeasured: false };
    },
    computed: {
        measuredBars(): number[] {
            return [...new Set((this.expression?.notes ?? []).map(({ bar }) => bar))];
        },
        hint(): string {
            if (!this.expression?.notes.length) return "As written. Measure a recording to see how it was played.";
            if (this.measuredBars.includes(this.bar)) return "Grey shows the tab. Colour shows the recording. Dots mark estimates.";
            return `As written: bar ${this.bar + 1} was not measured. Measured in ${barRuns(this.measuredBars)}.`;
        },
    },
    watch: {
        track: "forget",
        expression: "forget",
    },
    created() {
        this.heard = new HeardTick();
        this.shown = new Map<number, Shown[]>();
        this.frame = 0;
        this.clock = null;
        this.said = "";
    },
    mounted() {
        const canvas = this.$refs.canvas as HTMLCanvasElement;
        this.observer = new ResizeObserver(() => {
            canvas.width = Math.round(canvas.clientWidth * devicePixelRatio);
            canvas.height = Math.round(HEIGHT * devicePixelRatio);
            const style = getComputedStyle(canvas);
            const color = (name: string) => style.getPropertyValue(name).trim();
            this.colors = { ink: color("--ink"), muted: color("--muted"), line: color("--line"), accent: color("--accent"), cursor: color("--cursor-edge") };
        });
        this.observer.observe(canvas);
        const follow = () => {
            this.draw();
            this.frame = requestAnimationFrame(follow);
        };
        this.frame = requestAnimationFrame(follow);
    },
    unmounted() {
        cancelAnimationFrame(this.frame);
        this.observer.disconnect();
    },
    methods: {
        forget() {
            this.shown.clear();
        },
        notes(position: number): Shown[] {
            const map = this.getMap();
            const bar = map.bars[position].index;
            const pass = map.placeOf(map.bars[position].start)!.pass;
            let notes = this.shown.get(position);
            if (!notes) {
                notes = this.notesOf(this.track, bar).map((written) => {
                    const measured = measuredOf(this.expression?.notes ?? [], bar, written, pass);
                    return { written, measured, line: measured ? measuredLine(measured) : written.line };
                });
                this.shown.set(position, notes);
            }
            return notes;
        },
        draw() {
            const canvas = this.$refs.canvas as HTMLCanvasElement | undefined;
            const context = canvas?.getContext("2d");
            const map = this.getMap();
            if (!canvas?.width || !context || !this.colors || !map.bars.length) return;
            if (this.clock?.map !== map) {
                this.clock = { map, at: writtenClock(map) };
                this.forget();
            }
            const clock = this.clock.at;
            const tick = this.heard.at(this.getTick(), this.getRate(), this.getRange(), this.latency);
            const now = clock(tick);
            const width = canvas.clientWidth;
            const scale = (width - LEFT) / WINDOW_MS;
            const x = (at: number) => LEFT + (clock(at) - now + WINDOW_MS * PAST) * scale;

            // Notes tied from the bars before are still seen
            const position = map.positionAt(tick);
            const visible: (Shown & { start: number })[] = [];
            for (let i = 0; i < map.bars.length && x(map.bars[i].start) < width + scale * 1000; i++) {
                const { start } = map.bars[i];
                for (const note of this.notes(i)) {
                    const at = start + note.written.tick;
                    const last = Math.max(note.written.ticks, note.line.at(-1)?.[0] ?? 0);
                    if (x(at + last) > LEFT) visible.push({ ...note, start: at });
                }
            }
            // Keep the scale fixed while the phrase scrolls.
            const low = Math.min(LOWEST - 40, ...visible.map((n) => Math.min(...n.line.map(([, c]) => c ?? 0)) - 20));
            const high = Math.max(HIGHEST + 80, ...visible.map((n) => Math.max(...n.line.map(([, c]) => c ?? 0)) + 20));
            const y = (cents: number) => TOP + ((high - cents) / (high - low)) * (HEIGHT - TOP - BOTTOM);

            const { colors } = this;
            context.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
            context.clearRect(0, 0, width, HEIGHT);
            context.font = "11px 'Archivo Variable', sans-serif";
            context.textBaseline = "middle";
            context.textAlign = "right";
            context.lineWidth = 1;
            for (const cents of LINES.filter((value) => value > low && value < high)) {
                context.strokeStyle = cents ? colors.line : colors.muted;
                context.fillStyle = colors.muted;
                context.beginPath();
                context.moveTo(LEFT, y(cents));
                context.lineTo(width, y(cents));
                context.stroke();
                context.fillText(LINE_NAMES[Math.abs(cents)] ? (cents < 0 ? "−" : "") + LINE_NAMES[Math.abs(cents)] : "", LEFT - 6, y(cents));
            }
            context.save();
            context.beginPath();
            context.rect(LEFT, 0, width - LEFT, HEIGHT);
            context.clip();
            for (let i = Math.max(0, position - 3); i < map.bars.length && x(map.bars[i].start) < width; i++) {
                context.strokeStyle = colors.line;
                context.beginPath();
                context.moveTo(x(map.bars[i].start), TOP);
                context.lineTo(x(map.bars[i].start), HEIGHT - BOTTOM);
                context.stroke();
            }
            const stroke = (start: number, line: [number, number | null][], end: number) => {
                context.beginPath();
                let isDown = false;
                const to = (at: number, cents: number | null) => {
                    if (cents === null) isDown = false;
                    else if (isDown) context.lineTo(x(start + at), y(cents));
                    else {
                        context.moveTo(x(start + at), y(cents));
                        isDown = true;
                    }
                };
                line.forEach(([at, cents]) => to(at, cents));
                const last = line.at(-1);
                if (last && last[0] < end) to(end, last[1]);
                context.stroke();
            };
            context.lineJoin = "round";
            context.textAlign = "center";
            for (const { written, measured, line, start } of visible) {
                const end = written.ticks;
                const isSpecial = hasTechnique(written) || !!measured;
                if (measured) {
                    context.strokeStyle = colors.muted;
                    context.lineWidth = 1.5;
                    context.setLineDash([4, 4]);
                    stroke(start, written.line, end);
                    context.setLineDash([]);
                }
                context.strokeStyle = measured ? colors.accent : isSpecial ? colors.ink : colors.muted;
                context.lineWidth = isSpecial ? 3 : 2;
                // A note heard less clearly is drawn fainter
                context.globalAlpha = measured ? 0.35 + 0.65 * measured.confidence : 1;
                if (measured?.estimated?.length) {
                    const raw = line.map(([at, value], i): [number, number | null] => [at, measured.curve[i] === null ? null : value]);
                    stroke(start, raw, 0);
                    context.globalAlpha = 0.45;
                    context.setLineDash([2, 3]);
                    for (const [a, b] of measured.estimated) stroke(start, line.slice(a, b + 1), 0);
                    context.setLineDash([]);
                } else stroke(start, line, measured ? 0 : end);
                context.globalAlpha = 1;
            }
            const intervals = visible.map((note) => {
                const { measured, start, written } = note;
                const from = start + (measured?.late ?? 0);
                const to = measured ? start + (note.line.at(-1)?.[0] ?? 0) : start + written.ticks;
                return { ...note, from, to };
            });
            const rows: number[] = [];
            for (const item of intervals) {
                const { start, written, measured, from, to } = item;
                const left = Math.min(start, from);
                const right = Math.max(start + written.ticks, to);
                let row = rows.findIndex((last) => last <= left);
                if (row === -1) row = rows.length;
                rows[row] = right;
                const baseline = HEIGHT - BOTTOM + 7 + row * 9;
                if (baseline > HEIGHT - 4) continue;
                context.fillStyle = colors.muted;
                context.globalAlpha = 0.55;
                context.fillRect(x(start), baseline, Math.max(1, x(start + written.ticks) - x(start)), 2);
                context.globalAlpha = 1;
                if (measured) {
                    context.fillStyle = colors.accent;
                    context.globalAlpha = measured.flags.includes("uncertain") ? 0.45 : tick >= from && tick < to ? 1 : 0.7;
                    context.fillRect(x(from), baseline + 3, Math.max(1, x(to) - x(from)), 4);
                    if (measured.endUncertain) {
                        context.clearRect(x(to) - 2, baseline + 3, 2, 4);
                        context.fillRect(x(to), baseline + 3, 1, 4);
                    }
                    context.globalAlpha = 1;
                }
                if (written.fret >= 0 && x(right) - x(left) > 14) {
                    context.fillStyle = colors.ink;
                    context.fillText(String(written.fret), x(left) + 7, baseline - 1);
                }
            }
            const playing = intervals.filter((item) => tick >= item.from && tick < item.to);
            const present = playing.find(({ measured, written }) => measured && hasTechnique(written)) ?? playing.find(({ measured }) => measured) ?? playing.find(({ written }) =>
                hasTechnique(written)
            ) ?? playing[0];
            context.strokeStyle = colors.cursor;
            context.lineWidth = 2;
            context.beginPath();
            context.moveTo(x(tick), 0);
            context.lineTo(x(tick), HEIGHT);
            context.stroke();
            for (const item of playing) {
                const cents = centsAt(item.line, tick - item.start);
                if (cents === null) continue;
                context.fillStyle = colors.cursor;
                context.beginPath();
                context.arc(x(tick), y(cents), 5, 0, 7);
                context.fill();
            }
            context.restore();
            this.say(present, present ? tick - present.start : 0, map.bars[position].index);
            const active = playing.filter((item) => item.measured?.durationMs);
            const durations = active.map((item) => {
                const note = item.measured!;
                const writtenMs = Math.round(clock(item.start + item.written.ticks) - clock(item.start));
                const uncertain = note.endUncertain || note.startUncertain || note.flags.includes("uncertain");
                return `${item.written.fret} · ${writtenMs} → ${note.durationMs} ms${uncertain ? " ?" : ""}`;
            });
            if (active.some((n) => n.measured!.flags.includes("unison"))) durations.push("Shared pitch");
            // A chord is one attack. Report sustain only across a later attack
            // on a different string, with enough independent measured sound.
            const clear = active.filter((n) => !n.measured!.flags.includes("uncertain"));
            const pairs = clear.flatMap((a) =>
                clear.filter((b) => b.start > a.start && a.written.string !== b.written.string).map((b) => {
                    const ms = Math.round((Math.min(a.to, b.to) - Math.max(a.from, b.from)) / b.measured!.pace);
                    const unsure = a.measured!.endUncertain || b.measured!.startUncertain;
                    return { ms, unsure };
                })
            );
            const overlap = pairs.filter(({ ms }) => ms >= 20).sort((a, b) => Number(a.unsure) - Number(b.unsure) || b.ms - a.ms)[0];
            if (overlap) durations.push(overlap.unsure ? "Overlap ?" : `Overlap ${overlap.ms} ms`);
            this.durationText = durations.join(" / ");
        },
        /** The texts only change with the note, or when something starts or ends in it. */
        say(present: Shown | undefined, tick: number, bar: number) {
            let facts: (Fact & { active: boolean })[] = [];
            if (present?.measured) {
                const { late, pace } = present.measured;
                const ms = (tick - late) / pace;
                facts = factsOf(present.measured, present.written).map((fact) => ({ ...fact, active: ms >= fact.from && ms <= fact.to }));
            }
            const said = JSON.stringify([bar, facts, !!present?.measured]);
            if (said === this.said) return;
            this.said = said;
            this.bar = bar;
            this.facts = facts;
            this.hasMeasured = !!present?.measured;
        },
    },
});
</script>

<template>
    <section class="pitch-guide" aria-label="Pitch line">
        <div class="header">
            <strong>Pitch</strong>
            <span class="place" :title="trackName">Bar {{ bar + 1 }} · {{ trackName }}</span>
            <button type="button" class="btn btn-secondary btn-sm" v-if="canMeasure" @click="$emit('measure')">Measure…</button>
            <button type="button" class="close" aria-label="Close the pitch line" title="Close" @click="$emit('close')"><font-awesome-icon icon="xmark" /></button>
        </div>
        <canvas ref="canvas" role="img" aria-label="Pitch of each note in tones over its fret"></canvas>
        <div class="duration">{{ durationText || "Written · Played" }}</div>
        <dl class="facts">
            <div v-for="fact in facts" :key="fact.name" :class="{ active: fact.active }">
                <dt>{{ fact.name }}</dt>
                <dd>{{ fact.text }}</dd>
            </div>
            <p v-if="!hasMeasured || !facts.length">{{ hint }}</p>
        </dl>
    </section>
</template>

<style scoped lang="scss">
.pitch-guide {
    width: min(480px, 100vw);
    padding: 4px 8px 6px;
    border: 1px solid var(--edge);
    background: var(--surface);
    color: var(--ink);
}

.duration {
    font-size: .75rem;
    color: var(--muted);
    min-height: 1.2em;
}
.header {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 34px;
}

.place {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    color: var(--muted);
    font-size: .78rem;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.close {
    width: 36px;
    height: 34px;
    border: 0;
    background: none;
    color: var(--ink);

    &:hover {
        background: var(--raised);
    }
}

canvas {
    display: block;
    width: 100%;
    height: 180px;
}

// Room for four, so that the line does not jump at each note
.facts {
    height: 74px;
    margin: 4px 0 0;
    overflow-y: auto;
    font-size: .82rem;
    line-height: 1.25;

    div {
        color: var(--muted);
    }
    .active {
        color: var(--ink);
    }
    p {
        margin: 0;
        color: var(--muted);
    }
    dt {
        display: inline;
        margin-right: 6px;
        font-weight: 700;
    }
    .active dt {
        color: var(--accent);
    }
    dd {
        display: inline;
        margin: 0;
    }
}
</style>
