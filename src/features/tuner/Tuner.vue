<script setup lang="ts">
import { clamp } from "@/shared/math.ts";
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import { listInputs, Meter, missingSupport, Steady, TunerError } from "./meter.ts";
import { tuner } from "./state.ts";
import { chooseAudioInput, watchAudioInput } from "../../audio/audio-input.ts";
import { hzOf, midiOf, noteOf } from "@/shared/music/pitch.ts";
import { centsFrom, closestString, readTunerSettings, REFERENCES, saveTunerSettings, spell, targetHz, type TunedString, type Tuning, TUNINGS } from "./tunings.ts";

/**
 * A tuner for the whole instrument: the strings of a tuning in a row, the one that is played lit, and a meter that
 * says how far it is. The reference, the cents of each string and the custom tunings stay under Advanced.
 */
const CHROMATIC = "chromatic";
/** Silence before the note goes away */
const HOLD_MS = 1400;
/** In tune for this long, a string counts as tuned */
const TUNED_MS = 450;
const SCALE = 50;

const settings = reactive(readTunerSettings());
const meter = new Meter();
const steady = new Steady();

const panel = ref<HTMLElement | null>(null);
const error = ref("");
const starting = ref(false);
const listening = ref(false);
const showAdvanced = ref(false);
const inputs = ref<{ id: string; name: string }[]>([]);
const channels = ref(1);

/** Null: the string is found by its note */
const locked = ref<number | null>(null);
const autoString = ref<number | null>(null);
const hz = ref<number | null>(null);
const level = ref(0);
const isHeld = ref(false);
const tuned = ref<Set<number>>(new Set());
const strobe = reactive({ fine: 0, coarse: 0 });

/** The tuning as it is edited under Advanced, before it is saved */
const draft = ref<TunedString[] | null>(null);
const draftName = ref("");

const presets = computed(() => TUNINGS.filter((tuning) => !tuning.isAdvanced));
const advancedTunings = computed(() => [...TUNINGS.filter((tuning) => tuning.isAdvanced), ...settings.custom]);
const allTunings = computed(() => [...(tuner.song ? [tuner.song] : []), ...TUNINGS, ...settings.custom]);
const saved = computed<Tuning | null>(() => settings.tuningId === CHROMATIC ? null : allTunings.value.find(({ id }) => id === settings.tuningId) ?? TUNINGS[0]);
const tuning = computed<Tuning | null>(() => saved.value && draft.value ? { ...saved.value, strings: draft.value } : saved.value);
const strings = computed(() => tuning.value?.strings ?? []);
/** Advanced tunings are listed only when they are open, or chosen */
const listsAdvanced = computed(() => showAdvanced.value || !!saved.value?.isAdvanced);

const current = computed(() => locked.value ?? autoString.value);
const target = computed<{ hz: number; midi: number; cents: number } | null>(() => {
    if (hz.value === null) {
        if (locked.value !== null && strings.value[locked.value]) {
            const string = strings.value[locked.value];
            return { hz: targetHz(string, settings.reference), midi: string.midi, cents: string.cents ?? 0 };
        }
        return null;
    }
    if (!tuning.value) {
        const midi = Math.round(midiOf(hz.value, settings.reference));
        return { hz: hzOf(midi, settings.reference), midi, cents: 0 };
    }
    const string = strings.value[current.value ?? 0];
    return string ? { hz: targetHz(string, settings.reference), midi: string.midi, cents: string.cents ?? 0 } : null;
});
const cents = computed(() => hz.value !== null && target.value ? centsFrom(hz.value, target.value.hz) : null);
const isInTune = computed(() => cents.value !== null && Math.abs(cents.value) <= settings.tolerance);
/** Further than a quarter tone: another note is played */
const played = computed(() => hz.value !== null && cents.value !== null && Math.abs(cents.value) > 50 ? noteOf(midiOf(hz.value, settings.reference)) : null);
const note = computed(() => target.value ? noteOf(target.value.midi) : null);
const needle = computed(() => cents.value === null ? 0 : clamp(cents.value, -SCALE, SCALE) / SCALE);
const segments = computed(() => {
    const count = 41;
    const at = cents.value === null ? null : Math.round(needle.value * (count >> 1));
    return Array.from({ length: count }, (_, i) => {
        const step = i - (count >> 1);
        return { step, isOn: at !== null && (step === at || (Math.sign(step) === Math.sign(at) && Math.abs(step) <= Math.abs(at) && Math.abs(step) >= Math.abs(at) - 1)), isCenter: step === 0 };
    });
});
const advice = computed(() => {
    if (cents.value === null) {
        return listening.value ? (locked.value === null ? "Play a string" : "Play the string") : "";
    }
    if (isInTune.value) {
        return "In tune";
    }
    const semitones = Math.round(cents.value / 100);
    if (Math.abs(semitones) >= 1) {
        return `${Math.abs(semitones)} semitone${Math.abs(semitones) > 1 ? "s" : ""} ${semitones > 0 ? "high: tune down" : "low: tune up"}`;
    }
    return cents.value > 0 ? "Sharp: tune down" : "Flat: tune up";
});
const state = computed(() => `is-${cents.value === null ? "idle" : isInTune.value ? "in-tune" : Math.abs(cents.value) <= 15 ? "close" : "far"}`);

function signed(value: number, digits = 1): string {
    const text = Math.abs(value).toFixed(digits);
    return value > 0.05 ? `+${text}` : value < -0.05 ? `−${text}` : text;
}

function chooseTuning(id: string): void {
    settings.tuningId = id;
    draft.value = null;
    locked.value = null;
    autoString.value = null;
    tuned.value = new Set();
    steady.clear();
}

function lock(index: number | null): void {
    locked.value = locked.value === index ? null : index;
}

function moveString(step: number): void {
    const count = strings.value.length;
    if (!count) {
        return;
    }
    const from = locked.value ?? (step > 0 ? -1 : count);
    const next = from + step;
    locked.value = next < 0 || next >= count ? null : next;
}

// --- Listening ---

let frame = 0;
let lastAt = 0;
let heardAt = 0;
let inTuneSince = 0;

function tick(now: number): void {
    frame = requestAnimationFrame(tick);
    const dt = Math.min(0.1, (now - (lastAt || now)) / 1000);
    lastAt = now;
    const reading = meter.read();
    if (reading) {
        heardAt = now;
        level.value = reading.level;
    } else {
        level.value *= 0.9;
    }
    const shown = steady.push(reading?.hz ?? null);
    if (shown !== null && now - heardAt < HOLD_MS) {
        hz.value = shown;
        isHeld.value = !reading;
        if (reading && tuning.value && locked.value === null) {
            autoString.value = closestString(shown, tuning.value, settings.reference, autoString.value);
        }
    } else if (hz.value !== null) {
        hz.value = null;
        isHeld.value = false;
        steady.clear();
    }
    // A strobe turns as fast as the note is away, and stands still in tune
    if (cents.value !== null && !isHeld.value) {
        const speed = Math.abs(cents.value) <= settings.tolerance / 4 ? 0 : cents.value;
        strobe.fine = (strobe.fine + speed * dt * 6) % 48;
        strobe.coarse = (strobe.coarse + speed * dt * 1.5) % 96;
    }
    if (isInTune.value && !isHeld.value && current.value !== null) {
        inTuneSince ||= now;
        if (now - inTuneSince > TUNED_MS && !tuned.value.has(current.value)) {
            tuned.value = new Set([...tuned.value, current.value]);
        }
    } else {
        inTuneSince = 0;
    }
}

async function start(): Promise<void> {
    error.value = missingSupport();
    if (error.value) {
        return;
    }
    starting.value = true;
    try {
        if (!await meter.start(settings.inputId, settings.channel, onLost)) {
            return;
        }
        listening.value = true;
        channels.value = meter.channels;
        inputs.value = await listInputs();
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(tick);
    } catch (e) {
        error.value = e instanceof TunerError ? e.message : String(e);
        // The input that was saved is gone: the next try takes the default one
        if (settings.inputId && e instanceof TunerError && /not connected/.test(e.message)) {
            settings.inputId = "";
            chooseAudioInput({ inputId: "" });
        }
    } finally {
        starting.value = false;
    }
}

function stop(): void {
    cancelAnimationFrame(frame);
    meter.stop();
    listening.value = false;
    hz.value = null;
    steady.clear();
}

function onLost(): void {
    stop();
    error.value = "The input stopped. Connect it again and press Listen.";
}

function chooseInput(id: string): void {
    settings.inputId = id;
    chooseAudioInput({ inputId: id });
    start();
}

function chooseChannel(channel: number): void {
    settings.channel = channel;
    meter.setChannel(channel);
    steady.clear();
    chooseAudioInput({ channel });
}

// Listen chose another one: the same here, so what is tuned is what it judges
const unwatchInput = watchAudioInput((input) => {
    if (input.inputId !== settings.inputId) {
        settings.inputId = input.inputId;
        if (listening.value) {
            start();
        }
    }
    if (input.channel !== settings.channel) {
        chooseChannel(input.channel);
    }
});
onBeforeUnmount(unwatchInput);

function close(): void {
    tuner.isOpen = false;
}

// --- Advanced ---

function editStrings(): void {
    draft.value = strings.value.map(({ midi, cents }) => ({ midi, cents: cents ?? 0 }));
    draftName.value = saved.value?.isCustom ? saved.value.name : `${saved.value?.name ?? "My tuning"} · mine`;
}

function nudgeNote(index: number, step: number): void {
    if (draft.value) {
        draft.value[index].midi = clamp(draft.value[index].midi + step, 18, 84);
    }
}

function setCents(index: number, value: number): void {
    if (draft.value && Number.isFinite(value)) {
        draft.value[index].cents = clamp(Math.round(value * 10) / 10, -50, 50);
    }
}

function saveDraft(): void {
    if (!draft.value || !saved.value) {
        return;
    }
    const name = draftName.value.trim() || "My tuning";
    const existing = saved.value.isCustom ? settings.custom.find(({ id }) => id === saved.value!.id) : null;
    const strings = draft.value.map(({ midi, cents }) => cents ? { midi, cents } : { midi });
    if (existing) {
        Object.assign(existing, { name, strings });
    } else {
        const id = `custom-${Date.now().toString(36)}`;
        settings.custom.push({ id, name, instrument: saved.value.instrument, strings, isCustom: true, isAdvanced: true });
        settings.tuningId = id;
    }
    draft.value = null;
}

function removeCustom(): void {
    if (!saved.value?.isCustom) {
        return;
    }
    settings.custom = settings.custom.filter(({ id }) => id !== saved.value!.id);
    chooseTuning("standard");
}

function setReference(value: number): void {
    if (Number.isFinite(value)) {
        settings.reference = clamp(Math.round(value * 10) / 10, REFERENCES.min, REFERENCES.max);
    }
}

watch(settings, () => saveTunerSettings(settings), { deep: true });

/** Over a song the tuner starts on its tuning */
function startOnSong(): void {
    const song = tuner.song;
    if (!song) {
        return;
    }
    const same = TUNINGS.find((tuning) => !tuning.isAdvanced && tuning.strings.map(({ midi }) => midi).join() === song.strings.map(({ midi }) => midi).join());
    const chosen = allTunings.value.find(({ id }) => id === settings.tuningId);
    if (chosen?.strings.map(({ midi }) => midi).join() !== song.strings.map(({ midi }) => midi).join()) {
        chooseTuning(same?.id ?? song.id);
    }
}

// The keys of the score do not work while the tuner is open
function onKey(e: KeyboardEvent): void {
    const target = e.target as HTMLElement | null;
    e.stopImmediatePropagation();
    if (e.key === "Escape") {
        e.preventDefault();
        close();
        return;
    }
    if (target?.closest("input, select, textarea") || e.ctrlKey || e.metaKey || e.altKey) {
        return;
    }
    let isOurs = true;
    if (e.key === "ArrowLeft") {
        moveString(-1);
    } else if (e.key === "ArrowRight") {
        moveString(1);
    } else if (e.key === "a" || e.key === "A") {
        locked.value = null;
    } else if (/^[1-9]$/.test(e.key) && Number(e.key) <= strings.value.length) {
        locked.value = Number(e.key) - 1;
    } else {
        isOurs = false;
    }
    if (isOurs) {
        e.preventDefault();
    }
}

let returnTo: HTMLElement | null = null;

onMounted(async () => {
    returnTo = document.activeElement as HTMLElement | null;
    window.addEventListener("keydown", onKey, { capture: true });
    startOnSong();
    await nextTick();
    panel.value?.focus();
    start();
});

onBeforeUnmount(() => {
    window.removeEventListener("keydown", onKey, { capture: true });
    stop();
    returnTo?.focus?.();
});
</script>

<template>
    <div class="tuner-backdrop" @pointerdown.self="close">
        <section ref="panel" class="tuner" :class="state" role="dialog" aria-modal="true" aria-labelledby="tuner-title" tabindex="-1">
            <header>
                <h2 id="tuner-title">Tuner</h2>
                <label class="tuning-choice">
                    <span class="visually-hidden">Tuning</span>
                    <select class="form-select" :value="settings.tuningId" @change="chooseTuning(($event.target as HTMLSelectElement).value)">
                        <option v-if="tuner.song" :value="tuner.song.id">{{ tuner.song.name }} · {{ spell(tuner.song) }}</option>
                        <optgroup label="Guitar">
                            <option v-for="item in presets.filter((p) => p.instrument === 'guitar')" :key="item.id" :value="item.id">{{ item.name }} · {{ spell(item) }}</option>
                        </optgroup>
                        <optgroup label="Bass">
                            <option v-for="item in presets.filter((p) => p.instrument === 'bass')" :key="item.id" :value="item.id">{{ item.name }} · {{ spell(item) }}</option>
                        </optgroup>
                        <optgroup v-if="listsAdvanced" label="Advanced · not on the frets' notes">
                            <option v-for="item in advancedTunings" :key="item.id" :value="item.id">{{ item.name }}</option>
                        </optgroup>
                        <option :value="CHROMATIC">Chromatic · any note</option>
                    </select>
                </label>
                <span class="reference" :title="'Pitch of A4. Change it under Advanced.'">A {{ settings.reference }} Hz</span>
                <button type="button" class="close" aria-label="Close the tuner" @click="close"><font-awesome-icon icon="xmark" /></button>
            </header>

            <!-- The strings, from the lowest -->
            <div v-if="strings.length" class="strings" role="group" aria-label="String to tune">
                <button type="button" class="string auto" :class="{ active: locked === null }" :aria-pressed="locked === null" title="Finds the string by its note (A)" @click="lock(null)">
                    <span class="name">Auto</span>
                    <span class="octave">&nbsp;</span>
                </button>
                <button
                    v-for="(string, i) in strings"
                    :key="i"
                    type="button"
                    class="string"
                    :class="{ active: locked === i, heard: locked === null && autoString === i && hz !== null, tuned: tuned.has(i) }"
                    :aria-pressed="locked === i"
                    :aria-label="`String ${strings.length - i}: ${noteOf(string.midi).name}${noteOf(string.midi).octave}${string.cents ? `, ${signed(string.cents)} cents` : ''}${tuned.has(i) ? ', tuned' : ''}`"
                    :title="`${targetHz(string, settings.reference).toFixed(2)} Hz · key ${i + 1}`"
                    @click="lock(i)"
                >
                    <span class="gauge" :style="{ height: `${1 + (strings.length - i) * 0.6}px` }"></span>
                    <span class="name">{{ noteOf(string.midi).name }}</span>
                    <span class="octave">{{ noteOf(string.midi).octave }}</span>
                    <span v-if="string.cents" class="offset">{{ signed(string.cents, 0) }}¢</span>
                    <span class="check" aria-hidden="true"><font-awesome-icon v-if="tuned.has(i)" icon="check" /></span>
                </button>
            </div>

            <!-- The display -->
            <div class="display" :class="{ held: isHeld }" aria-live="polite">
                <div class="readout">
                    <span class="arrow up" :class="{ lit: cents !== null && !isInTune && cents < 0 }" aria-hidden="true">
                        <svg viewBox="0 0 24 40">
                            <path d="M2 2 L22 20 L2 38 Z" />
                        </svg>
                    </span>
                    <div class="note">
                        <template v-if="note">
                            <span class="letter">{{ note.name[0] }}</span><span class="accidental">{{ note.name[1] === "#" ? "♯" : "" }}</span><span class="octave">{{ note.octave }}</span>
                        </template>
                        <span v-else class="letter dim">–</span>
                    </div>
                    <span class="arrow down" :class="{ lit: cents !== null && !isInTune && cents > 0 }" aria-hidden="true">
                        <svg viewBox="0 0 24 40">
                            <path d="M22 2 L2 20 L22 38 Z" />
                        </svg>
                    </span>
                </div>

                <div v-if="settings.display === 'needle'" class="ladder" aria-hidden="true">
                    <span v-for="segment in segments" :key="segment.step" class="segment" :class="{ on: segment.isOn, center: segment.isCenter }"
                        :style="{ '--h': `${100 - Math.abs(segment.step) * 2.4}%` }"></span>
                </div>
                <div v-else class="strobe" aria-hidden="true">
                    <div class="band fine" :style="{ backgroundPositionX: `${strobe.fine}px` }"></div>
                    <div class="band coarse" :style="{ backgroundPositionX: `${strobe.coarse}px` }"></div>
                    <span class="center-line"></span>
                </div>
                <div class="scale" aria-hidden="true"><span>−50</span><span>−25</span><span>0</span><span>+25</span><span>+50</span></div>

                <div class="facts">
                    <span class="cents">{{ cents === null ? "– –" : signed(cents) }} <small>cents</small></span>
                    <span class="advice">{{ advice }}<template v-if="played"> · you play {{ played.name }}{{ played.octave }}</template></span>
                    <span class="hz">{{ hz === null ? (target ? `${target.hz.toFixed(2)} Hz` : "– Hz") : `${hz.toFixed(2)} Hz` }}</span>
                </div>
                <div class="level" aria-hidden="true"><span :style="{ width: `${level * 100}%` }"></span></div>
            </div>

            <p v-if="error" class="problem" role="alert">{{ error }}</p>
            <div v-if="!listening" class="listen">
                <button type="button" class="btn btn-primary" :disabled="starting" @click="start"><font-awesome-icon icon="microphone" /> {{ starting ? "Opening the input…" : "Listen" }}</button>
                <span class="muted">The sound stays in this browser.</span>
            </div>

            <!-- Advanced -->
            <details class="advanced" :open="showAdvanced" @toggle="showAdvanced = ($event.target as HTMLDetailsElement).open">
                <summary>Advanced</summary>
                <div class="advanced-body">
                    <div class="field">
                        <label for="tuner-reference">Reference A4</label>
                        <div class="stepper">
                            <button type="button" class="btn btn-sm" aria-label="Lower the reference" @click="setReference(settings.reference - 1)">−</button>
                            <input id="tuner-reference" type="number" class="form-control form-control-sm" step="0.1" :min="REFERENCES.min" :max="REFERENCES.max" :value="settings.reference"
                                @change="setReference(Number(($event.target as HTMLInputElement).value))" />
                            <button type="button" class="btn btn-sm" aria-label="Raise the reference" @click="setReference(settings.reference + 1)">+</button>
                            <span class="muted">Hz</span>
                            <button v-if="settings.reference !== 440" type="button" class="link" @click="setReference(440)">440</button>
                        </div>
                    </div>
                    <div class="field">
                        <span class="label">Display</span>
                        <div class="btn-group btn-group-sm" role="group" aria-label="Display">
                            <button type="button" class="btn" :class="settings.display === 'needle' ? 'btn-light' : 'btn-outline-light'" :aria-pressed="settings.display === 'needle'"
                                @click="settings.display = 'needle'">Needle</button>
                            <button type="button" class="btn" :class="settings.display === 'strobe' ? 'btn-light' : 'btn-outline-light'" :aria-pressed="settings.display === 'strobe'"
                                @click="settings.display = 'strobe'">Strobe</button>
                        </div>
                    </div>
                    <div class="field">
                        <label for="tuner-tolerance">In tune within</label>
                        <div class="stepper">
                            <input id="tuner-tolerance" type="range" min="0.5" max="5" step="0.5" v-model.number="settings.tolerance" />
                            <span>± {{ settings.tolerance }} cents</span>
                        </div>
                    </div>
                    <div class="field">
                        <label for="tuner-input">Input</label>
                        <div class="stepper">
                            <select id="tuner-input" class="form-select form-select-sm" :value="settings.inputId" @change="chooseInput(($event.target as HTMLSelectElement).value)">
                                <option value="">Default</option>
                                <option v-for="input in inputs" :key="input.id" :value="input.id">{{ input.name }}</option>
                            </select>
                            <select v-if="channels > 1" class="form-select form-select-sm channel" aria-label="Channel" :value="settings.channel"
                                @change="chooseChannel(Number(($event.target as HTMLSelectElement).value))">
                                <option :value="0">Channel 1</option>
                                <option :value="1">Channel 2</option>
                            </select>
                        </div>
                    </div>

                    <div v-if="tuning" class="field strings-edit">
                        <span class="label">Strings</span>
                        <div>
                            <p v-if="saved?.about" class="muted about">{{ saved.about }}</p>
                            <template v-if="draft">
                                <div class="draft">
                                    <div v-for="(string, i) in draft" :key="i" class="draft-string">
                                        <button type="button" class="btn btn-sm" :aria-label="`String ${draft.length - i} a semitone lower`" @click="nudgeNote(i, -1)">−</button>
                                        <span class="draft-note">{{ noteOf(string.midi).name }}{{ noteOf(string.midi).octave }}</span>
                                        <button type="button" class="btn btn-sm" :aria-label="`String ${draft.length - i} a semitone higher`" @click="nudgeNote(i, 1)">+</button>
                                        <input type="number" class="form-control form-control-sm" step="1" min="-50" max="50" :aria-label="`Cents of string ${draft.length - i}`" :value="string.cents"
                                            @change="setCents(i, Number(($event.target as HTMLInputElement).value))" />
                                        <span class="muted">¢</span>
                                    </div>
                                </div>
                                <div class="stepper">
                                    <input v-model="draftName" type="text" class="form-control form-control-sm" aria-label="Name of the tuning" />
                                    <button type="button" class="btn btn-sm btn-light" @click="saveDraft">Save</button>
                                    <button type="button" class="btn btn-sm btn-outline-light" @click="draft = null">Cancel</button>
                                </div>
                            </template>
                            <div v-else class="stepper">
                                <button type="button" class="btn btn-sm btn-outline-light" @click="editStrings">{{ saved?.isCustom ? "Edit" : "Make my own from this one" }}</button>
                                <button v-if="saved?.isCustom" type="button" class="btn btn-sm btn-outline-light" @click="removeCustom">Delete</button>
                                <span class="muted">Notes and cents for each string, as for a sweetened tuning.</span>
                            </div>
                        </div>
                    </div>
                </div>
            </details>
        </section>
    </div>
</template>

<style scoped lang="scss" src="./tuner.scss"></style>
