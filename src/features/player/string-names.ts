/// <reference lib="dom" />
/**
 * The open note of each string at the start of every line of tablature (F04),
 * where alphaTab writes "TAB". From them the tuning can be read at any point.
 */
import type * as alphaTab from "@coderline/alphatab";
import { noteName } from "@/shared/music/pitch.ts";

/** What is used of the internal parts of alphaTab. If they change, "TAB" is written again. */
interface Glyph {
    x: number;
    y: number;
    width: number;
    doLayout(): void;
    paint(cx: number, cy: number, canvas: Canvas): void;
}
interface Canvas {
    font: alphaTab.model.Font;
    textAlign: number;
    textBaseline: number;
    fillText(text: string, x: number, y: number): void;
    measureText(text: string): { width: number };
}
interface TabRenderer {
    bar: alphaTab.model.Bar;
    scoreRenderer: { canvas: Canvas };
    getLineY(line: number): number;
    addPreBeatGlyph(glyph: Glyph): void;
    createLinePreBeatGlyphs(): void;
    collectSpaces(spaces: Float32Array[][]): void;
}
interface RendererFactory {
    staffId: string;
    create(renderer: unknown, bar: unknown): TabRenderer;
}

const CENTER = 1;
const MIDDLE = 1;
/** Free line at both sides of the letters */
const GAP = 3;
const patched = new WeakSet<RendererFactory>();

/** "E", "B"…, highest string first and without the octave */
export function stringNames(tuning: number[]): string[] {
    return tuning.map((note) => noteName(note).replace(/-?\d+$/, ""));
}

export function setupStringNames(Environment: unknown, font: alphaTab.model.Font): void {
    const { defaultRenderers = [] } = Environment as { defaultRenderers?: RendererFactory[] };
    for (const factory of defaultRenderers) {
        if (factory.staffId !== "tab" || patched.has(factory)) {
            continue;
        }
        patched.add(factory);
        const create = factory.create;
        factory.create = function (...args) {
            const renderer = create.apply(this, args);
            write(renderer, font);
            return renderer;
        };
    }
}

function write(renderer: TabRenderer, font: alphaTab.model.Font): void {
    const names = stringNames(renderer.bar.staff.tuning);
    const { createLinePreBeatGlyphs, addPreBeatGlyph, collectSpaces } = renderer;
    let clef: Glyph | undefined;

    renderer.createLinePreBeatGlyphs = function () {
        this.addPreBeatGlyph = function (glyph) {
            // The clef is the only one with a symbol of the music font
            if (!clef && "symbol" in glyph) {
                clef = glyph;
                glyph.doLayout = () => {
                    const { canvas } = renderer.scoreRenderer;
                    canvas.font = font;
                    glyph.width = Math.max(...names.map((name) => canvas.measureText(name).width)) + GAP * 2;
                };
                glyph.paint = (cx, cy, canvas) => {
                    const { textAlign, textBaseline } = canvas;
                    canvas.font = font;
                    canvas.textAlign = CENTER;
                    canvas.textBaseline = MIDDLE;
                    names.forEach((name, line) => canvas.fillText(name, cx + glyph.x + glyph.width / 2, cy + renderer.getLineY(line)));
                    canvas.textAlign = textAlign;
                    canvas.textBaseline = textBaseline;
                };
            }
            addPreBeatGlyph.call(this, glyph);
        };
        createLinePreBeatGlyphs.call(this);
        this.addPreBeatGlyph = addPreBeatGlyph;
    };
    renderer.collectSpaces = function (spaces) {
        collectSpaces.call(this, spaces);
        if (clef) {
            spaces.forEach((line) => line.push(new Float32Array([clef!.x, clef!.width])));
        }
    };
}
