/// <reference lib="dom" />
/** Short marks of the cues over the tab, at the bar and beat they are for (R51). */
import type { AlphaTabApi } from "@coderline/alphatab";
import type { Cue } from "./cues.ts";
import { expandCues, positionTicks, TICKS_PER_WHOLE } from "./cues.ts";

export interface CueMarks {
    show(cues: Cue[]): void;
}

export function setupCueMarks(container: HTMLElement, api: AlphaTabApi): CueMarks {
    const wrapper = document.createElement("div");
    wrapper.className = "cue-marks";
    wrapper.setAttribute("aria-hidden", "true");
    container.appendChild(wrapper);
    let current: Cue[] = [];

    const draw = () => {
        const places = new Map<string, HTMLElement>();
        wrapper.replaceChildren();
        for (const cue of current) {
            const bounds = api.boundsLookup?.findMasterBarByIndex(cue.bar);
            const bar = api.score?.masterBars[cue.bar];
            // The marks of a track are for whoever plays it
            if (!bounds || !bar || (cue.track !== undefined && cue.track !== api.tracks[0]?.index)) {
                continue;
            }
            const length = (bar.timeSignatureNumerator * TICKS_PER_WHOLE) / bar.timeSignatureDenominator;
            const x = bounds.realBounds.x + bounds.realBounds.w * (positionTicks(cue.position) / length);
            const key = `${cue.bar}:${Math.round(x)}`;
            const place = places.get(key);
            if (place) {
                place.textContent += ` · ${cue.label}`;
                continue;
            }
            const mark = document.createElement("div");
            mark.className = "cue-mark";
            mark.textContent = cue.label;
            mark.style.left = `${x}px`;
            mark.style.top = `${bounds.visualBounds.y - 20}px`;
            wrapper.appendChild(mark);
            places.set(key, mark);
        }
    };
    api.postRenderFinished.on(draw);
    return {
        show(cues) {
            current = expandCues(cues).filter((cue) => cue.enabled && cue.status === "ok");
            draw();
        },
    };
}
