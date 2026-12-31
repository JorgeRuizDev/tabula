<script lang="ts">
import { clamp } from "@/shared/math.ts";
import { defineComponent, type PropType } from "vue";
import { notify } from "@kyvg/vue3-notification";
import type { BarMap } from "../../player/bar-map.ts";
import type { CueTiming } from "../cue-guide.ts";
import {
    type Cue,
    type CueCandidate,
    cueFromCandidate,
    cuePlacements,
    type LeadUnit,
    leadUnits,
    MAX_CUES,
    newCandidates,
    newCue,
    reduce,
    sortCues,
    usualClicks,
    withClicks,
    withCuePlacements,
} from "../cues.ts";
import { countOf } from "../../strum/strum.ts";
import { DEFAULT_VOICE, voices } from "../../voice/voice-list.ts";
import { installVoice, isInstalled } from "../../voice/voice.ts";
import NumberField from "../../../shared/components/NumberField.vue";
import TextField from "../../../shared/components/TextField.vue";

const REASONS: Record<string, string> = {
    "too long": "The voice does not fit before its place.",
    "no voice": "The voice is not ready.",
    "no clock": "This recording has no confirmed sync marks.",
};

/** Timeline and editor of the cues (F23). The page owns them: this one says how they should be. */
export default defineComponent({
    components: { NumberField, TextField },
    props: {
        cues: { type: Array as PropType<Cue[]>, required: true },
        tracks: { type: Array as PropType<{ id: number; name: string }[]>, required: true },
        map: { type: Object as PropType<BarMap>, required: true },
        /** Where a new cue goes */
        cursorBar: { type: Number, required: true },
        selectedBars: { type: Array as PropType<number[]>, required: true },
        timing: { type: Function as PropType<(cue: Cue) => CueTiming>, required: true },
        preview: { type: Function as PropType<(cue: Cue) => Promise<string>>, required: true },
        /** Keeps the recording of a cue. Answers with its key. */
        addClip: { type: Function as PropType<(file: File) => Promise<string>>, required: true },
        clipName: { type: Function as PropType<(key: string) => string>, required: true },
        /** Texts marked as cues in the open score, or in a file. `isLost` when their track is not here. */
        findCues: { type: Function as PropType<(file?: File) => Promise<(CueCandidate & { isLost: boolean })[]>>, required: true },
        /** Changes when the times do, to show them again */
        version: { type: String, required: true },
        /** A cue clicked on the score */
        focus: { type: Object as PropType<{ id: string; at: number } | null>, default: null },
    },
    emits: ["change", "installed", "close", "selected"],
    data() {
        return {
            leadUnits,
            voices,
            selected: this.focus?.id ?? "",
            newLabel: "",
            /** The name of the section, put in for the new cue: replaced while it is not edited */
            sectionLabel: "",
            installing: null as number | null,
            notice: "",
            dismissed: false,
            /** Texts found in a score, null when not importing */
            found: null as (CueCandidate & { isLost: boolean; isChosen: boolean })[] | null,
        };
    },
    watch: {
        focus(focus: { id: string } | null) {
            if (focus) this.selected = focus.id;
            this.dismissed = false;
        },
        selected: {
            immediate: true,
            handler(id: string) {
                this.$emit("selected", id);
            },
        },
        // Another bar on the score: a new cue there, unless the open one is in it
        selectedBars: {
            handler(bars: number[]) {
                this.dismissed = false;
                if (this.cue && !bars.some((bar) => this.assigned.some((place) => place.bar === bar))) this.selected = "";
                this.suggestLabel();
            },
            immediate: true,
        },
    },
    computed: {
        /** Cues that could also go in the selected bars */
        reusable(): Cue[] {
            return this.sorted.filter((cue) => cuePlacements(cue).some(({ bar }) => !this.selectedBars.includes(bar))).slice(0, 6);
        },
        isHere(): boolean {
            return !!this.cue && this.assigned.some((place) => place.bar === this.cursorBar);
        },
        sorted(): Cue[] {
            return sortCues(this.cues);
        },
        cue(): Cue | undefined {
            return this.cues.find(({ id }) => id === this.selected);
        },
        assigned() {
            return this.cue ? cuePlacements(this.cue) : [];
        },
        availableBars() {
            return this.selectedBars.filter((bar) => !this.assigned.some((place) => place.bar === bar && place.status === "ok"));
        },
        times(): Map<string, CueTiming> {
            void this.version;
            return new Map(this.cues.map((cue) => [cue.id, this.timing(cue)]));
        },
        clickChoices(): number[] {
            return [...new Set([0, 1, 2, 3, 4, 6, 8, this.cue!.clicks])].sort((a, b) => a - b);
        },
        /** Places inside the bar of the cue: sixteenths and triplets, and its own when it is another one */
        places(): { value: string; label: string }[] {
            const bar = this.cue && this.map.first(this.assigned.length ? this.cue.bar : this.cursorBar);
            if (!bar) {
                return [];
            }
            const places = new Map<string, { at: number; label: string }>();
            for (const division of [Math.max(16, bar.denominator), 12]) {
                if (division % bar.denominator || !Number.isInteger((bar.numerator * division) / bar.denominator)) {
                    continue;
                }
                for (let step = 0; step < (bar.numerator * division) / bar.denominator; step++) {
                    const { num, den } = reduce({ num: step, den: division });
                    const beat = Math.floor((step * bar.denominator) / division) + 1;
                    const count = countOf(step, division, bar);
                    const label = count === String(beat) ? `Beat ${beat}` : `Beat ${beat} ${count}${division === 12 ? " (triplet)" : ""}`;
                    if (!places.has(`${num}/${den}`)) {
                        places.set(`${num}/${den}`, { at: num / den, label });
                    }
                }
            }
            const own = this.cue!.position;
            if (!places.has(this.placeOf(this.cue!))) {
                places.set(this.placeOf(this.cue!), { at: own.num / own.den, label: `${own.num}/${own.den} of a whole note` });
            }
            return [...places].sort(([, a], [, b]) => a.at - b.at).map(([value, { label }]) => ({ value, label }));
        },
        voiceId(): string {
            return this.cue?.voiceId || DEFAULT_VOICE;
        },
        /** Voices that some cue needs and this browser does not have */
        needed(): { id: string; name: string; megabytes: number }[] {
            const used = new Set(this.cues.filter((cue) => cue.voice && !cue.clip && this.times.get(cue.id)?.status === "missing").map((cue) => cue.voiceId || DEFAULT_VOICE));
            return voices.filter(({ id }) => used.has(id));
        },
        summary(): string {
            const time = this.cue && this.times.get(this.cue.id);
            if (!this.cue || !time) {
                return "";
            }
            if (time.problem) {
                return time.problem;
            }
            const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
            const where = time.leadMs === 0
                ? "On its place"
                : time.startBar === null
                ? `${seconds(time.leadMs)} before, in the lead-in`
                : `From bar ${time.startBar}, beat ${Number(time.startBeat.toFixed(2))} · ${seconds(time.leadMs)} before`;
            const length = this.cue.voice && time.voiceMs !== null ? ` · voice of ${seconds(time.voiceMs)}` : "";
            const spare = time.choice.sound === "voice" ? ` · ${seconds(time.leadMs - time.voiceMs!)} free` : "";
            return where + length + spare;
        },
        problem(): string {
            const time = this.cue && this.times.get(this.cue.id);
            if (!this.cue || !time || time.problem || !this.cue.enabled || time.status === "preparing" || !time.choice.reason) {
                return "";
            }
            if (time.choice.reason === "no clock") {
                return `${REASONS["no clock"]} It will only be shown.`;
            }
            const instead = time.choice.sound === "tone" ? "The tone will sound instead." : this.cue.clicks ? "Only the clicks will sound." : "It will only be shown.";
            return `${time.status === "failed" ? time.error + "." : REASONS[time.choice.reason] ?? ""} ${instead}`;
        },
    },
    methods: {
        // The template uses it too
        clamp,
        placeOf({ position }: Cue): string {
            const { num, den } = reduce(position);
            return `${num}/${den}`;
        },
        where(cue: Cue): string {
            const places = cuePlacements(cue);
            return places.length ? places.map(({ bar }) => bar + 1).join(", ") : "Unassigned";
        },
        trackName(track: number | undefined): string {
            return track === undefined ? "Everyone" : this.tracks.find(({ id }) => id === track)?.name ?? `Track ${track + 1}`;
        },
        add() {
            if (this.cues.length >= MAX_CUES || this.selectedBars.length > MAX_CUES) {
                notify({ type: "error", text: `A song has room for ${MAX_CUES} cues.` });
                return;
            }
            const before = this.map.first(this.cursorBar - 1) ?? this.map.first(this.cursorBar);
            const initial = newCue(this.cursorBar, this.newLabel, withClicks(usualClicks(before)));
            const bars = [...this.selectedBars].sort((a, b) => a - b);
            const cue = withCuePlacements(initial, bars.map((bar) => ({ bar, status: "ok" })));
            this.newLabel = "";
            this.selected = cue.id;
            this.$emit("change", [...this.cues, cue]);
        },
        update(change: Partial<Cue>, id = this.selected) {
            this.$emit("change", this.cues.map((cue) => cue.id === id ? { ...cue, ...change } : cue));
        },
        assignBars() {
            const places = new Map(this.assigned.map((place) => [place.bar, place]));
            for (const bar of this.availableBars) places.set(bar, { bar, status: "ok" });
            if (places.size > MAX_CUES) {
                notify({ type: "error", text: `A cue can be assigned to at most ${MAX_CUES} bars.` });
                return;
            }
            this.update(withCuePlacements(this.cue!, [...places.values()].sort((a, b) => a.bar - b.bar)));
        },
        unassign(bar: number) {
            this.update(withCuePlacements(this.cue!, this.assigned.filter((place) => place.bar !== bar)));
        },
        openOptions() {
            (this.$refs.options as HTMLDialogElement[])[0].showModal();
        },
        closeOptions() {
            (this.$refs.options as HTMLDialogElement[])[0].close();
        },
        setPlace(value: string) {
            const [num, den] = value.split("/").map(Number);
            this.update({ position: { num, den } });
        },
        setLead(value: string, unit = this.cue!.lead.unit) {
            const number = Number(value);
            this.update({ lead: { value: Number.isFinite(number) ? clamp(number, 0, 64) : this.cue!.lead.value, unit } });
        },
        /** The voice keeps its room before the clicks, unless the musician chose another moment. */
        setClicks(clicks: number) {
            const { lead, clicks: old } = this.cue!;
            const isUsual = lead.unit === "beats" && lead.value === old + 2;
            this.update(isUsual ? withClicks(clicks) : { clicks });
        },
        setUnit(unit: string) {
            this.setLead(String(this.cue!.lead.value), unit as LeadUnit);
        },
        setTimes(key: "passes" | "laps", text: string) {
            const numbers = [...new Set(text.split(/[\s,;]+/).map(Number).filter((n) => Number.isInteger(n) && n > 0 && n <= 1000))].sort((a, b) => a - b).slice(0, 64);
            this.update({ [key]: numbers });
        },
        duplicate(cue: Cue) {
            this.closeOptions();
            const copy = { ...JSON.parse(JSON.stringify(cue)), id: crypto.randomUUID(), source: undefined };
            this.selected = copy.id;
            this.$emit("change", this.cues.toSpliced(this.cues.indexOf(cue) + 1, 0, copy));
        },
        /** An existing cue in the selected bars too */
        reuse(cue: Cue) {
            this.selected = cue.id;
            this.assignBars();
        },
        remove(cue: Cue) {
            this.$emit("change", this.cues.filter(({ id }) => id !== cue.id));
        },
        /** The first whole beat that leaves room for the voice. */
        startEarlier() {
            const cue = this.cue!;
            const needed = this.times.get(cue.id)!.voiceMs!;
            const fits = Array.from({ length: 64 }, (_, i) => ({ value: i + 1, unit: "beats" as const })).find((lead) => this.timing({ ...cue, lead }).leadMs >= needed);
            if (fits) {
                this.update({ lead: fits });
            }
        },
        async hear(cue: Cue) {
            this.notice = "";
            this.notice = await this.preview(cue);
        },
        async chooseClip(input: HTMLInputElement) {
            const file = input.files?.[0];
            const { id } = this.cue!;
            input.value = "";
            if (!file) {
                return;
            }
            try {
                this.update({ clip: await this.addClip(file), voice: true }, id);
            } catch (error) {
                notify({ type: "error", text: error instanceof Error ? error.message : String(error) });
            }
        },
        async find(file?: File) {
            this.notice = "";
            try {
                const all = await this.findCues(file);
                const fresh = new Set(newCandidates(all, this.cues, this.tracks.map(({ name }) => name)));
                this.found = all.filter((candidate) => fresh.has(candidate)).map((candidate) => ({ ...candidate, isChosen: true }));
                this.notice = this.found.length ? "" : all.length ? "The cues of this score are already here." : "This score has no texts that start with [cue].";
            } catch (error) {
                notify({ type: "error", text: error instanceof Error ? error.message : String(error) });
            }
        },
        async findIn(input: HTMLInputElement) {
            const file = input.files?.[0];
            input.value = "";
            if (file) {
                await this.find(file);
            }
        },
        takeFound() {
            const chosen = this.found!.filter(({ isChosen }) => isChosen).slice(0, MAX_CUES - this.cues.length);
            const cues = chosen.map((candidate) => {
                const cue = cueFromCandidate(candidate);
                // Without its bar or its track, somebody has to look at it
                return candidate.isLost || candidate.bar >= this.map.barCount ? { ...cue, status: "pending" as const } : cue;
            });
            this.found = null;
            if (cues.length) {
                this.$emit("change", [...this.cues, ...cues]);
            }
        },
        /** A bar where a section starts, as Pre-Chorus 1, gets that name */
        suggestLabel() {
            if (this.newLabel && this.newLabel !== this.sectionLabel) return;
            const name = this.selectedBars.length === 1 ? this.map.sections().find((section) => section.index === this.cursorBar)?.name ?? "" : "";
            this.newLabel = this.sectionLabel = name;
        },
        async install(id: string) {
            this.installing = 0;
            try {
                await installVoice(id, (part) => this.installing = part);
                if (await isInstalled(id)) {
                    this.$emit("installed");
                }
            } catch (error) {
                notify({ type: "error", text: `${error instanceof Error ? error.message : error}. Try again, or use your own recording.` });
            } finally {
                this.installing = null;
            }
        },
        valueOf(e: Event): string {
            return (e.target as HTMLInputElement).value;
        },
        isChecked(e: Event): boolean {
            return (e.target as HTMLInputElement).checked;
        },
    },
});
</script>

<template>
    <div class="cue-panel" @keydown.esc="$emit('close')">
        <div class="header">
            <strong>Cues</strong>
            <button type="button" class="btn-close ms-auto" aria-label="Close" @click='$emit("close")'></button>
        </div>

        <form class="found" v-if="found" aria-label="Cues found" @submit.prevent="takeFound()">
            <label class="choice" v-for="(item, i) in found" :key="i"><input type="checkbox" class="form-check-input" v-model="item.isChosen" /> {{ item.bar + 1 }} · {{ item.text }}</label>
            <div class="actions">
                <button class="btn btn-sm btn-primary" v-if="found.length" :disabled="!found.some(({ isChosen }) => isChosen)">Add chosen</button>
                <label
                    class="btn btn-sm btn-secondary">From another file…<input type="file" class="visually-hidden" aria-label="Score with cues" accept=".gp,.gpx,.gp3,.gp4,.gp5" @change="findIn($event.target as HTMLInputElement)" /></label>
                <button type="button" class="btn btn-sm btn-secondary" @click="found = null; notice = ''">Cancel</button>
            </div>
        </form>

        <form class="new-cue" @submit.prevent="add()">
            <input class="form-control" aria-label="New cue" placeholder="What comes, such as Chorus" maxlength="512" required v-model.trim="newLabel" />
            <button class="btn btn-primary"
                :disabled="!newLabel">{{ selectedBars.length === 1 ? `Add at bar ${cursorBar + 1}` : selectedBars.length ? `Add to ${selectedBars.length} bars` : "Create cue" }}</button>
        </form>

        <div class="voice-needed" v-for="voice in needed" :key="voice.id">
            <span>The voice “{{ voice.name }}” is not in this browser. It works without a connection once downloaded.</span>
            <progress v-if="installing !== null" :value="installing" max="1" aria-label="Download of the voice"></progress>
            <button v-else type="button" class="btn btn-sm btn-primary" @click="install(voice.id)">Download voice ({{ voice.megabytes }} MB)</button>
        </div>

        <p class="hint" v-if="!cues.length">Click the bar of the change in the score and write what you want to hear before it.</p>

        <ul>
            <li v-for="item in sorted" :key="item.id" :class="{ active: item.id === selected, off: !item.enabled }">
                <button type="button" class="name" :aria-expanded="item.id === selected" @click="selected = item.id === selected ? '' : item.id">
                    <span class="label">{{ item.label }}</span>
                    <small>{{ where(item) }} {{ item.track === undefined ? "" : " · " + trackName(item.track) }}{{ item.status === "pending" ? " · needs a new place" : "" }}{{ item.enabled ? "" : " · off" }}</small>
                </button>
                <button type="button" class="btn btn-sm btn-secondary" :aria-label="`Listen to ${item.label}`" @click="hear(item)">Listen</button>

                <div class="editor" v-if="item.id === selected && cue" role="group" :aria-label="`Edit ${cue.label}`">
                    <label class="wide">Text<TextField class="form-control" maxlength="512" :value="cue.label" @commit="$event && update({ label: $event })" /></label>
                    <div class="wide placements">
                        <button type="button" class="btn btn-sm btn-primary" :disabled="!availableBars.length" @click="assignBars()">
                            {{ selectedBars.length === 1 ? `Use at bar ${cursorBar + 1}` : "Use in selected bars" }}
                        </button>
                        <button type="button" class="btn btn-sm btn-secondary" v-for="place in assigned" :key="place.bar"
                            :aria-label="`Remove from bar ${place.bar + 1}`" @click="unassign(place.bar)">
                            {{ place.bar + 1 }}{{ place.status === "pending" ? " · pending" : "" }} ×
                        </button>
                    </div>
                    <label>Clicks before<select class="form-select" aria-label="Clicks before" :value="cue.clicks" @change="setClicks(Number(valueOf($event)))">
                        <option v-for="count in clickChoices" :key="count" :value="count">{{ count || "None" }}</option>
                    </select></label>
                    <label class="wide choice"><input type="checkbox" class="form-check-input" :checked="cue.voice" @change="update({ voice: isChecked($event) })" /> Say it aloud</label>

                    <button type="button" class="btn btn-secondary" @click="openOptions()">Advanced options</button>
                    <dialog ref="options" :aria-label="`Advanced options for ${cue.label}`" @keydown.stop>
                        <div class="header">
                            <strong>{{ cue.label }}</strong>
                            <button type="button" class="btn-close ms-auto" aria-label="Close advanced options" @click="closeOptions()"></button>
                        </div>
                        <div class="fields">
                            <label>Beat<select class="form-select" aria-label="Beat" :value="placeOf(cue)" @change="setPlace(valueOf($event))">
                                <option v-for="place in places" :key="place.value" :value="place.value">{{ place.label }}</option>
                            </select></label>
                            <label>For<select class="form-select" aria-label="For" :value="cue.track ?? ''" @change="update({ track: valueOf($event) === '' ? undefined : Number(valueOf($event)) })">
                                <option value="">Everyone</option>
                                <option v-for="track in tracks" :key="track.id" :value="track.id">{{ track.name }}</option>
                            </select></label>
                            <label>Starts before<NumberField class="form-control" aria-label="Before" min="0" max="64" step="any" :value="cue.lead.value" @commit="setLead($event)" /></label>
                            <label>Unit<select class="form-select" aria-label="Unit" :value="cue.lead.unit" @change="setUnit(valueOf($event))">
                                <option v-for="unit in leadUnits" :key="unit" :value="unit">{{ unit }}</option>
                            </select></label>

                            <template v-if="cue.voice">
                                <span class="wide" v-if="cue.clip">Your recording: {{ clipName(cue.clip) || "missing" }}
                                    <button type="button" class="btn btn-sm btn-secondary" @click="update({ clip: undefined })">Use a voice instead</button>
                                </span>
                                <template v-else>
                                    <label>Say something else<TextField class="form-control" maxlength="512" :placeholder="cue.label" :value="cue.speech" @commit="update({ speech: $event })" /></label>
                                    <label>Voice<select class="form-select" aria-label="Spoken by" :value="voiceId" @change="update({ voiceId: valueOf($event) })">
                                        <option v-if="!voices.some(({ id }) => id === voiceId)" :value="voiceId">{{ voiceId }} (not available here)</option>
                                        <option v-for="voice in voices" :key="voice.id" :value="voice.id">{{ voice.name }}</option>
                                    </select></label>
                                </template>
                                <label
                                    class="wide">Your own recording<input type="file" class="form-control" accept=".mp3,.ogg,.m4a,.flac,.wav" @change="chooseClip($event.target as HTMLInputElement)" /></label>
                            </template>

                            <label>Volume (%)<NumberField class="form-control" min="0" max="100" step="1" :value="cue.volume" @commit="update({ volume: clamp(Math.round(Number($event)), 0, 100) })" /></label>
                            <label>Repeats<TextField class="form-control" placeholder="All" :value="cue.passes.join(', ')" title="Which times the bar is played by the written repeats: 1, 3" @commit="setTimes('passes', $event)" /></label>
                            <label>Laps<TextField class="form-control" placeholder="All" :value="cue.laps.join(', ')" title="Which laps of the loop: 1, 3" @commit="setTimes('laps', $event)" /></label>
                            <div class="wide checks">
                                <label><input type="checkbox" class="form-check-input" :checked="cue.enabled" @change="update({ enabled: isChecked($event) })" /> On</label>
                                <label><input type="checkbox" class="form-check-input" :checked="cue.visual" @change="update({ visual: isChecked($event) })" /> Show the text</label>
                                <label><input type="checkbox" class="form-check-input" :checked="cue.tone" @change="update({ tone: isChecked($event) })" /> Tone if there is no voice</label>
                            </div>
                            <button type="button" class="btn btn-sm btn-secondary" @click="duplicate(cue)">Duplicate</button>
                        </div>
                        <button type="button" class="btn btn-primary mt-3" @click="closeOptions()">Done</button>
                    </dialog>

                    <p class="wide hint" role="status">{{ summary }}</p>
                    <p class="wide problem" v-if="problem">
                        {{ problem }}
                        <button type="button" class="btn btn-sm btn-secondary" v-if="times.get(cue.id)?.choice.reason === 'too long'" @click="startEarlier()">Start earlier</button>
                    </p>
                    <div class="wide actions">
                        <button type="button" class="btn btn-sm btn-danger" @click="remove(cue)">Delete</button>
                    </div>
                </div>
            </li>
        </ul>
        <p class="hint" role="status" v-if="notice">{{ notice }}</p>

        <!-- Under the selected bar on the score -->
        <Teleport v-if="selectedBars.length && !dismissed" defer to="#score-popover">
            <div class="score-popover rehearsal-dark" role="dialog" :aria-label="isHere ? `Cue ${cue!.label}` : 'New cue'" @keydown.esc="dismissed = true">
                <div class="pop-header">
                    <strong>{{ isHere ? `Cue · bar ${cursorBar + 1}` : selectedBars.length === 1 ? `Bar ${cursorBar + 1}` : `${selectedBars.length} bars` }}</strong>
                    <button type="button" class="btn-close btn-close-white" aria-label="Close" @click="dismissed = true"></button>
                </div>
                <template v-if="isHere && cue">
                    <label class="pop-field">Text<TextField class="form-control form-control-sm" maxlength="512" :value="cue.label" @commit="$event && update({ label: $event })" /></label>
                    <div class="pop-row">
                        <label class="pop-field">Clicks before<select class="form-select form-select-sm" :value="cue.clicks" @change="setClicks(Number(valueOf($event)))">
                            <option v-for="count in clickChoices" :key="count" :value="count">{{ count || "None" }}</option>
                        </select></label>
                        <label class="choice"><input type="checkbox" class="form-check-input" :checked="cue.voice" @change="update({ voice: isChecked($event) })" /> Say it aloud</label>
                    </div>
                    <p class="pop-hint" role="status" v-if="summary || problem">{{ problem || summary }}</p>
                    <div class="pop-actions">
                        <button type="button" class="btn btn-sm btn-primary" @click="hear(cue)">Listen</button>
                        <button type="button" class="btn btn-sm btn-secondary" v-if="availableBars.length"
                            @click="assignBars()">Use in {{ availableBars.length === 1 ? `bar ${availableBars[0] + 1}` : `${availableBars.length} bars` }}</button>
                        <button type="button" class="btn btn-sm btn-secondary danger"
                            @click="assigned.length > 1 ? unassign(cursorBar) : remove(cue)">{{ assigned.length > 1 ? `Remove from bar ${cursorBar + 1}` : "Delete" }}</button>
                    </div>
                    <p class="pop-hint">More options in the Cues panel.</p>
                </template>
                <template v-else>
                    <form class="pop-new" @submit.prevent="add()">
                        <input class="form-control form-control-sm" aria-label="What comes" placeholder="What comes, such as Chorus" maxlength="512" required v-model.trim="newLabel" />
                        <button class="btn btn-sm btn-primary" :disabled="!newLabel">Add</button>
                    </form>
                    <template v-if="reusable.length">
                        <p class="pop-hint">Or use one that is already here:</p>
                        <div class="pop-chips">
                            <button v-for="item in reusable" :key="item.id" type="button" class="chip" @click="reuse(item)">+ {{ item.label }}</button>
                        </div>
                    </template>
                </template>
            </div>
        </Teleport>
        <div class="footer">
            <button type="button" class="btn btn-sm btn-link" @click="find()">Import from score…</button>
        </div>
    </div>
</template>

<style scoped lang="scss">
@use "../../../shared/styles/popover.scss" as *;

.score-popover {
    display: flex;
    flex-direction: column;
    gap: 8px;
    @include score-popover(300px);
    .pop-field {
        display: flex;
        flex-direction: column;
        gap: 3px;
        flex: 1;
        font-size: .8rem;
        color: var(--muted);
    }
    .pop-row {
        display: flex;
        align-items: flex-end;
        gap: 10px;
        .choice {
            padding-bottom: 6px;
            white-space: nowrap;
        }
    }
    .pop-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        .btn {
            min-height: 34px;
        }
    }
    .pop-new {
        display: flex;
        gap: 6px;
        .form-control {
            flex: 1 1 auto;
            min-width: 0;
        }
        .btn {
            flex: none;
            min-height: 34px;
            white-space: nowrap;
        }
    }
    .pop-hint {
        margin: 0;
        font-size: .78rem;
        color: var(--muted);
    }
    .pop-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
    }
    .chip {
        min-height: 30px;
        padding: 0 10px;
        border: 1px solid #c2410c;
        border-radius: 15px;
        background: transparent;
        color: #f5b38a;
        font-size: .8rem;
    }
    .danger {
        color: #f0a08c;
    }
}

.cue-panel {
    padding: 0 16px 16px;
    color: var(--ink);
}

.header {
    position: sticky;
    top: 0;
    z-index: 1;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 0;
    background-color: var(--surface);
}

.found {
    margin-bottom: 10px;
    padding: 10px 12px;
    border-radius: 3px;
    background: var(--raised);

    .choice {
        display: block;
        margin-bottom: 6px;
    }
}

.new-cue,
.voice-needed {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 10px;

    .btn {
        white-space: nowrap;
    }
}

.voice-needed {
    padding: 8px 12px;
    border: 1px solid #d9a441;
    border-radius: 3px;
    font-size: 0.9rem;
}

ul {
    list-style: none;
    margin: 0;
    padding: 0;
}

li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    padding: 4px 0;
    border-top: 1px solid var(--raised);

    &.off .name {
        opacity: 0.55;
    }
}

.name {
    display: flex;
    flex: 1 1 260px;
    align-items: baseline;
    gap: 10px;
    padding: 8px 0;
    border: 0;
    background: none;
    color: inherit;
    text-align: left;

    .label {
        font-weight: bold;
        overflow-wrap: anywhere;
    }
}

.placements {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
}

small,
.hint {
    font-size: 0.85rem;
    color: #b4babf;
}

.editor {
    flex-basis: 100%;
    padding: 12px;
    border-radius: 3px;
    background: var(--raised);
}

dialog {
    width: 520px;
    max-width: calc(100vw - 24px);
    max-height: 90dvh;
    padding: 0 16px 16px;
    color: var(--ink);
    background: var(--surface);
    border: 1px solid var(--edge);
    border-radius: 8px;
    &::backdrop {
        background: rgb(0 0 0 / 65%);
    }
}

.editor,
.fields {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;

    .wide {
        grid-column: 1 / -1;
        margin-bottom: 0;
    }
}

.fields {
    padding-top: 6px;
}

.footer {
    display: flex;
    gap: 14px;
    margin-top: 6px;
    border-top: 1px solid var(--raised);
    padding-top: 6px;

    .btn {
        padding-left: 0;
        color: #9ecbff;
    }
}

.checks,
.actions {
    display: flex;
    flex-wrap: wrap;
    gap: 18px;
}

.actions {
    gap: 8px;
}

.problem {
    color: #f0c36d;
}

button:focus-visible,
input:focus-visible,
select:focus-visible {
    outline: 3px solid #7cb9ff;
    outline-offset: 1px;
}
</style>
