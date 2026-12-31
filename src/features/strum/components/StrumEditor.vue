<script lang="ts">
import { defineComponent, type PropType } from "vue";
import type { BarMap } from "../../player/bar-map.ts";
import {
    assign,
    type Attack,
    divisionNames,
    divisionOf,
    divisionsFor,
    fits,
    guideFor,
    type GuideStep,
    MAX_PATTERNS,
    newPattern,
    parseBars,
    parsePattern,
    patternFor,
    patternText,
    removePattern,
    strokes,
    type StrumAssignment,
    type StrumBook,
    type StrumPattern,
    withDivision,
} from "../strum.ts";
import StrumRow from "./StrumRow.vue";

/** Strumming patterns of the song and the bars that use them (R70). The page saves them. */
export default defineComponent({
    components: { StrumRow },
    props: {
        book: { type: Object as PropType<StrumBook>, required: true },
        track: { type: Number, required: true },
        trackName: { type: String, required: true },
        map: { type: Object as PropType<BarMap>, required: true },
        selectedId: { type: String, default: "" },
        selectedBars: { type: Array as PropType<number[]>, required: true },
        cursorBar: { type: Number, required: true },
        attacksOf: { type: Function as PropType<(track: number, bar: number) => Attack[]>, required: true },
    },
    emits: { change: (book: StrumBook) => !!book, select: (id: string) => !!id, close: () => true },
    data() {
        return { divisionNames, selected: this.selectedId, newName: "", barsText: "", problem: "", warning: "", accentMode: false };
    },
    computed: {
        pattern(): StrumPattern | undefined {
            return this.book.patterns.find(({ id }) => id === this.selected);
        },
        meter() {
            return this.map.first(this.cursorBar)!;
        },
        attacks(): Attack[] {
            return this.attacksOf(this.track, this.cursorBar);
        },
        source() {
            return patternFor(this.book, this.track, this.cursorBar);
        },
        steps(): GuideStep[] {
            const pattern = this.pattern!;
            return guideFor({ patterns: [pattern], assignments: [{ track: 0, bar: 0, pattern: pattern.id, status: "ok" }] }, 0, 0, pattern, []).steps;
        },
        divisions(): number[] {
            const options = divisionsFor(this.pattern!);
            return options.includes(this.pattern!.division) ? options : [...options, this.pattern!.division];
        },
        assigned(): StrumAssignment[] {
            return this.book.assignments.filter(({ track, pattern, status }) => pattern === this.selected && (track === this.track || status === "pending")).sort((a, b) => a.bar - b.bar);
        },
    },
    watch: {
        selectedBars: {
            immediate: true,
            handler(bars: number[]) {
                this.barsText = bars.map((bar) => bar + 1).join(", ");
                this.warning = "";
            },
        },
        selected(id: string) {
            this.$emit("select", id);
            this.problem = "";
            this.warning = "";
            this.accentMode = false;
        },
    },
    methods: {
        patternText,
        barsOf({ id }: StrumPattern): string {
            const bars = this.book.assignments.filter(({ track, pattern, status }) => pattern === id && track === this.track && status === "ok").map(({ bar }) => bar + 1).sort((a, b) => a - b);
            return bars.length ? `Bars ${bars.join(", ")}` : "Not used in this track";
        },
        add(pattern: StrumPattern) {
            if (this.book.patterns.length >= MAX_PATTERNS) {
                this.problem = `A song has room for ${MAX_PATTERNS} patterns.`;
                return;
            }
            this.newName = "";
            this.selected = pattern.id;
            this.$emit("change", { ...this.book, patterns: [...this.book.patterns, pattern] });
        },
        create(from: "empty" | "beats" | "score") {
            const name = this.newName.trim() || `Pattern ${this.book.patterns.length + 1}`;
            const division = divisionOf(this.attacks, this.meter);
            const pattern = newPattern(name, this.meter, division, from === "beats");
            if (from !== "score") return this.add(pattern);
            if (this.source) return this.add({ ...this.source, id: pattern.id, name });
            const guide = guideFor(this.book, this.track, this.cursorBar, this.meter, this.attacks);
            this.add({ ...pattern, strokes: guide.steps.map(({ stroke }) => stroke), accents: guide.steps.flatMap((step, i) => step.accent ? [i] : []) });
        },
        duplicate() {
            const { name, ...rest } = this.pattern!;
            this.add({ ...rest, name: `${name.slice(0, 500)} (copy)`, id: crypto.randomUUID(), strokes: [...rest.strokes] });
        },
        update(pattern: StrumPattern) {
            this.$emit("change", { ...this.book, patterns: this.book.patterns.map((old) => old.id === pattern.id ? pattern : old) });
        },
        rename(input: HTMLInputElement) {
            const name = input.value.trim();
            if (name) {
                this.update({ ...this.pattern!, name });
            } else {
                input.value = this.pattern!.name;
            }
        },
        toggle(step: number) {
            const pattern = this.pattern!;
            const accents = new Set(pattern.accents);
            if (this.accentMode) {
                if (pattern.strokes[step] === "none") return;
                if (accents.has(step)) accents.delete(step);
                else accents.add(step);
                this.update({ ...pattern, accents: [...accents] });
                return;
            }
            const next = strokes[(strokes.indexOf(pattern.strokes[step]) + 1) % strokes.length];
            if (next === "none") accents.delete(step);
            this.update({ ...pattern, strokes: pattern.strokes.with(step, next), accents: [...accents] });
        },
        enterText(input: HTMLInputElement) {
            try {
                this.update(parsePattern(input.value, this.pattern!));
                this.problem = "";
            } catch (error) {
                this.problem = (error as Error).message;
                input.value = patternText(this.pattern!);
            }
        },
        setDivision(division: number) {
            this.update(withDivision(this.pattern!, division));
        },
        assignTo() {
            this.problem = "";
            try {
                const bars = parseBars(this.barsText, this.map.barCount);
                const other = bars.filter((bar) => !this.map.first(bar) || !fits(this.pattern!, this.map.first(bar)!));
                this.warning = other.length ? `Different pulse count in bars ${other.map((bar) => bar + 1).join(", ")}. The pattern is trimmed or repeated to fit.` : "";
                this.$emit("change", assign(this.book, this.track, bars, this.selected));
            } catch (error) {
                this.problem = (error as Error).message;
            }
        },
        release(assignment: StrumAssignment) {
            this.$emit("change", { ...this.book, assignments: this.book.assignments.filter((other) => other !== assignment) });
        },
        remove() {
            this.$emit("change", removePattern(this.book, this.selected));
        },
    },
});
</script>

<template>
    <div class="strum-editor">
        <div class="header">
            <strong>Strumming patterns</strong>
            <button type="button" class="btn-close btn-close-white" aria-label="Close" @click='$emit("close")'></button>
        </div>

        <div class="new">
            <input class="form-control" aria-label="New pattern" placeholder="Pattern alias" maxlength="512" v-model="newName" />
            <span>For {{ meter.numerator }}/{{ meter.denominator }}, as bar {{ cursorBar + 1 }}:</span>
            <button type="button" class="btn btn-sm btn-primary" @click='create("empty")'>Empty</button>
            <button type="button" class="btn btn-sm btn-primary" @click='create("beats")'>From the beats</button>
            <button type="button" class="btn btn-sm btn-primary" @click='create("score")'>Extract from bar {{ cursorBar + 1 }}</button>
            <span v-if="source">{{ source.name }}</span>
        </div>

        <ul v-if="book.patterns.length">
            <li v-for="item in book.patterns" :key="item.id">
                <button type="button" class="btn" :class='item.id === selected ? "btn-primary" : "btn-secondary"' :aria-pressed="item.id === selected"
                    @click="selected = item.id">{{ item.name }}</button>
                <span>{{ item.numerator }}/{{ item.denominator }} · {{ barsOf(item) }}</span>
            </li>
        </ul>
        <p v-else>There are no patterns yet. Go to a bar of the score and start one from it.</p>

        <div class="editor" role="group" :aria-label="`Edit ${pattern.name}`" v-if="pattern">
            <div class="fields">
                <label>Alias<input class="form-control" maxlength="512" :value="pattern.name" @change="rename($event.target as HTMLInputElement)" /></label>
                <label>Steps<select class="form-select" aria-label="Steps of the pattern" :value="pattern.division" @change="setDivision(Number(($event.target as HTMLSelectElement).value))">
                    <option v-for="option in divisions" :key="option" :value="option">{{ divisionNames[option] ?? option + " steps per whole note" }}</option>
                </select></label>
            </div>
            <label class="sequence">Pattern
                <input class="form-control" :value="patternText(pattern)" maxlength="384" placeholder="UDUD-UD" @change="enterText($event.target as HTMLInputElement)" />
            </label>
            <p class="hint">U up · D down · x muted · - rest · &gt; accent. Edits affect every bar using this pattern.</p>
            <button type="button" class="btn btn-sm" :class="accentMode ? 'btn-primary' : 'btn-secondary'" :aria-pressed="accentMode" @click="accentMode = !accentMode">Accent &gt;</button>
            <StrumRow :steps="steps" is-editable @toggle="toggle" />
            <p class="problem" role="status" v-if="warning">{{ warning }}</p>
            <form class="assign" @submit.prevent="assignTo()">
                <label>Bars of {{ trackName }}<input class="form-control" aria-label="Bars" placeholder="5, 7-9" v-model="barsText" /></label>
                <button class="btn btn-primary" :disabled="!barsText.trim()">Use in these bars</button>
                <button type="button" class="btn btn-secondary" @click="duplicate()">Duplicate</button>
                <button type="button" class="btn btn-secondary" @click="remove()">Delete</button>
            </form>
            <p class="problem" role="alert" v-if="problem">{{ problem }}</p>
            <div class="bars">
                <span v-for="(item, i) in assigned" :key="i">
                    Bar {{ item.bar + 1 }}<template v-if='item.status === "pending"'> of the previous score, without a place</template>
                    <button type="button" class="btn btn-sm btn-secondary" :aria-label="`Stop using it in bar ${item.bar + 1}`" @click="release(item)">Remove</button>
                </span>
            </div>
        </div>
        <p class="problem" role="alert" v-else-if="problem">{{ problem }}</p>
    </div>
</template>

<style scoped lang="scss">
.strum-editor {
    padding: 0 16px 16px;
    color: var(--ink);
}

.header {
    position: sticky;
    top: 0;
    z-index: 3;
    display: flex;
    justify-content: space-between;
    padding: 12px 0;
    background-color: var(--surface);
}

.new,
.fields,
.assign,
.bars {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 8px;
    margin-bottom: 10px;
}

.new {
    align-items: center;

    input {
        flex-basis: 100%;
    }
}

ul {
    padding: 0;
    list-style: none;

    li {
        display: flex;
        align-items: center;
        gap: 10px;
        margin-bottom: 4px;

        .btn {
            max-width: 60%;
            overflow: hidden;
            text-overflow: ellipsis;
        }
    }
}

.editor {
    padding: 12px;
    border-radius: 3px;
    background: var(--raised);
    .sequence {
        display: block;
        margin-bottom: 8px;
    }
    .sequence input {
        font-family: monospace;
    }
}

.hint {
    color: #b4babf;
}

.assign {
    margin-top: 12px;
}

.bars span {
    padding: 2px 2px 2px 8px;
    border-radius: 3px;
    background: var(--surface);
}

.problem {
    color: #ffc46b;
}
</style>
