/// <reference lib="dom" />
/** Bars marked over the tab: the parts that can be measured in a recording, which are chosen and which one is heard. */
import type { AlphaTabApi } from "@coderline/alphatab";

export interface MarkedPart {
    /** Written bars, zero-based */
    bars: number[];
    label: string;
    isChosen: boolean;
}

export interface BarMarks {
    /** @param focus Index of the part to point at, and to bring into sight */
    show(parts: MarkedPart[], focus?: number | null): void;
}

export function setupBarMarks(container: HTMLElement, api: AlphaTabApi): BarMarks {
    const wrapper = document.createElement("div");
    wrapper.className = "bar-marks";
    wrapper.setAttribute("aria-hidden", "true");
    container.appendChild(wrapper);
    let parts: MarkedPart[] = [];
    let focus: number | null = null;
    let shown: number | null = null;

    const draw = () => {
        wrapper.replaceChildren();
        parts.forEach((part, i) => {
            part.bars.forEach((bar, k) => {
                const bounds = api.boundsLookup?.findMasterBarByIndex(bar)?.visualBounds;
                if (!bounds) return;
                const box = document.createElement("div");
                box.className = `bar-mark${part.isChosen ? " chosen" : ""}${i === focus ? " focus" : ""}`;
                Object.assign(box.style, { left: `${bounds.x}px`, top: `${bounds.y}px`, width: `${bounds.w}px`, height: `${bounds.h}px` });
                // The name goes on the first bar of the part, and again where a line starts
                const previous = k > 0 ? api.boundsLookup?.findMasterBarByIndex(part.bars[k - 1])?.visualBounds : undefined;
                if (k === 0 || (previous && previous.y !== bounds.y)) {
                    const label = document.createElement("span");
                    label.textContent = part.label;
                    box.appendChild(label);
                }
                wrapper.appendChild(box);
                if (i === focus && k === 0 && shown !== focus) {
                    shown = focus;
                    box.scrollIntoView({ block: "nearest", behavior: "smooth" });
                }
            });
        });
    };
    api.postRenderFinished.on(draw);
    return {
        show(next, at = null) {
            parts = next;
            if (at !== focus) shown = null;
            focus = at;
            draw();
        },
    };
}
