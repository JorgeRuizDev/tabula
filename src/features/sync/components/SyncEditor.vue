<script lang="ts">
import { clamp } from "@/shared/math.ts";
import { defineComponent, type PropType } from "vue";
import { MIN_MARKS, parseMarks, resolveMarks, type StoredSync, type SyncMark } from "../sync-map.ts";
import { type BarMap, routeOf } from "../../player/bar-map.ts";
import type { model } from "@coderline/alphatab";
import { barOfMark, beatTicks } from "../media-map.ts";
import NumberField from "../../../shared/components/NumberField.vue";
import TapSync from "./TapSync.vue";

const videoOffsets = [-1000, -500, -100, -50, -10, 10, 50, 100, 500, 1000];

/** The GPC editor stages each change immediately. The standalone panel confirms its map separately. */
export default defineComponent({
    components: { NumberField, TapSync },
    props: {
        direct: { type: Boolean, default: false },
        /** The selected mark was chosen on the score: its actions open there */
        pinned: { type: Boolean, default: false },
        selectedIndex: { type: Number, default: 0 },
        note: { type: Object as PropType<{ bar: number; position: number } | null>, default: null },
        media: { type: Object as PropType<StoredSync & { simpleSync: number }>, required: true },
        bars: { type: Object as PropType<BarMap>, required: true },
        /** Zero-based bar of the cursor */
        firstBar: { type: Number, required: true },
        /** Zero-based first bar that changed since the marks were confirmed */
        changedBar: { type: Number as PropType<number | null>, default: null },
        isPreviewing: { type: Boolean, required: true },
        /** Where the recording is, in milliseconds */
        mediaTime: { type: Function as PropType<() => number>, required: true },
        /** To tap their notes. Only in the editor. */
        tracks: { type: Array as PropType<model.Track[]>, default: () => [] },
        tapTime: { type: Function as PropType<() => number | null>, default: () => null },
    },
    emits: ["preview", "stop", "confirm", "close", "draft", "listen", "select", "play", "unpin", "roll", "halt", "audition", "point"],
    data() {
        // A new video has a zero offset, but no user mark at 00:00.
        const marks = this.media.syncMethod === "advanced"
            ? parseMarks(this.media.advancedSync).marks
            : this.direct && !this.media.simpleSync
            ? []
            : [{ bar: 0, pass: 0, position: 0, ms: this.media.simpleSync }];
        return { marks, next: { bar: this.firstBar, pass: 0, position: 0 }, hasListened: false, needsPass: false, videoOffsets, listening: -1, dismissed: false, isFine: false };
    },
    computed: {
        activeIndex(): number {
            return clamp(this.selectedIndex, 0, this.marks.length - 1);
        },
        selectedMark(): SyncMark | undefined {
            return this.marks[this.activeIndex];
        },
        resolved() {
            return resolveMarks(this.marks, routeOf(this.bars));
        },
        problems(): string[] {
            const { problems } = this.resolved;
            return problems.length > 0 || this.marks.length >= MIN_MARKS ? problems : [`Add at least ${MIN_MARKS} marks`];
        },
        hasRepeats(): boolean {
            return this.bars.bars.length > this.bars.barCount;
        },
    },
    watch: {
        // A new selection opens its actions again
        pinned() {
            this.dismissed = false;
        },
        selectedIndex() {
            this.dismissed = false;
        },
        note: {
            immediate: true,
            handler(note: { bar: number; position: number } | null) {
                this.dismissed = false;
                if (!note) return;
                const { bar, position } = note;
                const ms = this.mediaTime();
                const candidates = this.bars.bars.filter((item) => item.index === bar);
                const points = this.resolved.points;
                const before = points.findLast((point) => point.ms < ms);
                const after = points.find((point) => point.ms > ms);
                const valid = candidates.flatMap((item, pass) => {
                    const tick = item.start + position * (item.end - item.start);
                    return (!before || tick > before.tick) && (!after || tick < after.tick) ? [pass] : [];
                });
                this.needsPass = candidates.length > 1 && valid.length !== 1;
                this.next = { bar, position, pass: valid[0] ?? 0 };
            },
        },
    },
    methods: {
        barOfMark,
        beatOf(mark: Omit<SyncMark, "ms">): number {
            const bar = barOfMark(this.bars, mark);
            return bar ? Number((1 + (mark.position * (bar.end - bar.start)) / beatTicks(bar)).toFixed(3)) : 1;
        },
        positionOf(mark: Omit<SyncMark, "ms">, beat: number): number {
            const bar = barOfMark(this.bars, mark);
            return bar ? clamp(((beat - 1) * beatTicks(bar)) / (bar.end - bar.start), 0, 1) : 0;
        },
        edit(mark: Partial<SyncMark>, field: "bar" | "pass" | "beat" | "seconds", text: string) {
            const value = Number(text);
            if (!Number.isFinite(value)) {
                return;
            }
            if (field === "beat") {
                mark.position = this.positionOf(mark as SyncMark, value);
            } else if (field === "seconds") {
                mark.ms = Math.round(value * 1000);
            } else {
                mark[field] = Math.max(0, Math.round(value) - 1);
            }
            if (mark !== this.next) this.changed();
            else if (field === "bar") {
                this.next.pass = 0;
                this.needsPass = this.bars.bars.filter(({ index }) => index === this.next.bar).length > 1;
            }
        },
        /** Marks that were found by listening */
        show(marks: SyncMark[]) {
            this.marks = marks.map((mark) => ({ ...mark }));
        },
        /** The same, still to be checked and confirmed */
        replace(marks: SyncMark[]) {
            this.show(marks);
            this.changed();
        },
        /** Works while it plays: press it on the beat and the next bar is ready. */
        markNow() {
            const ms = Math.round(this.mediaTime());
            const { bar, pass, position } = this.next;
            this.marks = [...this.marks.filter((mark) => mark.bar !== bar || mark.pass !== pass || mark.position !== position), { bar, pass, position, ms }];
            this.marks = this.resolved.marks.length === this.marks.length ? this.resolved.marks : this.marks;
            this.$emit("select", this.marks.findIndex((mark) => mark.bar === bar && mark.pass === pass && mark.position === position));

            this.changed();
            const played = barOfMark(this.bars, this.next);
            const following = played && this.bars.bars[this.bars.bars.indexOf(played) + 1];
            if (following) {
                const pass = this.bars.bars.filter((other) => other.index === following.index && other.start < following.start).length;
                this.next = { bar: following.index, pass, position: 0 };
            }
        },
        remove(mark: SyncMark) {
            const index = this.marks.indexOf(mark);
            this.marks = this.marks.filter((other) => other !== mark);
            const selected = this.activeIndex - Number(index < this.activeIndex);
            this.$emit("select", Math.min(selected, Math.max(0, this.marks.length - 1)));
            this.changed();
        },
        timeOf(ms: number) {
            return `${Math.floor(ms / 60000)}:${((ms % 60000) / 1000).toFixed(3).padStart(6, "0")}`;
        },
        shift(ms: number) {
            this.marks = this.marks.map((mark) => ({ ...mark, ms: mark.ms + ms }));
            this.changed();
        },
        nudge(ms: number) {
            if (!this.selectedMark) return;
            this.selectedMark.ms += ms;
            this.changed();
        },
        listen(mark: SyncMark, index: number) {
            if (this.isPreviewing && this.listening === index) {
                this.$emit("stop");
                return;
            }
            this.listening = index;
            this.$emit("listen", this.marks, mark);
        },
        changed() {
            this.hasListened = false;
            this.$emit("stop");
            this.$emit("draft", this.marks.map((mark) => ({ ...mark })));
        },
        preview(part: number) {
            this.$emit("preview", this.resolved.marks, part);
            this.$nextTick(() => this.hasListened = this.isPreviewing);
        },
    },
});
</script>

<template>
    <div class="sync-editor" :class="{ direct }">
        <div class="header">
            <strong>Sync marks</strong>
            <button type="button" class="btn-close" aria-label="Close" @click='$emit("close")'></button>
        </div>
        <slot />
        <TapSync v-if="direct" :marks="marks" :bars="bars" :tracks="tracks" :tap-time="tapTime" :is-previewing="isPreviewing"
            @marks="replace" @stop="$emit('stop')" @halt="$emit('halt')" @point="$emit('point', $event)"
            @roll="(from, rate) => $emit('roll', from, rate)" @audition="(window, ms, rate) => $emit('audition', window, ms, rate)" />
        <button v-if="direct" type="button" class="btn btn-secondary btn-sm fine" :aria-expanded="isFine"
            @click="isFine = !isFine">Fine adjustment · {{ marks.length }} {{ marks.length === 1 ? "mark" : "marks" }}</button>
        <div v-show="!direct || isFine">
            <p class="hint" v-if="direct">Select a note and press Mark now. Double-click a bar to play from there.</p>
            <p class="hint" v-else>Choose a time, select a note and press Mark now.</p>
            <p class="warning" v-if="changedBar !== null" role="status">
            The score changed around bar {{ changedBar + 1 }}. Check the marks from there on, and the earlier ones if you added or removed bars.
        </p>

            <div class="next">
                <label>Bar <NumberField class="form-control" min="1" :max="bars.barCount" :value="next.bar + 1" @commit='edit(next, "bar", $event)' /></label>
                <label v-if="hasRepeats && (note || needsPass)">Pass
                <select class="form-select" :value="needsPass ? '' : next.pass" @change="next.pass = Number(($event.target as HTMLSelectElement).value); needsPass = false">
                    <option value="" disabled>Choose</option>
                    <option v-for="i in bars.bars.filter(item => item.index === next.bar).length" :key="i" :value="i - 1">{{ i }}</option>
                </select>
            </label>
                <label v-else-if="hasRepeats">Pass <NumberField class="form-control" min="1" :value="next.pass + 1" @commit='edit(next, "pass", $event)' /></label>
                <label>Beat <NumberField class="form-control" min="1" step="any" :value="beatOf(next)" @commit='edit(next, "beat", $event)' /></label>
                <button type="button" class="btn btn-primary" :disabled="needsPass || !barOfMark(bars, next)" @click="markNow()">Mark now</button>
            </div>

            <table>
                <thead v-if="!direct">
                    <tr>
                        <th scope="col">Bar</th>
                        <th scope="col" v-if="hasRepeats">Pass</th>
                        <th scope="col">Beat</th>
                        <th scope="col">Seconds</th>
                        <td></td>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="(mark, i) in marks" :key="i" :class="{ affected: changedBar !== null && mark.bar >= changedBar, selected: direct && activeIndex === i }"
                        @click="direct && $emit('select', i)" @focusin="direct && $emit('select', i)">
                        <td v-if="direct" class="mark-radio">
                            <input type="radio" class="form-check-input" name="sync-mark" :checked="activeIndex === i" :aria-label="`Select mark ${i + 1}`" @change="$emit('select', i)" />
                        </td>
                        <td>
                            <span v-if="direct">Bar</span>
                            <NumberField class="form-control" min="1" :aria-label="`Bar of mark ${i + 1}`" :value="mark.bar + 1" @commit='edit(mark, "bar", $event)' />
                        </td>
                        <td v-if="hasRepeats">
                            <span v-if="direct">Pass</span>
                            <NumberField class="form-control" min="1" :aria-label="`Pass of mark ${i + 1}`" :value="mark.pass + 1" @commit='edit(mark, "pass", $event)' />
                        </td>
                        <td>
                            <span v-if="direct">Beat</span>
                            <NumberField class="form-control" min="1" step="any" :aria-label="`Beat of mark ${i + 1}`" :value="beatOf(mark)" @commit='edit(mark, "beat", $event)' />
                        </td>
                        <td>
                            <span v-if="direct">Video (s)</span>
                            <NumberField class="form-control time" step="0.001" :aria-label="`Seconds of mark ${i + 1}`" :value="mark.ms / 1000" @commit='edit(mark, "seconds", $event)' />
                        </td>
                        <td><button type="button" class="btn btn-secondary" :aria-label="`Delete mark ${i + 1}`" @click.stop="remove(mark)">×</button></td>
                        <td v-if="direct" class="mark-actions">
                            <button type="button" class="btn btn-primary" @click="listen(mark, i)">{{ isPreviewing && listening === i ? "Stop" : "Listen to mark" }}</button>
                        </td>
                    </tr>
                </tbody>
            </table>

            <!-- The actions of the selection, under it on the score -->
            <Teleport v-if="direct && !dismissed && (pinned ? selectedMark : isFine && note)" defer to="#score-popover">
                <div class="score-popover rehearsal-dark" role="dialog" :aria-label="pinned && selectedMark ? `Mark ${activeIndex + 1}` : 'New mark'">
                    <div class="pop-header">
                        <strong
                            v-if="pinned && selectedMark">Mark · bar {{ selectedMark.bar + 1 }}<template v-if="hasRepeats">, pass {{ selectedMark.pass + 1 }}</template>, beat {{ beatOf(selectedMark) }}</strong>
                        <strong v-else>Bar {{ next.bar + 1 }}, beat {{ beatOf(next) }}</strong>
                        <button type="button" class="btn-close btn-close-white" aria-label="Close" @click='dismissed = true; $emit("unpin")'></button>
                    </div>
                    <template v-if="pinned && selectedMark">
                        <div class="pop-time">{{ timeOf(selectedMark.ms) }}</div>
                        <div class="pop-steps" role="group" :aria-label="`Video adjustment for mark ${activeIndex + 1} in milliseconds`">
                            <button v-for="ms in [-50, -10, 10, 50]" :key="ms" type="button" class="btn btn-secondary"
                                :aria-label="`Video ${ms < 0 ? 'earlier' : 'later'} by ${Math.abs(ms)} ms for mark ${activeIndex + 1}`"
                                @click="nudge(ms)">{{ ms < 0 ? "−" : "+" }}{{ Math.abs(ms) }}</button>
                        </div>
                        <div class="pop-actions">
                            <button type="button" class="btn btn-primary"
                                @click="listen(selectedMark, activeIndex)">{{ isPreviewing && listening === activeIndex ? "Stop" : "Listen to mark" }}</button>
                            <button type="button" class="btn btn-secondary danger" @click="remove(selectedMark)">Delete</button>
                        </div>
                        <p class="pop-hint">Alt + ← / → moves it 10 ms. The note stays in place.</p>
                    </template>
                    <template v-else>
                        <label v-if="hasRepeats && needsPass" class="pop-pass">Pass
                        <select class="form-select form-select-sm" value="" @change="next.pass = Number(($event.target as HTMLSelectElement).value); needsPass = false">
                            <option value="" disabled>Choose</option>
                            <option v-for="i in bars.bars.filter(item => item.index === next.bar).length" :key="i" :value="i - 1">{{ i }}</option>
                        </select>
                    </label>
                        <div class="pop-actions">
                            <button type="button" class="btn btn-primary" :disabled="needsPass || !barOfMark(bars, next)" @click="markNow()">Mark now <kbd>M</kbd></button>
                            <button type="button" class="btn btn-secondary" @click='$emit("play", next.bar)'>Play from the bar</button>
                        </div>
                        <p class="pop-hint">Press Mark now on the beat while the video plays. The next bar is then ready.</p>
                    </template>
                </div>
            </Teleport>
            <div v-if="!direct" class="buttons" role="group" aria-label="Move all the marks">
                <span>Move all</span>
                <button v-for="ms in [-50, -10, 10, 50]" :key="ms" type="button" class="btn btn-secondary btn-sm" @click="shift(ms)">{{ ms > 0 ? "+" : "−" }}{{ Math.abs(ms) }} ms</button>
            </div>

            <ul class="problems" v-if="!direct && problems.length > 0" role="status">
                <li v-for="problem in problems" :key="problem">{{ problem }}</li>
            </ul>

            <div v-if="!direct" class="buttons" role="group" aria-label="Listen with the click">
                <span>Listen</span>
                <button type="button" class="btn btn-secondary" :disabled="problems.length > 0" @click="preview(0)">Start</button>
                <button type="button" class="btn btn-secondary" :disabled="problems.length > 0" @click="preview(0.5)">Middle</button>
                <button type="button" class="btn btn-secondary" :disabled="problems.length > 0" @click="preview(1)">End</button>
                <button type="button" class="btn btn-secondary" v-if="isPreviewing" @click='$emit("stop")'>Stop</button>
            </div>

            <button v-if="!direct" type="button" class="btn btn-primary w-100" :disabled="problems.length > 0 || !hasListened" @click='$emit("confirm", resolved.marks)'>Confirm</button>
            <p class="hint" v-if="!direct && problems.length === 0 && !hasListened">Listen to the click over the recording before confirming.</p>
        </div>
    </div>
</template>

<style scoped lang="scss">
@use "../../../shared/styles/popover.scss" as *;

.sync-editor {
    width: 100%;
    min-width: 0;
    padding: 10px 12px;
    color: var(--ink);
    overflow-x: auto;
}

.header,
.next,
.buttons {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 12px;
}

.header {
    justify-content: space-between;
}

.next {
    align-items: flex-end;
    flex-wrap: wrap;
}

.buttons {
    flex-wrap: wrap;

    span {
        min-width: 60px;
    }
}

.form-control {
    width: 72px;

    &.time {
        width: 110px;
    }
}

.direct {
    table,
    tbody {
        display: block;
    }
    tr {
        display: flex;
        align-items: end;
        flex-wrap: wrap;
        gap: 6px;
        padding: 8px;
        margin-bottom: 6px;
        border: 1px solid var(--line);
        border-radius: 6px;
        cursor: pointer;
        &.selected {
            background: var(--soft-accent);
            border-color: var(--accent);
        }
        &:hover:not(.selected) {
            background: var(--raised);
        }
    }
    td {
        padding: 0;
    }
    td span {
        font-size: .8rem;
        color: var(--muted);
    }
    .mark-radio {
        align-self: center;
    }
    .form-check-input {
        margin: 0;
        cursor: pointer;
    }
    .form-control {
        width: 54px;
    }
    .time {
        width: 84px;
    }
    .mark-actions {
        flex: 1 1 100%;
        .btn {
            padding: 4px 10px;
            font-size: .85rem;
        }
    }
}

.score-popover {
    @include score-popover(290px);
    .pop-header {
        margin-bottom: 8px;
    }
    .pop-time {
        font-size: 1.3rem;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        margin-bottom: 8px;
    }
    .pop-steps {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 4px;
        margin-bottom: 8px;
        .btn {
            min-height: 36px;
            padding: 4px 2px;
            font-variant-numeric: tabular-nums;
        }
    }
    .pop-actions {
        display: flex;
        gap: 6px;
        .btn {
            min-height: 38px;
        }
        .btn-primary {
            flex: 1;
        }
    }
    .pop-pass {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-bottom: 8px;
    }
    .pop-hint {
        margin: 8px 0 0;
        font-size: .78rem;
        color: var(--muted);
    }
    .danger {
        color: #f0a08c;
    }
    kbd {
        margin-left: 4px;
        padding: 0 4px;
        font-size: .7rem;
        background: rgb(0 0 0 / 20%);
        color: inherit;
    }
}

.fine {
    margin-bottom: 10px;
}

.offsets {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 4px;
    padding: 6px 10px 8px;
    background: var(--surface);
    border-top: 1px solid var(--edge);
    span {
        grid-column: 1 / -1;
        font-size: .85rem;
        color: var(--accent);
    }
    .btn {
        min-height: 34px;
        padding: 4px 2px;
        font-size: .9rem;
        font-variant-numeric: tabular-nums;
    }
}

table {
    margin-bottom: 12px;

    th,
    td {
        padding: 2px 8px 2px 0;
    }
}

.affected td {
    border-left: 3px solid #d9a441;
    padding-left: 6px;

    ~ td {
        border-left: 0;
    }
}

.hint {
    font-size: 0.85rem;
    color: var(--muted);
}

@media (max-width: 740px) {
    .header,
    .hint {
        margin-bottom: 4px;
    }
    .next {
        gap: 5px;
    }
    .next .form-control {
        width: 60px;
    }
}
.warning,
.problems {
    color: #f0c674;
}

.problems {
    padding-left: 18px;
}
</style>
