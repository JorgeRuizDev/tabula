/**
 * The metronome of the synthesizer plays the clicks of `metronome.ts` (R58). alphaTab only knows
 * one equal click per beat, so its own clicks are replaced by ours in the sequence it plays,
 * and each one sounds with its weight. It runs in the worker of the synthesizer.
 */
import type { MetronomeClick } from "./metronome.ts";

export interface ClicksMessage {
    cmd: "tabula.setClicks";
    clicks: MetronomeClick[];
}

/** What is used of alphaTab's events of a sequence */
export interface SequenceEvent {
    time: number;
    eventIndex: number;
    isMetronome: boolean;
    // deno-lint-ignore no-explicit-any
    event: any;
    click?: MetronomeClick;
}

/** What is used of alphaTab's sequencer state */
export interface SequenceState {
    division: number;
    synthData: SequenceEvent[];
    tempoChanges: { bpm: number; ticks: number; time: number }[];
    eventIndex: number;
    currentTime: number;
}

/** The note of alphaTab's metronome */
export const METRONOME_KEY = 33;
/** alphaTab plays every click at 95 */
const VELOCITY = { accent: 127 / 127, beat: 95 / 127, soft: 58 / 127 };
/** Like the click with a recording, the first beat of a bar is a bit higher */
export const ACCENT_SEMITONES = 3;

export function velocityOf(click: MetronomeClick | undefined): number {
    return !click ? VELOCITY.beat : click.accent ? VELOCITY.accent : click.soft ? VELOCITY.soft : VELOCITY.beat;
}

/** Time of a tick, in milliseconds at normal speed. */
export function timeOf(state: Pick<SequenceState, "division" | "tempoChanges">, tick: number): number {
    const change = state.tempoChanges.findLast((tempo) => tempo.ticks <= tick) ?? { bpm: 120, ticks: 0, time: 0 };
    return change.time + ((tick - change.ticks) * 60000) / (change.bpm * state.division);
}

/**
 * Replace the clicks of the sequence. alphaTab adds them only up to the last event of the music, and so do we.
 * The position in the sequence stays at the same time, so it can change while playing.
 * @param create Makes an event like alphaTab's own metronome events
 */
export function replaceClicks(
    state: SequenceState,
    clicks: MetronomeClick[],
    create: (index: number, click: MetronomeClick, time: number) => SequenceEvent,
): void {
    const music = state.synthData.filter((event) => !event.isMetronome);
    const end = music.reduce((last, event) => Math.max(last, event.time), 0);
    const added: SequenceEvent[] = [];
    for (const click of clicks) {
        const time = timeOf(state, click.tick);
        if (time >= end) break;
        const event = create(music.length + added.length, click, time);
        event.time = time;
        event.click = click;
        added.push(event);
    }
    // Clicks go before the notes that start at the same time, as alphaTab puts them
    state.synthData = [...added, ...music].sort((a, b) => a.time - b.time || Number(b.isMetronome) - Number(a.isMetronome));
    state.synthData.forEach((event, i) => event.eventIndex = i);
    const next = state.synthData.findIndex((event) => event.time >= state.currentTime);
    state.eventIndex = next < 0 ? state.synthData.length : next;
}
