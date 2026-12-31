/// <reference lib="webworker" />
/**
 * alphaTab's worker with our track mix. Importing alphaTab in a worker starts
 * both its synthesizer and its renderer.
 */
import * as alphaTab from "@coderline/alphatab";
import type { ArticulationsMessage } from "./articulations.ts";
import type { EngineMessage, StrokesMessage, ToneMessage } from "./hybrid.ts";
import type { MetronomeClick } from "./metronome.ts";
import { ACCENT_SEMITONES, type ClicksMessage, METRONOME_KEY, replaceClicks, type SequenceEvent, type SequenceState, velocityOf } from "./synth-metronome.ts";
import type { RecordingMessage } from "./recordings.ts";
import { type MixMessage, type Synthesizer, TrackBuses } from "./track-bus.ts";

const buses = new TrackBuses({ route: (status) => self.postMessage(status) });
let pendingEngine: EngineMessage | null = null;
/** Null until the page tells them: alphaTab's own clicks */
let clicks: MetronomeClick[] | null = null;
let player: alphaTab.synth.AlphaSynthBase | null = null;
/** Makes events like alphaTab's metronome events, taken from one of them */
let makeEvent: ((index: number, click: MetronomeClick) => SequenceEvent) | null = null;

// The worker keeps its player to itself. A score is always loaded before playing.
const prototype = alphaTab.synth.AlphaSynthBase.prototype;
const loadSoundFont = prototype.loadSoundFont;
prototype.loadSoundFont = function (data, append) {
    loadSoundFont.call(this, data, append);
    // alphaTab filters the synthesizer's presets to the current MIDI file.
    // Read the full bank from the loaded SF2 headers instead.
    type Header = { bank: number; preset: number; presetName: string };
    const fonts = (this as unknown as { _loadedSoundFonts: { phdrs: Header[] }[] })._loadedSoundFonts;
    self.postMessage({
        cmd: "tabula.presets",
        presets: fonts?.flatMap((font) =>
            font.phdrs.slice(0, -1).map(({ bank, preset, presetName }) => ({
                bank,
                presetNumber: preset,
                name: presetName,
            }))
        ) ?? [],
    });
};
// deno-lint-ignore no-explicit-any
type Internals = { synthesizer: Synthesizer & Record<string, any>; sequencer: { _mainState: SequenceState } };

const loadMidiFile = prototype.loadMidiFile;
prototype.loadMidiFile = function (midi) {
    const { synthesizer } = this as unknown as Internals;
    buses.attach(synthesizer);
    if (pendingEngine) {
        buses.setEngine(pendingEngine);
        pendingEngine = null;
    }
    weighClicks(synthesizer);
    loadMidiFile.call(this, midi);
    player = this;
    applyClicks();
};

// The room and the bodies of the instruments do not ring on into the next start
for (const name of ["pause", "stop"] as const) {
    const original = prototype[name];
    prototype[name] = function (this: alphaTab.synth.AlphaSynthBase) {
        original.call(this);
        buses.silence();
    };
}

function applyClicks(): void {
    const state = (player as unknown as Internals | null)?.sequencer._mainState;
    if (!state || !clicks) return;
    const template = state.synthData.find((event) => event.isMetronome);
    if (template && !makeEvent) {
        const { constructor: Event } = template as unknown as { constructor: new (index: number, event: unknown) => SequenceEvent };
        const { constructor: Metronome } = template.event as { constructor: new (track: number, tick: number, counter: number, ticks: number, ms: number) => unknown };
        makeEvent = (index, click) => new Event(index, new Metronome(0, click.tick, 0, 0, 0));
    }
    if (makeEvent) replaceClicks(state, clicks, makeEvent);
}

const weighed = new WeakSet<object>();

/** Each click of the metronome sounds with its weight: the first beat of a bar higher, the ones between beats softer. */
function weighClicks(synth: Internals["synthesizer"]): void {
    if (weighed.has(synth)) return;
    weighed.add(synth);
    let current: SequenceEvent | undefined;
    const queue = synth._midiEventQueue;
    const dequeue = queue.dequeue;
    queue.dequeue = function () {
        return current = dequeue.call(queue);
    };
    const channelNoteOn = synth.channelNoteOn;
    synth.channelNoteOn = function (channel: number, key: number, velocity: number) {
        if (channel !== synth._metronomeChannel || key !== METRONOME_KEY || !current?.isMetronome) {
            return channelNoteOn.call(synth, channel, key, velocity);
        }
        const first = synth._voicePlayIndex;
        channelNoteOn.call(synth, channel, key, velocityOf(current.click));
        if (current.click?.accent) {
            for (const voice of synth._voices as (Synthesizer["_voices"][number] & { calcPitchRatio(semitones: number, rate: number): void })[]) {
                if (voice.playIndex >= first && voice.playingPreset !== -1) voice.calcPitchRatio(ACCENT_SEMITONES, synth.outSampleRate);
            }
        }
    };
}

self.addEventListener("message", (e: MessageEvent<MixMessage | ClicksMessage | ArticulationsMessage | EngineMessage | StrokesMessage | ToneMessage | RecordingMessage>) => {
    if (e.data.cmd === "tabula.tone") {
        buses.setTone(e.data.track, e.data.tone, e.data.impulse);
    } else if (e.data.cmd === "tabula.strokes") {
        if (pendingEngine?.score) Object.assign(pendingEngine.score, { events: e.data.events, strokes: e.data.strokes });
        buses.setStrokes(e.data);
    } else if (e.data.cmd === "tabula.engine") {
        if (player) buses.setEngine(e.data);
        else pendingEngine = e.data;
    } else if (e.data.cmd === "tabula.setArticulations") {
        buses.articulations.set(e.data.notes);
    } else if (e.data.cmd === "tabula.recording") {
        buses.setRecording(e.data.name, e.data.recording);
    } else if (e.data.cmd === "tabula.setMix") {
        buses.setMix(e.data.tracks);
    } else if (e.data.cmd === "tabula.setClicks") {
        clicks = e.data.clicks;
        applyClicks();
    }
});
