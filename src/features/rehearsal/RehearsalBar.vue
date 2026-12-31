<script setup lang="ts">
import { clamp } from "@/shared/math.ts";
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import type { BarMap, LoopRange } from "../player/bar-map.ts";
import { FULL_VOLUME } from "../../audio/mixer.ts";
import { actionKeys, settingsKeys } from "../player/shortcuts.ts";
import { MAX_SPEED, MIN_SPEED } from "../player/speed.ts";
import ControlButton from "./ControlButton.vue";
import { type ButtonControl, type Command, type Control, MAX_TRANSPOSE, type Panel, panelNames, type ToolbarState } from "./controls.ts";
import { freeSpace } from "./free-space.ts";
import PositionStrip from "./PositionStrip.vue";
import ValueControl from "./ValueControl.vue";

const props = defineProps<{
    state: ToolbarState;
    panel: Panel | null;
    sections: { name: string; index: number }[];
    cursorBar: number;
    barCount: number;
    loop: LoopRange | null;
    getMap: () => BarMap;
    getTick: () => number;
}>();
const emit = defineEmits<{
    command: [command: Command, value?: number];
    section: [index: number];
    height: [pixels: number];
    "update:panel": [panel: Panel | null];
}>();

/** Their bars are chosen on the score, so they stay open until closed */
const STAYING: Panel[] = ["cues", "strum", "sync", "listen"];
const GAP = 10;

const bar = ref<HTMLElement>();
const popup = ref<HTMLElement>();
const tip = ref<HTMLElement>();
const row = ref<HTMLElement>();
/** The tools that do not fit in the line, which go to "All controls" from the last one */
const hidden = ref<string[]>([]);
const narrow = computed(() => hidden.value.length > 0);

/** The song from left to right, in written bars */
const parts = computed(() => {
    const starts = props.sections.filter(({ index }, i, all) => index < props.barCount && all.findIndex((other) => other.index === index) === i);
    const names = (index: number) => props.sections.filter((section) => section.index === index).map(({ name }) => name).join(" · ");
    const list = starts[0]?.index === 0 ? starts : [{ name: "", index: 0 }, ...starts];
    return list.map(({ index }, i) => ({ index, name: names(index), bars: (list[i + 1]?.index ?? props.barCount) - index }));
});
const current = computed(() => parts.value.findLast(({ index }) => index <= props.cursorBar)?.index);

/** Without room for the names, or without a pointer that shows them whole */
const small = window.matchMedia("(max-width: 780px), (hover: none)");
const listed = ref(small.matches);

function chooseSection(index: number) {
    closeWithFocus();
    emit("section", index);
}

const transport = computed<ButtonControl[]>(() => [
    { kind: "button", key: "track", label: "Tracks and mix", value: props.state.track, caption: props.state.instrument, panel: "track", icon: "sliders" },
    { kind: "button", key: "start", label: "Return to the start", caption: "Start", command: "start", icon: "backward-step", shortcut: actionKeys.start },
    {
        kind: "button",
        key: "play",
        label: props.state.counting ? "Cancel" : props.state.playing ? "Pause" : "Play",
        command: "play",
        icon: props.state.counting ? "xmark" : props.state.playing ? "pause" : "play",
        shortcut: actionKeys.play,
    },
]);

/** Always in sight */
const main = computed<Control[]>(() => {
    const s = props.state;
    return [
        {
            kind: "value",
            key: "speed",
            label: "Speed",
            panel: "speed",
            step: "stepBpm",
            less: "One BPM slower",
            more: "One BPM faster",
            shortcut: actionKeys.speed,
            settingsKey: settingsKeys.speed,
            fields: [
                { command: "bpm", label: "Tempo in BPM", value: s.bpm, unit: "BPM", min: s.minBpm, max: s.maxBpm },
                { command: "speed", label: "Speed in percent", value: s.speed, unit: "%", min: MIN_SPEED, max: MAX_SPEED },
            ],
        },
        {
            kind: "button",
            key: "loop",
            label: "Loop",
            icon: "repeat",
            command: "loop",
            pressed: s.loop,
            value: s.loopLabel,
            detail: "Drag on the score to choose the notes",
            shortcut: actionKeys.loop,
        },
        {
            kind: "button",
            key: "countIn",
            label: "Count in",
            icon: "stopwatch",
            command: "countIn",
            panel: "countIn",
            pressed: s.countIn,
            value: s.countIn ? String(s.countInBars) : "",
            detail: s.countInLaps,
            shortcut: actionKeys.countIn,
            settingsKey: settingsKeys.countIn,
        },
    ];
});

const tools = computed<Control[]>(() => {
    const s = props.state;
    return [
        {
            kind: "button",
            key: "metronome",
            label: "Metronome",
            icon: "drum",
            command: "metronome",
            panel: "metronome",
            pressed: s.metronome,
            value: s.metronomeLevel === FULL_VOLUME ? "" : s.metronomeLevel + "%",
            reason: s.metronomeReason,
            shortcut: actionKeys.metronome,
            settingsKey: settingsKeys.metronome,
        },
        { kind: "button", key: "solo", label: "Solo", icon: "user", command: "solo", pressed: s.solo, reason: s.mixReason },
        { kind: "button", key: "mute", label: "Mute", icon: "volume-xmark", command: "mute", pressed: s.mute, reason: s.mixReason },
        {
            kind: "value",
            key: "volume",
            label: "Volume",
            panel: "volume",
            step: "stepVolume",
            less: "Volume down",
            more: "Volume up",
            fields: [{ command: "volume", label: "Volume in percent", value: String(s.volume), unit: "%", min: 0, max: FULL_VOLUME }],
        },
        {
            kind: "value",
            key: "transpose",
            label: "Transpose",
            panel: "transpose",
            step: "stepTranspose",
            less: "One semitone down",
            more: "One semitone up",
            reason: s.mixReason,
            fields: [{ command: "transpose", label: "Semitones", value: (s.transpose > 0 ? "+" : "") + s.transpose, unit: "", min: -MAX_TRANSPOSE, max: MAX_TRANSPOSE }],
        },
        ...(s.hasCues
            ? [
                { kind: "button", key: "cues", label: "Cues", icon: "comment", command: "cues", panel: "cues", pressed: s.cues, value: s.cueCount ? String(s.cueCount) : "" },
                { kind: "button", key: "strum", label: "Strumming", icon: "guitar", command: "strumming", panel: "strum", pressed: s.strumming },
                {
                    kind: "button",
                    key: "listen",
                    label: "Listen",
                    icon: "microphone",
                    command: "listen",
                    panel: "listen",
                    pressed: s.listening,
                    value: s.listenResult,
                    detail: "Compares what you play with the score",
                },
                { kind: "button", key: "pitch", label: "Pitch", icon: "wave-square", command: "pitch", pressed: s.pitch, detail: "Bends, vibrato and tremolo as a line" },
            ] as ButtonControl[]
            : []),
        { kind: "button", key: "audio", label: "Audio", caption: s.source, panel: "audio", icon: "headphones" },
    ];
});

const overflow = computed(() => tools.value.filter(({ key }) => hidden.value.includes(key)));
/** With "All controls" open, the ones out of sight are only there, and not twice */
const inLine = computed(() => props.panel === "more" ? tools.value.filter(({ key }) => !hidden.value.includes(key)) : tools.value);

/** Until it is seen, about the width of "All controls" */
let moreWidth = 80;

/**
 * The tools come into sight one by one as the window grows, in their order, and what
 * does not fit goes to "All controls". Each one is measured at its own width, without
 * what it takes of the room left, and the room is the one the button would leave.
 */
function measure() {
    const line = row.value;
    const controls = line?.parentElement;
    // Open, they are only in it, and the line stays as it was measured
    if (props.panel === "more" || !line || !controls) return;
    const more = controls.querySelector<HTMLElement>(".more-button");
    if (more?.offsetWidth) moreWidth = more.offsetWidth;
    const transport = controls.querySelector<HTMLElement>(".transport")!;
    const main = controls.querySelector<HTMLElement>(".main")!;
    // Over the transport in a small window, and beside it in a large one
    const beside = main.offsetTop === transport.offsetTop ? main.getBoundingClientRect().width : 0;
    const room = controls.clientWidth - parseFloat(getComputedStyle(transport).minWidth) - beside;
    const items = [...line.children] as HTMLElement[];
    line.classList.add("measuring");
    const widths = items.map((item) => item.getBoundingClientRect().width);
    line.classList.remove("measuring");
    const total = widths.reduce((sum, width) => sum + width, 0);
    let used = 0;
    const out = total <= room + .5 ? [] : items.filter((_, i) => (used += widths[i]) > room - moreWidth + .5).map((item) => item.dataset.control!);
    if (out.join() !== hidden.value.join()) hidden.value = out;
}

function activate(control: ButtonControl) {
    if (control.command) {
        emit("command", control.command);
    } else if (control.panel) open(control.panel);
}

function open(panel: Panel) {
    emit("update:panel", props.panel === panel ? null : panel);
}

function anchor(panel: Panel) {
    const key = panel === "sync" ? "audio" : panel;
    const control = bar.value?.querySelector<HTMLElement>('[data-control="' + key + '"]');
    if (control?.offsetWidth && !control.closest(".in-more") && !hidden.value.includes(key)) return control;
    return bar.value?.querySelector<HTMLElement>('[data-control="more"]');
}

/** Over its button, inside the window and never over the video or the strumming guide. */
function place() {
    const box = popup.value;
    const button = props.panel && anchor(props.panel);
    if (!box || !button || !bar.value) return;
    const rect = button.getBoundingClientRect();
    const middle = rect.left + rect.width / 2;
    const { min, max, lift } = freeSpace(box.offsetWidth);
    const left = clamp(middle - box.offsetWidth / 2, min, max - box.offsetWidth);
    const base = bar.value.offsetHeight - (rect.top - bar.value.getBoundingClientRect().top);
    // Without a dock under it, it rests on its button, over the strip
    const bottom = lift ? bar.value.offsetHeight + lift : base + GAP;
    box.style.left = left + "px";
    box.style.bottom = bottom + "px";
    box.style.setProperty("--room", window.innerHeight - bottom - 8 + "px");
    const point = middle - left;
    tip.value!.hidden = !!lift || point < 14 || point > box.offsetWidth - 14;
    tip.value!.style.left = point + "px";
}

function resize() {
    listed.value = small.matches;
    if (!listed.value && props.panel === "sections") emit("update:panel", null);
    // What fits is measured again, or once "All controls" is closed
    measure();
    nextTick(place);
}

function closeOutside(event: PointerEvent) {
    const { target } = event;
    if (!props.panel || props.panel === "settings" || STAYING.includes(props.panel) || !(target instanceof Element)) return;
    if (popup.value?.contains(target) || bar.value?.contains(target) && target.closest(".control, .in-more, [data-control]")) return;
    emit("update:panel", null);
}

function closeWithFocus() {
    if (!props.panel) return;
    const control = anchor(props.panel);
    const trigger = control?.matches("button") ? control : control?.querySelector<HTMLElement>(".button, input");
    emit("update:panel", null);
    nextTick(() => trigger?.focus({ preventScroll: true }));
}

watch(() => props.panel, (panel, before) => {
    if (before === "more") nextTick(measure);
});
watch(() => props.panel, async (panel) => {
    if (!panel || panel === "settings") return;
    await nextTick();
    if (props.panel !== panel) return;
    place();
    if (panel === "more") bar.value?.querySelector<HTMLElement>(".in-more button")?.focus({ preventScroll: true });
    else popup.value?.focus({ preventScroll: true });
    if (panel === "sections") popup.value?.querySelector<HTMLElement>("[aria-current]")?.focus();
});
watch(() => props.state.hasCues, () => nextTick(resize));
watch([narrow, () => props.state.compact, () => props.state.video, () => props.state.strumming, () => props.state.pitch], () => {
    if (!narrow.value && props.panel === "more") emit("update:panel", null);
    nextTick(place);
});

const sizes = new ResizeObserver(() => {
    measure();
    if (bar.value) emit("height", bar.value.offsetHeight);
    place();
});
onMounted(() => {
    resize();
    sizes.observe(bar.value!);
    sizes.observe(row.value!);
    window.addEventListener("resize", resize);
    document.addEventListener("pointerdown", closeOutside, true);
});
onBeforeUnmount(() => {
    sizes.disconnect();
    window.removeEventListener("resize", resize);
    document.removeEventListener("pointerdown", closeOutside, true);
});
// Its content may change of size while it is open
watch(popup, (box, before) => {
    if (before) sizes.unobserve(before);
    if (box) sizes.observe(box);
});
defineExpose({ closeWithFocus, place });
</script>

<template>
    <div ref="bar" class="toolbar rehearsal-dark" :class="{ compact: state.compact, narrow }" aria-label="Rehearsal controls" role="group">
        <PositionStrip :parts="parts" :current="current" :listed="listed" :expanded="panel === 'sections'" :bar-count="barCount" :loop="loop" :compact="state.compact" :get-map="getMap"
            :get-tick="getTick"
            @section="emit('section', $event)" @list="open('sections')" @resize="emit('command', 'resize')" />
        <div class="controls">
            <div class="transport">
                <ControlButton
                    v-for="control in transport" :key="control.key"
                    :data-control="control.key"
                    :class="{ 'track-selector': control.key === 'track' }"
                    :control="control" :expanded="!!panel && panel === control.panel"
                    @activate="activate(control)" @configure="open(control.panel!)"
                />
            </div>
            <div class="tools main">
                <template v-for="control in main" :key="control.key">
                    <ControlButton v-if="control.kind === 'button'" :data-control="control.key" :control="control"
                        :expanded="!!panel && panel === control.panel" @activate="activate(control)" @configure="open(control.panel!)" />
                    <ValueControl v-else :data-control="control.key" :control="control" :expanded="!!panel && panel === control.panel" @command="(command, value) => emit('command', command, value)"
                        @configure="open(control.panel!)" />
                </template>
            </div>
            <div ref="row" class="tools line">
                <template v-for="control in inLine" :key="control.key">
                    <ControlButton v-if="control.kind === 'button'" :data-control="control.key" :class="{ 'audio-selector': control.key === 'audio', out: hidden.includes(control.key) }"
                        :control="control" :inert="hidden.includes(control.key) || undefined"
                        :expanded="!!panel && panel === control.panel" @activate="activate(control)" @configure="open(control.panel!)" />
                    <ValueControl v-else :data-control="control.key" :class="{ out: hidden.includes(control.key) }" :control="control" :inert="hidden.includes(control.key) || undefined"
                        :expanded="!!panel && panel === control.panel" @command="(command, value) => emit('command', command, value)" @configure="open(control.panel!)" />
                </template>
            </div>
            <ControlButton v-if="narrow" class="more-button" data-control="more"
                :control="{ kind: 'button', key: 'more', label: 'All controls', caption: panel === 'more' ? 'Fewer' : 'All controls', panel: 'more', icon: 'ellipsis' }"
                :expanded="panel === 'more'" @activate="open('more')" @configure="open('more')" />
        </div>

        <div v-if="narrow && panel === 'more'" class="in-more" role="dialog" aria-label="All controls">
            <template v-for="control in overflow" :key="control.key">
                <ControlButton v-if="control.kind === 'button'" :data-control="control.key" :class="{ 'audio-selector': control.key === 'audio' }" :control="control" :expanded="false"
                    @activate="activate(control)" @configure="open(control.panel!)" />
                <ValueControl v-else :data-control="control.key" :control="control" :expanded="false" @command="(command, value) => emit('command', command, value)"
                    @configure="open(control.panel!)" />
            </template>
        </div>

        <div v-if="panel && panel !== 'more' && panel !== 'settings'" ref="popup" class="popup" :class="panel" tabindex="-1" role="dialog" :aria-label="panelNames[panel]">
            <div class="popup-body">
                <div v-if="panel === 'sections'" class="section-list">
                    <template v-for="part in parts" :key="part.index">
                        <button v-if="part.name" type="button" :aria-current="part.index === current || undefined" @click="chooseSection(part.index)">
                            <span>{{ part.name }}</span> <small>Bar {{ part.index + 1 }}</small>
                        </button>
                    </template>
                </div>
                <slot v-else />
            </div>
            <i ref="tip" class="tip"></i>
        </div>
    </div>
</template>

<style scoped lang="scss">
.toolbar {
    --row-height: 86px;
    --tab-height: 32px;
    --strip-height: 34px;
    // Everything has to fit in 1280 px
    --button-width: 66px;
    --help-gap: calc(var(--strip-height) + 6px);
    position: fixed;
    bottom: 0;
    left: 0;
    width: 100%;
    background: var(--surface);
    color: var(--ink);
    border-top: 1px solid var(--line);
    z-index: 1003;

    // Only icons and values
    &.compact {
        --row-height: 58px;
        --tab-height: 26px;
        --strip-height: 26px;
        :deep(.control:not([data-control="track"]) .caption) {
            display: none;
        }
        // Without its name under it, the icon is in the middle of what the strip leaves
        :deep(.cap + .top) {
            margin-bottom: auto;
        }
        .more-button :deep(.caption) {
            display: none;
        }
    }
}

.controls,
.transport,
.tools {
    display: flex;
}

// The track, the start and the play first, and the rest for the tools
.transport {
    flex: 1 1 0;
    // The narrowest track, the start and the play
    min-width: 212px;
}

.tools {
    flex: none;
}

// As wide as the tools in sight, which share what is left. The others are only measured.
.line {
    flex: 1000 1 0;
    min-width: 0;
    max-width: max-content;

    // Never narrower than they are, so that they are measured whole
    > :deep(.control) {
        flex: 1 0 auto;
    }
    &.measuring > :deep(.control) {
        flex-grow: 0;
    }
    > .out {
        position: absolute;
        visibility: hidden;
    }
}

.track-selector {
    flex: 1;
    min-width: 88px;
    border-left: 0;
    :deep(.button) {
        align-items: flex-start;
        gap: 1px;
        min-width: 0;
        padding: 0 14px;
        text-align: left;
        overflow: hidden;
    }
    :deep(.icon) {
        display: none;
    }
    :deep(.top) {
        width: 100%;
    }
    :deep(.arrow) {
        flex: none;
    }
    :deep(.value) {
        display: -webkit-box;
        overflow: hidden;
        font-size: 1.07rem;
        line-height: 1.15;
        overflow-wrap: anywhere;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
        white-space: normal;

        .narrow & {
            font-size: .88rem;
        }
    }
    :deep(.caption) {
        color: var(--muted);
    }
}

[data-control="start"] :deep(.caption),
[data-control="play"] :deep(.caption) {
    display: none;
}

[data-control="start"] {
    --button-width: 50px;
}

[data-control="audio"] {
    :deep(.caption) {
        max-width: 90px;
    }
}

@media (min-width: 1310px) {
    .toolbar {
        --button-width: 72px;
    }
}

@media (min-width: 1440px) {
    .toolbar {
        --button-width: 82px;
    }
}

@media (min-width: 1680px) {
    .toolbar {
        --button-width: 100px;
    }
}

.popup {
    position: absolute;
    width: min(340px, calc(100vw - 16px));
    border: 1px solid var(--edge);
    background: var(--surface);
    border-radius: 3px;
    outline: none;
    z-index: 3;

    &.track {
        width: min(500px, calc(100vw - 16px));
    }
    &.strum {
        width: min(520px, calc(100vw - 16px));
    }
    &.sync,
    &.cues {
        width: min(480px, calc(100vw - 16px));
    }
}

.popup-body {
    max-height: calc(var(--room, 80vh) - 2px);
    overflow: auto;
    overscroll-behavior: contain;
}

.section-list button {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    width: 100%;
    min-height: 44px;
    padding: 8px 14px;
    border: 0;
    border-bottom: 1px solid var(--line);
    background: none;
    color: var(--ink);
    text-align: left;

    span {
        min-width: 0;
        overflow-wrap: anywhere;
    }
    small {
        flex: none;
        color: var(--muted);
    }
    &:hover {
        background: var(--raised);
    }
    &[aria-current] {
        box-shadow: inset 4px 0 var(--accent);
        font-weight: 700;
    }
    &:focus-visible {
        outline: 3px solid #8cc9ff;
        outline-offset: -3px;
    }
}

.tip {
    position: absolute;
    bottom: -7px;
    width: 12px;
    height: 12px;
    margin-left: -6px;
    transform: rotate(45deg);
    background: var(--surface);
    border: solid var(--edge);
    border-width: 0 1px 1px 0;
}

// A menu with names, of the same size with the bar small or large
.in-more {
    --row-height: 76px;
    --tab-height: 28px;
    position: absolute;
    bottom: 100%;
    left: 0;
    right: 0;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
    max-height: calc(100dvh - var(--bar-height, 136px));
    overflow-y: auto;
    background: var(--surface);
    border-top: 1px solid var(--edge);
    z-index: 3;

    :deep(.control) {
        border-bottom: 1px solid var(--line);
    }
    :deep(.caption) {
        display: block !important;
        max-width: 100%;
    }
    :deep(.help) {
        display: none !important;
    }
}

// Two rows, with the thumb on the transport
@media (max-width: 780px) {
    .toolbar {
        --button-width: 48px;
        --tab-height: 38px;
        --row-height: 92px;
    }
    .toolbar .transport :deep(.control) {
        height: 60px;
    }
    .toolbar .more-button {
        height: 60px;
    }
    .controls {
        flex-wrap: wrap;
    }
    // Next to the transport, with the icon and its strip
    .line {
        --tab-height: 22px;
        height: 60px;
        :deep(.control) {
            height: 60px;
        }
        :deep(.caption) {
            display: none;
        }
        :deep(.fields input) {
            width: 34px;
        }
    }
    :deep(.help) {
        display: none !important;
    }
    .main {
        flex: 1 0 100%;
        order: -1;
        border-bottom: 1px solid var(--line);
        :deep(.control) {
            flex: 1;
        }
        :deep(.value-control) {
            flex: 1.6;
        }
        :deep(.fields) {
            padding: 0 5px;
        }
        :deep(.fields input) {
            width: 34px;
        }
        :deep(#bpm) {
            width: 40px;
        }
    }
    .toolbar.compact .main {
        border-bottom: 0;
    }
    .toolbar.compact {
        .transport :deep(.control),
        .more-button,
        .line,
        .line :deep(.control) {
            height: 48px;
        }
        .more-button :deep(.caption) {
            display: none;
        }
    }
}

@media (max-width: 430px) {
    .in-more {
        grid-template-columns: repeat(3, 1fr);
    }
    .main :deep(.button) {
        min-width: 0;
        padding: 0 3px;
    }
    .main :deep(.value) {
        font-size: .75rem;
    }
}
</style>
