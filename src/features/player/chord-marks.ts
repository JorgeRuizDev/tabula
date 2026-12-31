/// <reference lib="dom" />
/** Buttons over the chord names of the score, to look up their fingering (R75). */
import type * as alphaTab from "@coderline/alphatab";
import { isChordName } from "./chord-shapes.ts";

export interface ChordPlace {
    name: string;
    track: number;
    /** Zero-based */
    bar: number;
    /** From the start of the bar */
    tick: number;
    button: HTMLElement;
}

/**
 * Where alphaTab draws the names. It is internal, because its lookup only has
 * bars and notes. Without it there would be no buttons, and nothing else fails.
 */
interface EffectBand {
    y: number;
    height: number;
    isEmpty: boolean;
    info: { notationElement: number };
    _effectGlyphs: Map<number, { x: number }>[];
}
interface BarRenderer {
    x: number;
    y: number;
    bar: alphaTab.model.Bar;
    topEffects?: { _bands: EffectBand[] };
}
interface Staff {
    x: number;
    y: number;
    topOverflow: number;
    barRenderers: BarRenderer[];
}
interface Renderer {
    instance?: Renderer;
    layout?: { _systems?: { x: number; y: number; allStaves: Staff[] }[] };
}

export interface FoundChord extends Omit<ChordPlace, "button"> {
    /** Middle of the name, in the units of the score without zoom */
    x: number;
    y: number;
    height: number;
}

/** Every chord name of the displayed tracks. */
export function findChords(api: alphaTab.AlphaTabApi, chordNames: number): FoundChord[] {
    const outer = api.renderer as unknown as Renderer;
    const systems = (outer.instance ?? outer).layout?._systems ?? [];
    const found: FoundChord[] = [];
    for (const system of systems) {
        for (const staff of system.allStaves) {
            for (const renderer of staff.barRenderers) {
                for (const band of renderer.topEffects?._bands ?? []) {
                    if (band.isEmpty || band.info.notationElement !== chordNames) {
                        continue;
                    }
                    band._effectGlyphs.forEach((glyphs, voice) =>
                        glyphs.forEach((glyph, index) => {
                            const beat = renderer.bar.voices[voice].beats[index];
                            if (beat?.chord) {
                                found.push({
                                    name: beat.chord.name,
                                    track: renderer.bar.staff.track.index,
                                    bar: renderer.bar.index,
                                    tick: beat.displayStart,
                                    x: system.x + staff.x + renderer.x + glyph.x,
                                    y: system.y + staff.y + renderer.y - staff.topOverflow + band.y,
                                    height: band.height,
                                });
                            }
                        })
                    );
                }
            }
        }
    }
    return found;
}

/**
 * alphaTab puts in one line what starts on the beat where something else ends, so a
 * chord or a "P.M." was written over the name of its section. What has words gets a
 * line of its own.
 */
export function separateTexts(library: object): void {
    const { Environment, NotationElement: names } = library as Pick<typeof alphaTab, "NotationElement"> & { Environment?: unknown };
    const elements = [
        names.EffectChordNames,
        names.EffectMarker,
        names.EffectPalmMute,
        names.EffectHarmonics,
        names.EffectPickSlide,
        names.EffectOttavia,
        names.EffectFreeTime,
    ];
    const { defaultRenderers = [] } = (Environment ?? {}) as { defaultRenderers?: { effectBands: { effect: { notationElement: number } }[] }[] };
    for (const { effectBands } of defaultRenderers) {
        for (const { effect } of effectBands ?? []) {
            if (elements.includes(effect.notationElement)) {
                Object.defineProperty(effect, "canShareBand", { value: false, configurable: true });
            }
        }
    }
}

/**
 * alphaTab writes crescendos, dynamics and the sustain pedal under the staff, and
 * without the score staff they end up under the stems of the tab. They go over it,
 * with the other marks, as in the tabs people are used to read.
 */
export function raiseEffects(library: object): void {
    const { Environment, NotationElement: names } = library as Pick<typeof alphaTab, "NotationElement"> & { Environment?: unknown };
    const elements = [names.EffectCrescendo, names.EffectDynamics, names.EffectSustainPedal];
    // The values of alphaTab's EffectBandMode
    const SHARED_TOP = 2;
    const SHARED_BOTTOM = 3;
    const { defaultRenderers = [] } = (Environment ?? {}) as { defaultRenderers?: { effectBands: { effect: { notationElement: number }; mode: number }[] }[] };
    for (const { effectBands } of defaultRenderers) {
        for (const band of effectBands ?? []) {
            if (band.mode === SHARED_BOTTOM && elements.includes(band.effect.notationElement)) {
                band.mode = SHARED_TOP;
            }
        }
    }
}

/**
 * Some files write part of their chords as loose texts, which go in small letters, in
 * a line of their own and without fingering. In a staff that has chords, they are too.
 */
export function readTextChords(score: alphaTab.model.Score, Chord: typeof alphaTab.model.Chord): void {
    for (const staff of score.tracks.flatMap(({ staves }) => staves)) {
        if (!staff.chords?.size) {
            continue;
        }
        for (const beat of staff.bars.flatMap(({ voices }) => voices.flatMap(({ beats }) => beats))) {
            const name = beat.text?.trim() ?? "";
            if (beat.chordId || !isChordName(name)) {
                continue;
            }
            const id = [...staff.chords].find(([, chord]) => chord.name === name)?.[0] ?? `text ${name}`;
            if (!staff.chords.has(id)) {
                const chord = new Chord();
                chord.name = name;
                chord.showDiagram = false;
                staff.addChord(id, chord);
            }
            beat.chordId = id;
            beat.text = null;
        }
    }
}

export interface ChordEvents {
    press(place: ChordPlace): void;
    /** A mouse, not a finger */
    enter(place: ChordPlace): void;
    leave(place: ChordPlace): void;
}

export function setupChordMarks(container: HTMLElement, api: alphaTab.AlphaTabApi, chordNames: number, events: ChordEvents): void {
    const wrapper = document.createElement("div");
    wrapper.className = "chord-marks";
    container.appendChild(wrapper);

    const draw = () => {
        wrapper.replaceChildren();
        const scale = api.settings.display.scale;
        for (const { x, y, height, ...chord } of findChords(api, chordNames)) {
            const button = document.createElement("button");
            button.type = "button";
            button.setAttribute("aria-label", `${chord.name}, bar ${chord.bar + 1}: view fingering`);
            const width = Math.max(26, chord.name.length * 9 + 10);
            button.style.left = `${(x - width / 2) * scale}px`;
            button.style.top = `${(y - 3) * scale}px`;
            button.style.width = `${width * scale}px`;
            button.style.height = `${(height + 6) * scale}px`;
            // A click must not take the keys of the player. With the keyboard it does have the focus.
            button.addEventListener("mousedown", (e) => e.preventDefault());
            const place = { ...chord, button };
            button.addEventListener("click", () => events.press(place));
            button.addEventListener("pointerenter", ({ pointerType }) => pointerType === "mouse" && events.enter(place));
            button.addEventListener("pointerleave", ({ pointerType }) => pointerType === "mouse" && events.leave(place));
            wrapper.appendChild(button);
        }
    };
    api.postRenderFinished.on(draw);
}
