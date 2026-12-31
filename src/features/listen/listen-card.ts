/// <reference lib="dom" />
/**
 * What is seen over a mark of Listen (R48): where the attack fell in its margin, how far the pitch was, and the
 * note as it sounded over the one written, with its bend and its length.
 */
import { clamp } from "@/shared/math.ts";
import { type Comparison, type Margins, REACH_MS } from "./listen-match.ts";
import { CURVE_STEP_MS, type Heard } from "./listen-technique.ts";

const SVG = "http://www.w3.org/2000/svg";
const SCALE_WIDTH = 200;
const CURVE_WIDTH = 240;
const CURVE_HEIGHT = 96;

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
    const made = document.createElement(tag);
    made.className = className;
    if (text !== undefined) made.textContent = text;
    return made;
}

function svg(tag: string, attributes: Record<string, string | number>): SVGElement {
    const made = document.createElementNS(SVG, tag);
    for (const [name, value] of Object.entries(attributes)) made.setAttribute(name, String(value));
    return made;
}

/** A line from −range to +range, the margin in green and the value as a dot */
function scale(value: number | null, margin: number, range: number, label: string): HTMLElement {
    const row = element("div", "card-row");
    const picture = svg("svg", { viewBox: `0 0 ${SCALE_WIDTH} 18`, width: SCALE_WIDTH, height: 18, "aria-hidden": "true" });
    const x = (v: number) => SCALE_WIDTH / 2 + clamp(v / range, -1, 1) * (SCALE_WIDTH / 2 - 6);
    picture.append(
        svg("line", { x1: 4, x2: SCALE_WIDTH - 4, y1: 9, y2: 9, class: "axis" }),
        svg("rect", { x: x(-margin), width: x(margin) - x(-margin), y: 4, height: 10, rx: 2, class: "band" }),
        svg("line", { x1: x(0), x2: x(0), y1: 2, y2: 16, class: "zero" }),
    );
    if (value !== null) {
        picture.append(svg("circle", { cx: x(value), cy: 9, r: 5, class: Math.abs(value) <= margin ? "dot good" : "dot off" }));
    }
    row.append(picture, element("span", "card-text", label));
    return row;
}

const signed = (value: number, unit: string, plus: string, minus: string) => {
    const size = Math.round(Math.abs(value));
    return size ? `${size} ${size === 1 ? unit.replace(/s$/, "") : unit} ${value > 0 ? plus : minus}` : `on the dot`;
};

/** The written pitch dashed, what was played over it, and where each one ends */
function curve(heard: Heard): SVGElement {
    const length = Math.max(heard.writtenMs, heard.lengthMs, heard.curve.length * CURVE_STEP_MS, 1);
    const values = [...heard.curve.filter((v): v is number => v !== null), ...heard.written.map(([, cents]) => cents)];
    const top = Math.max(50, ...values) + 30;
    const bottom = Math.min(-50, ...values) - 30;
    const x = (ms: number) => 4 + (ms / length) * (CURVE_WIDTH - 8);
    const y = (cents: number) => 6 + ((top - cents) / (top - bottom)) * (CURVE_HEIGHT - 20);
    const picture = svg("svg", { viewBox: `0 0 ${CURVE_WIDTH} ${CURVE_HEIGHT}`, width: CURVE_WIDTH, height: CURVE_HEIGHT, "aria-hidden": "true" });
    // A line for each half tone
    for (let cents = Math.ceil(bottom / 100) * 100; cents <= top; cents += 100) {
        picture.append(svg("line", { x1: 4, x2: CURVE_WIDTH - 4, y1: y(cents), y2: y(cents), class: cents ? "grid" : "grid zero" }));
    }
    const written = heard.written.length ? heard.written : [[0, 0] as [number, number]];
    const points = [...written, [heard.writtenMs, written.at(-1)![1]] as [number, number]].map(([ms, cents]) => `${x(ms)},${y(cents)}`);
    picture.append(svg("polyline", { points: points.join(" "), class: "written" }));
    let run: string[] = [];
    const flush = () => {
        if (run.length > 1) picture.append(svg("polyline", { points: run.join(" "), class: "played" }));
        run = [];
    };
    heard.curve.forEach((cents, i) => {
        if (cents === null) return flush();
        run.push(`${x(i * CURVE_STEP_MS)},${y(cents)}`);
    });
    flush();
    // Where it is written to end, and where it did
    const base = CURVE_HEIGHT - 8;
    picture.append(
        svg("line", { x1: x(0), x2: x(heard.writtenMs), y1: base, y2: base, class: "length written" }),
        svg("line", { x1: x(0), x2: x(heard.lengthMs), y1: base + 4, y2: base + 4, class: "length played" }),
    );
    return picture;
}

/** The content of the card of a mark. */
export function cardOf(comparison: Comparison, margins: Margins): HTMLElement {
    const { timing, pitch, technique } = comparison;
    const card = element("div", "card-body");
    const margin = comparison.margin ?? margins.ms;
    if (timing.state === "missed") {
        card.append(element("strong", "card-title", "Missed"), element("p", "card-note", `Nothing was heard within ±${REACH_MS} ms of it.`));
        return card;
    }
    if (timing.state === "unjudged" || timing.state === "pending") {
        card.append(element("strong", "card-title", "Not judged"), element("p", "card-note", "It was not clear enough to tell, or the app may have played it."));
        return card;
    }
    const isGood = timing.state === "hit" && pitch.state !== "off" && technique?.state !== "off";
    card.append(element("strong", "card-title", isGood ? "Well played" : "To work on"));
    card.append(element("span", "card-label", "Rhythm"));
    card.append(scale(timing.value, margin, REACH_MS, `${signed(timing.value, "ms", "late", "early")} · in time up to ±${Math.round(margin)} ms`));
    if ("value" in pitch) {
        card.append(element("span", "card-label", "Pitch"));
        card.append(scale(pitch.value, margins.cents, 60, Math.abs(pitch.value) >= 60 ? "another note" : `${signed(pitch.value, "cents", "high", "low")} · in tune up to ±${margins.cents}`));
    }
    if (technique?.state === "hit" || technique?.state === "off") {
        if (technique.heard?.curve.some((v) => v !== null)) {
            card.append(element("span", "card-label", "Pitch and length"), curve(technique.heard));
            const legend = element("div", "card-legend");
            legend.append(element("span", "written", "Written"), element("span", "played", "Played"));
            if (technique.heard.lengthMs) legend.append(element("span", "", `${technique.heard.lengthMs} of ${technique.heard.writtenMs} ms`));
            card.append(legend);
        }
        if (technique.lines.length) {
            const list = element("ul", "card-lines");
            for (const line of technique.lines) list.append(element("li", technique.state === "off" && !line.endsWith("✓") ? "off" : "good", line));
            card.append(list);
        }
    } else if (technique?.state === "pending") {
        card.append(element("p", "card-note", "Its length and bend are told once it has rung."));
    }
    return card;
}
