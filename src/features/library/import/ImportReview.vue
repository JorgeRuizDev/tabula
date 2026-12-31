<script setup lang="ts">
import { clamp } from "@/shared/math.ts";
import { MUSIC_FONT_SOURCES } from "../../../shared/music/font.ts";
import * as alphaTab from "@coderline/alphatab";
import { AlphaTabApi, type model } from "@coderline/alphatab";
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from "vue";
import { FontAwesomeIcon } from "../../../app/icon.ts";
import { tuningLabel } from "../catalog.ts";
import { canEditFret, ScoreDraft } from "./scoreDraft.ts";
import { raiseEffects, separateTexts } from "../../player/chord-marks.ts";
import type { ReviewedScore, ReviewRequest } from "./review.ts";

const props = defineProps<{ request: ReviewRequest }>();
const emit = defineEmits<{ finish: [result: ReviewedScore | null] }>();
const { inspection, file, replacing } = props.request;
const dialog = ref<HTMLDialogElement>();
const preview = ref<HTMLElement>();
const draft = shallowRef<ScoreDraft>();
const trackIndex = ref(0);
const bar = ref(1);
const title = ref(props.request.title);
const artist = ref(props.request.artist);
const trackName = ref("");
const tempo = ref(120);
const saving = ref(false);
const error = ref("");
const revision = ref(0);
const selectedNote = ref<number>();
const track = computed(() => draft.value?.score.tracks[trackIndex.value]);
const currentBar = computed(() => draft.value?.score.masterBars[bar.value - 1]);
const notes = computed(() => track.value?.staves.flatMap((staff) => staff.bars[bar.value - 1].voices.flatMap((voice) => voice.beats.flatMap((beat) => beat.notes))) ?? []);
const frettedNotes = computed(() => notes.value.filter((note) => note.isStringed));
const edited = computed(() => {
    return (revision.value > 0 && !!draft.value?.edited) || title.value !== props.request.title || artist.value !== props.request.artist;
});
const trackInfo = computed(() => inspection.tracks[trackIndex.value]);
const pageSize = ref(4);
const mobile = window.matchMedia("(max-width: 760px)");
const firstBar = computed(() => Math.floor((bar.value - 1) / pageSize.value) * pageSize.value + 1);
const lastBar = computed(() => Math.min(firstBar.value + pageSize.value - 1, inspection.bars));
let api: AlphaTabApi | undefined;
let bytes: Uint8Array;
let disposed = false;

function render() {
    if (!api || !draft.value) return;
    api.settings.display.startBar = firstBar.value;
    api.settings.display.barCount = pageSize.value;
    api.settings.display.barsPerRow = mobile.matches ? 1 : 2;
    api.settings.display.scale = mobile.matches ? 0.75 : 0.9;
    api.updateSettings();
    api.renderScore(draft.value.score, [trackIndex.value]);
}

function resizePreview() {
    pageSize.value = mobile.matches ? 2 : 4;
    render();
}

function selectTrack(index: number) {
    trackIndex.value = index;
    trackName.value = track.value?.name ?? "";
    selectedNote.value = undefined;
    render();
}

function selectBar(number: number, note?: number) {
    const start = firstBar.value;
    bar.value = clamp(Math.round(number), 1, inspection.bars);
    selectedNote.value = note;
    if (start !== firstBar.value) render();
}

function reset() {
    draft.value = new ScoreDraft(props.request, bytes);
    title.value = props.request.title;
    artist.value = props.request.artist;
    tempo.value = draft.value.score.tempo;
    revision.value = 0;
    error.value = "";
    selectTrack(trackIndex.value);
}

onMounted(async () => {
    dialog.value!.showModal();
    mobile.addEventListener("change", resizePreview);
    resizePreview();
    try {
        bytes = new Uint8Array(await file.arrayBuffer());
        if (disposed) return;
        separateTexts(alphaTab);
        raiseEffects(alphaTab);
        api = new AlphaTabApi(preview.value!, {
            core: { smuflFontSources: MUSIC_FONT_SOURCES, engine: "html5", enableLazyLoading: false },
            player: { enablePlayer: false, enableCursor: false, enableUserInteraction: true },
            notation: {
                elements: {
                    scoreTitle: false,
                    scoreArtist: false,
                    scoreAlbum: false,
                    scoreSubTitle: false,
                    scoreWords: false,
                    scoreMusic: false,
                    scoreWordsAndMusic: false,
                    scoreCopyright: false,
                },
            },
        });
        api.beatMouseDown.on((beat) => selectBar(beat.voice.bar.index + 1));
        api.noteMouseDown.on((note) => selectBar(note.beat.voice.bar.index + 1, note.id));
        reset();
    } catch (cause) {
        error.value = String(cause);
    }
});

onBeforeUnmount(() => {
    disposed = true;
    mobile.removeEventListener("change", resizePreview);
    dialog.value?.close();
    api?.destroy();
});

function commitName() {
    if (!track.value || !draft.value) return;
    trackName.value = trackName.value.trim();
    draft.value.rename(track.value, trackName.value);
    revision.value++;
    render();
}

function commitTempo(input: HTMLInputElement) {
    if (!draft.value) return;
    if (!input.validity.valid) {
        input.value = String(tempo.value);
        return;
    }
    tempo.value = input.valueAsNumber;
    draft.value.setTempo(tempo.value);
    revision.value++;
    render();
}

function commitFret(note: model.Note, input: HTMLInputElement) {
    if (!draft.value || !input.validity.valid) {
        input.value = String(note.fret);
        return;
    }
    draft.value.setFret(note, input.valueAsNumber);
    revision.value++;
    selectedNote.value = note.id;
    render();
}

function cancel() {
    if (!saving.value) emit("finish", null);
}

async function submit() {
    if (!draft.value || saving.value || !title.value.trim()) return;
    saving.value = true;
    error.value = "";
    try {
        const result = await draft.value.save(title.value.trim(), artist.value.trim());
        emit("finish", result);
    } catch (cause) {
        error.value = cause instanceof Error ? cause.message : String(cause);
    } finally {
        saving.value = false;
    }
}
</script>

<template>
    <dialog ref="dialog" aria-labelledby="review-title" @cancel.prevent="cancel" @keydown.stop>
        <form @submit.prevent="submit">
            <header>
                <div>
                    <h1 id="review-title">{{ replacing ? "Review replacement" : "Review import" }}</h1>
                    <div class="summary">
                        <span class="filename">{{ file.name }}</span>
                        <span>{{ inspection.bars }} bars · {{ inspection.played }} played · {{ inspection.tracks.length }} tracks</span>
                    </div>
                </div>
                <button type="button" class="btn-close" aria-label="Close" :disabled="saving" @click="cancel"></button>
            </header>
            <fieldset class="body" :disabled="saving">
                <section class="sheet" aria-label="Score preview">
                    <div class="navigation">
                        <label class="picker">Track
                            <select class="form-select" :value="trackIndex" @change="selectTrack(Number(($event.target as HTMLSelectElement).value))">
                                <option v-for="(item, i) in inspection.tracks" :key="i" :value="i">
                                    {{ i + 1 }} · {{ draft?.score.tracks[i].name || inspection.instruments[i] }}
                                </option>
                            </select>
                        </label>
                        <div class="steps">
                            <button type="button" class="btn btn-secondary" aria-label="Previous bar" :disabled="bar <= 1" @click="selectBar(bar - 1)">
                                <font-awesome-icon icon="chevron-left" />
                            </button>
                            <label>Bar
                                <input class="form-control" type="number" min="1" :max="inspection.bars" step="1" :value="bar"
                                    @change="selectBar(Number(($event.target as HTMLInputElement).value))" />
                            </label>
                            <button type="button" class="btn btn-secondary" aria-label="Next bar" :disabled="bar >= inspection.bars" @click="selectBar(bar + 1)">
                                <font-awesome-icon icon="chevron-right" />
                            </button>
                        </div>
                    </div>
                    <div class="paper">
                        <div class="page-info">
                            <span>Bars {{ firstBar }}–{{ lastBar }}</span>
                            <span>{{ inspection.instruments[trackIndex] }} · {{ inspection.counts[trackIndex] }} notes</span>
                        </div>
                        <div ref="preview" class="preview"></div>
                    </div>
                    <div class="bar-title">
                        <h2>Bar {{ bar }}</h2>
                        <span v-if="currentBar">{{ currentBar.timeSignatureNumerator }}/{{ currentBar.timeSignatureDenominator }} {{ currentBar.section?.text }}</span>
                    </div>
                    <div v-if="frettedNotes.length" class="notes">
                        <label v-for="note in frettedNotes" :key="note.id" :class="{ selected: selectedNote === note.id }">
                            <span>Beat {{ note.beat.index + 1 }} · String {{ note.beat.voice.bar.staff.tuning.length - note.string + 1 }}</span>
                            <input class="form-control" type="number" min="0" max="36" step="1" required
                                :aria-label="'Fret ' + (note.index + 1) + ', beat ' + (note.beat.index + 1)"
                                :value="note.fret" :disabled="!canEditFret(note)" @focus="selectedNote = note.id"
                                @change="commitFret(note, $event.target as HTMLInputElement)" />
                        </label>
                    </div>
                    <p v-else class="hint">{{ notes.length ? "This part has no fretted notes." : "No notes in this bar." }}</p>
                    <p v-if="frettedNotes.some(n => !canEditFret(n))" class="hint mt-2">Linked notes and special techniques are locked to preserve the passage.</p>
                </section>
                <aside>
                    <h2>Score details</h2>
                    <label>Title<input class="form-control" v-model="title" maxlength="512" required pattern=".*\S.*" /></label>
                    <label>Artist<input class="form-control" v-model="artist" maxlength="512" /></label>
                    <label>Initial tempo (BPM)
                        <input class="form-control" type="number" min="20" max="400" step="1" required :value="tempo" @change="commitTempo($event.target as HTMLInputElement)" />
                    </label>
                    <hr />
                    <h2>Selected track</h2>
                    <label>Track name
                        <input class="form-control" v-model="trackName" maxlength="512" @change="commitName" />
                    </label>
                    <div v-if="trackInfo.tuning.length" class="hint">{{ tuningLabel(trackInfo.tuning) }}</div>
                    <details>
                        <summary>Structure and tempo changes</summary>
                        <p v-for="change in inspection.changes" :key="change">{{ change }}</p>
                    </details>
                    <details :open="inspection.warnings.length > 0">
                        <summary>Playback and compatibility</summary>
                        <p v-for="warning in inspection.warnings" :key="warning">{{ warning }}</p>
                        <p>Playback uses Sonivox. Unsupported effects may be omitted.</p>
                    </details>
                </aside>
            </fieldset>
            <footer>
                <div class="notice" role="status">
                    <span v-if="error" class="text-danger">{{ error }}</span>
                    <span v-else-if="edited">Edits create a new .gp file. Unsupported effects or embedded audio may be lost.</span>
                    <span v-else-if="replacing">This replaces the current score and clears its loop.</span>
                    <span v-else>Original file · {{ (file.size / 1024).toFixed(1) }} KB</span>
                </div>
                <div class="actions">
                    <button v-if="edited" type="button" class="btn btn-outline-secondary" :disabled="saving" @click="reset">Reset edits</button>
                    <button type="button" class="btn btn-secondary" :disabled="saving" @click="cancel">Cancel</button>
                    <button type="submit" class="btn btn-primary" :disabled="!draft || saving || !title.trim()">
                        {{ saving ? "Checking…" : replacing ? "Replace score" : "Add to library" }}
                    </button>
                </div>
            </footer>
        </form>
    </dialog>
</template>

<style scoped lang="scss">
dialog {
    padding: 0;
    width: min(1120px, 96vw);
    max-width: none;
    max-height: 94dvh;
    border-radius: 6px;
    overflow: hidden;
}
form {
    display: flex;
    flex-direction: column;
    max-height: 94dvh;
}
header,
footer,
.navigation,
.summary,
.steps,
.actions,
.bar-title,
.page-info {
    display: flex;
    align-items: center;
    gap: 12px;
}
header,
footer {
    flex-shrink: 0;
    padding: 18px 24px;
    justify-content: space-between;
    background: var(--surface);
}
header {
    border-bottom: 1px solid var(--edge);
}
h1 {
    margin: 0 0 4px;
    font-size: 1.55rem;
}
h2 {
    font-size: 1.06rem;
    margin: 0;
}
.summary,
.hint,
.page-info,
.notice,
.bar-title span {
    font-size: .85rem;
    color: var(--muted);
}
.summary {
    flex-wrap: wrap;
}
.filename {
    font-weight: 600;
    color: var(--accent);
}
.body {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 300px;
    min-height: 0;
    min-width: 0;
    overflow: auto;
}
.sheet {
    min-width: 0;
    padding: 22px;
    background: var(--canvas);
}
.navigation {
    justify-content: space-between;
    flex-wrap: wrap;
    margin-bottom: 16px;
}
.navigation label {
    display: flex;
    align-items: center;
    gap: 8px;
    white-space: nowrap;
}
.picker {
    flex: 1;
    min-width: 200px;
}
.steps {
    gap: 6px;
}
.steps input {
    width: 75px;
}
.steps .btn {
    padding-inline: 12px;
}
.paper {
    background: #faf9f5;
    color: #242831;
    border-radius: 3px;
    overflow: auto;
    min-height: 190px;
}
.page-info {
    justify-content: space-between;
    padding: 14px 18px 0;
    color: #59606c;
}
.preview {
    width: 100%;
}
.bar-title {
    margin: 20px 0 12px;
}
.notes {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(125px, 1fr));
    gap: 8px;
}
.notes label {
    padding: 8px;
    background: var(--surface);
    border: 1px solid var(--edge);
    border-radius: 3px;
    font-size: .8rem;
    color: var(--muted);
    &.selected,
    &:focus-within {
        border-color: var(--accent);
    }
    input {
        margin-top: 5px;
        padding: 5px 8px;
        background: var(--canvas);
    }
}
aside {
    padding: 22px;
    border-left: 1px solid var(--edge);
    label {
        display: block;
        margin-top: 14px;
        color: var(--muted);
        font-size: .88rem;
    }
    input {
        margin-top: 6px;
        background: var(--canvas);
    }
    .hint {
        margin-top: 8px;
    }
    details {
        border-top: 1px solid var(--edge);
        padding-top: 14px;
        margin-top: 16px;
    }
    summary {
        font-size: .91rem;
        font-weight: 550;
    }
    p {
        margin: 8px 0 0;
        font-size: .84rem;
        color: var(--muted);
    }
}
footer {
    border-top: 1px solid var(--edge);
    flex-wrap: wrap;
}
.actions {
    margin-left: auto;
    gap: 8px;
    flex-wrap: wrap;
}
.notice {
    flex: 1 1 240px;
}
@media (max-width: 760px) {
    .body {
        grid-template-columns: minmax(0, 1fr);
    }
    .sheet,
    aside,
    header,
    footer {
        padding: 14px;
    }
    .summary,
    .page-info {
        gap: 4px;
    }
    .steps {
        width: 100%;
        justify-content: space-between;
    }
    .actions {
        justify-content: flex-end;
    }
    .actions .btn {
        padding-inline: 10px;
    }
    .notice {
        font-size: .78rem;
    }
}
</style>
