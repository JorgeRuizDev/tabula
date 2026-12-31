/// <reference lib="dom" />
/** What came of each note, under it on the tab (R48): rhythm and pitch apart, in words and not only with color. */
import { clamp } from "@/shared/math.ts";
import type { AlphaTabApi } from "@coderline/alphatab";
import { cardOf } from "./listen-card.ts";
import type { Comparison, Margins } from "./listen-match.ts";
import type { TargetPlace } from "./listen-targets.ts";

export interface MarkText {
    /** One line for each thing that is off */
    lines: string[];
    tone: "good" | "off" | "missed" | "none";
}

/** Null when there is nothing to say, as with a slur. */
export function describe({ timing, pitch, technique }: Comparison): MarkText | null {
    if (timing.state === "pending" || (timing.state === "unjudged" && timing.reason === "legato")) {
        return null;
    }
    if (timing.state === "unjudged") {
        return { lines: ["not judged"], tone: "none" };
    }
    if (timing.state === "missed") {
        return { lines: ["missed"], tone: "missed" };
    }
    const lines = [
        ...(timing.state === "off" ? [`${Math.round(Math.abs(timing.value))} ms ${timing.value > 0 ? "late" : "early"}`] : []),
        ...(pitch.state === "off" ? [Math.abs(pitch.value) >= 60 ? "other note" : `${Math.round(Math.abs(pitch.value))} cents ${pitch.value > 0 ? "high" : "low"}`] : []),
        ...(technique?.state === "off" ? technique.lines : []),
    ];
    // The bend or the vibrato is told once the note has rung
    const after = technique?.state === "hit" ? technique.lines : [];
    if (lines.length) {
        return { lines: technique?.state === "off" ? lines : [...lines, ...after], tone: "off" };
    }
    return { lines: [pitch.state === "hit" ? "✓" : "in time", ...after], tone: "good" };
}

export interface ListenMarks {
    show(track: number, place: TargetPlace, comparison: Comparison): void;
    clear(): void;
}

/** @param margins The ones in use, for the card over each mark */
export function setupListenMarks(container: HTMLElement, api: AlphaTabApi, margins: () => Margins): ListenMarks {
    const wrapper = document.createElement("div");
    wrapper.className = "listen-marks";
    wrapper.setAttribute("aria-hidden", "true");
    container.appendChild(wrapper);
    const marks = new Map<string, { element: HTMLElement; track: number; bar: number; beat: number; comparison: Comparison }>();
    const byElement = new WeakMap<Element, string>();

    // Over a mark, what came of it in a picture
    const card = document.createElement("div");
    card.className = "listen-card";
    card.hidden = true;
    card.setAttribute("role", "tooltip");
    document.body.appendChild(card);
    let shownKey: string | null = null;
    const showCard = (key: string) => {
        const mark = marks.get(key);
        if (!mark) return;
        shownKey = key;
        card.replaceChildren(cardOf(mark.comparison, margins()));
        card.hidden = false;
        const box = mark.element.getBoundingClientRect();
        const { offsetWidth: width, offsetHeight: height } = card;
        const left = clamp(box.left + box.width / 2 - width / 2, 8, innerWidth - width - 8);
        const above = box.top - height - 8;
        card.style.left = `${left}px`;
        card.style.top = `${above >= 8 ? above : box.bottom + 8}px`;
    };
    const hideCard = () => {
        shownKey = null;
        card.hidden = true;
    };
    wrapper.addEventListener("pointerover", (event) => {
        const key = (event.target as Element).closest?.(".listen-mark") && byElement.get((event.target as Element).closest(".listen-mark")!);
        if (key) showCard(key);
    });
    wrapper.addEventListener("pointerout", (event) => {
        const to = event.relatedTarget as Element | null;
        if (!to?.closest?.(".listen-mark")) hideCard();
    });
    addEventListener("scroll", hideCard, { passive: true, capture: true });

    const place = ({ element, track, bar, beat }: { element: HTMLElement; track: number; bar: number; beat: number }) => {
        const beats = api.score?.tracks[track]?.staves.flatMap((staff) => staff.bars[bar]?.voices ?? []).flatMap((voice) => voice.beats) ?? [];
        const written = beats.find((one) => one.playbackStart === beat && !one.graceType && one.notes.length > 0);
        const bounds = written && api.boundsLookup?.findBeat(written);
        element.hidden = !bounds;
        if (bounds) {
            const { y, h } = bounds.barBounds.visualBounds;
            element.style.left = `${bounds.onNotesX}px`;
            element.style.top = `${y + h + 2}px`;
        }
    };
    api.postRenderFinished.on(() => marks.forEach(place));

    return {
        show(track, { bar, beat }, comparison) {
            const key = `${track}:${bar}:${beat}`;
            const text = describe(comparison);
            let mark = marks.get(key);
            if (!text) {
                mark?.element.remove();
                marks.delete(key);
                if (shownKey === key) hideCard();
                return;
            }
            if (!mark) {
                mark = { element: document.createElement("div"), track, bar, beat, comparison };
                marks.set(key, mark);
                byElement.set(mark.element, key);
                place(mark);
                wrapper.appendChild(mark.element);
            }
            mark.comparison = comparison;
            mark.element.className = `listen-mark ${text.tone}`;
            mark.element.replaceChildren(...text.lines.map((line) => {
                const row = document.createElement("span");
                row.textContent = line;
                return row;
            }));
            if (shownKey === key) showCard(key);
        },
        clear() {
            marks.clear();
            wrapper.replaceChildren();
            hideCard();
        },
    };
}
