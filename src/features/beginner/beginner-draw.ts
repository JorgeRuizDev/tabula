/// <reference lib="dom" />
/** Beginner mode (R78): the straight neck, fixed, and what comes along it from the right to the line where it is played. */
import type { MarkText } from "../listen/listen-marks.ts";
import type { TickRange } from "../player/bar-map.ts";
import { firstAfter, type Lane, type LaneChord, type LaneNote } from "./beginner-lane.ts";

/** Of the rehearsal panels (shared/styles/rehearsal.scss), read from the page */
export interface Palette {
    canvas: string;
    surface: string;
    line: string;
    ink: string;
    /** The line where it is played and the accented strokes: the accent on dark, the red of the cursor on light */
    hit: string;
    /** The font of the app */
    font: string;
}

export interface Scene {
    palette: Palette;
    /** CSS pixels */
    width: number;
    height: number;
    /** Heard now */
    tick: number;
    pxPerTick: number;
    range: TickRange | null;
    lane: Lane;
    markOf(key: string): MarkText | null | undefined;
}

export interface Layout {
    hitX: number;
    boardTop: number;
    boardBottom: number;
    gap: number;
}

/**
 * One for each string, from the lowest: warm on the low strings and cool on the high ones, in order, so a string is
 * told by where it is (N19: the colors of Tabula, not those of another product). A bass takes the four lowest.
 */
const STRING_COLORS = ["#e4572e", "#e8962f", "#c8b43a", "#4fae7b", "#3a9fc4", "#7a6fe0", "#c26bd6", "#e06b9a"];
const TONES: Record<MarkText["tone"], string> = { good: "#2fbf71", off: "#f4a259", missed: "#e63946", none: "#8d8d99" };
const CHORD_WIDTH = 30;
/** Of the room over the neck, for the names and the arrows */
const TOP_ROOM = 96;
/** The longest note that can still be seen after it started */
const LOOK_BACK = 4 * 3840;

/** Under the neck, for the bar and the button that closes it */
const BOTTOM_ROOM = 44;
/** Under the neck when there are lyrics, for two lines of them */
const LYRICS_ROOM = 64;
/** Left of the line, for the diagrams of the chords, when the screen is wide enough */
export const CARDS_WIDTH = 176;

export function layoutOf(width: number, height: number, strings: number, hasLyrics = false): Layout {
    const room = Math.max(80, height - TOP_ROOM - (hasLyrics ? LYRICS_ROOM : BOTTOM_ROOM));
    const size = Math.min(room, Math.max(strings, 1) * 46);
    const boardTop = TOP_ROOM + (room - size) / 2;
    const cards = width >= 600 ? CARDS_WIDTH + 16 : 0;
    return { hitX: Math.max(56, cards, Math.round(width * 0.18)), boardTop, boardBottom: boardTop + size, gap: size / Math.max(strings, 1) };
}

/** How fast it goes: about two bars ahead, but an eighth note never shorter than a finger. */
export function pxPerTickFor(width: number, hitX: number, barTicks: number): number {
    return Math.max((width - hitX) / (2 * barTicks), 56 / 480);
}

function pill(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, h / 2);
}

function arrow(ctx: CanvasRenderingContext2D, x: number, y: number, isDown: boolean, size: number) {
    const tip = isDown ? y + size / 2 : y - size / 2;
    const tail = isDown ? y - size / 2 : y + size / 2;
    const head = isDown ? -size * 0.4 : size * 0.4;
    ctx.beginPath();
    ctx.moveTo(x, tail);
    ctx.lineTo(x, tip + head * 0.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - size * 0.32, tip + head);
    ctx.lineTo(x, tip);
    ctx.lineTo(x + size * 0.32, tip + head);
    ctx.closePath();
    ctx.fill();
}

function label(ctx: CanvasRenderingContext2D, palette: Palette, text: string, x: number, y: number) {
    // Bare, with a shadow that keeps it apart from the silk
    ctx.font = `700 20px ${palette.font}`;
    ctx.fillStyle = palette.ink;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.shadowColor = palette.canvas;
    ctx.shadowBlur = 8;
    ctx.fillText(text, x, y);
    ctx.shadowBlur = 0;
}

/** Strings that the chord sounds, from the highest, both included */
function spanOf(chord: LaneChord, strings: number): [number, number] {
    const played = chord.fingering.frets.flatMap((fret, i) => fret === null || i >= strings ? [] : [i]);
    return played.length ? [Math.min(...played), Math.max(...played)] : [0, strings - 1];
}

export function draw(ctx: CanvasRenderingContext2D, scene: Scene): Layout {
    const { width, height, tick, pxPerTick, lane, range, palette } = scene;
    const strings = lane.strings;
    const layout = layoutOf(width, height, strings, !!lane.lyrics?.length);
    const { hitX, boardTop, boardBottom, gap } = layout;
    const xOf = (at: number) => hitX + (at - tick) * pxPerTick;
    const yOf = (string: number) => boardTop + gap * (string + 0.5);
    const from = tick - hitX / pxPerTick;
    const to = tick + (width - hitX) / pxPerTick;
    ctx.clearRect(0, 0, width, height);

    // The neck, straight
    // The silk behind shows a little through it
    ctx.fillStyle = palette.surface;
    ctx.globalAlpha = 0.3;
    ctx.fillRect(0, boardTop, width, boardBottom - boardTop);
    ctx.globalAlpha = 1;
    ctx.fillStyle = palette.line;
    ctx.fillRect(0, boardTop - 2, width, 2);
    ctx.fillRect(0, boardBottom, width, 2);
    ctx.fillStyle = "#00000040";
    ctx.fillRect(0, boardBottom, width, 6);

    // Bars across it
    ctx.strokeStyle = palette.line;
    ctx.lineWidth = 2;
    for (const start of lane.bars) {
        if (start < from || start > to) continue;
        const x = Math.round(xOf(start)) + 0.5;
        ctx.beginPath();
        ctx.moveTo(x, boardTop - 8);
        ctx.lineTo(x, boardBottom + 8);
        ctx.stroke();
    }

    // Strings, thicker as they go down
    for (let i = 0; i < strings; i++) {
        const y = yOf(i);
        ctx.strokeStyle = STRING_COLORS[(strings - 1 - i) % STRING_COLORS.length] + "cc";
        ctx.lineWidth = 1 + i * 0.55;
        ctx.setLineDash(i >= strings / 2 ? [3, 1.5] : []);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
    }
    ctx.setLineDash([]);

    const events = lane.events;
    const first = firstAfter(lane, from - LOOK_BACK);
    const h = Math.min(32, gap * 0.8);
    let glow = 0;

    // The band that joins the strokes of one chord, under them
    let group: LaneChord | null = null;
    let groupEnd = 0;
    const closeBand = () => {
        if (!group) return;
        const [top, bottom] = spanOf(group, strings);
        ctx.fillStyle = palette.ink + "1c";
        ctx.fillRect(xOf(group.tick), yOf(top) - h / 2, Math.max(0, groupEnd - xOf(group.tick)), yOf(bottom) - yOf(top) + h);
        group = null;
    };
    for (let i = first; i < events.length && events[i].tick <= to; i++) {
        const event = events[i];
        if (event.kind !== "chord" || event.isNew) closeBand();
        if (event.kind === "chord") {
            group ??= event;
            groupEnd = xOf(event.tick) + CHORD_WIDTH / 2;
        }
    }
    closeBand();

    for (let i = first; i < events.length && events[i].tick <= to; i++) {
        const event = events[i];
        const mark = event.key ? scene.markOf(event.key) : null;
        if (mark?.tone === "good" && tick - event.tick >= 0 && tick - event.tick < 240) glow = 1;
        if (event.kind === "note") drawNote(ctx, palette, strings, event, mark, xOf(event.tick), yOf(event.string), h, pxPerTick, event.tick + event.duration < tick);
        else drawChord(ctx, palette, event, mark, xOf(event.tick), yOf, h, strings, boardTop, event.tick < tick);
    }

    // Out of the loop is darker, over what comes there
    if (range) {
        ctx.fillStyle = palette.canvas;
        ctx.globalAlpha = 0.72;
        const start = xOf(range.startTick) - CHORD_WIDTH / 2;
        const end = xOf(range.endTick) - CHORD_WIDTH / 2;
        if (start > 0) ctx.fillRect(0, 0, Math.min(start, width), height);
        if (end < width) ctx.fillRect(Math.max(end, 0), 0, width - Math.max(end, 0), height);
        ctx.globalAlpha = 1;
    }

    // Where it is played
    const gradient = ctx.createLinearGradient(hitX - 34, 0, hitX, 0);
    gradient.addColorStop(0, palette.hit + "00");
    gradient.addColorStop(1, palette.hit + (glow ? "aa" : "40"));
    ctx.fillStyle = gradient;
    ctx.fillRect(hitX - 34, boardTop - 10, 34, boardBottom - boardTop + 20);
    ctx.fillStyle = palette.hit;
    ctx.shadowColor = palette.hit;
    ctx.shadowBlur = glow ? 22 : 10;
    ctx.fillRect(hitX - 2, boardTop - 10, 4, boardBottom - boardTop + 20);
    ctx.beginPath();
    ctx.moveTo(hitX - 9, boardTop - 30);
    ctx.lineTo(hitX + 9, boardTop - 30);
    ctx.lineTo(hitX, boardTop - 19);
    ctx.fill();
    ctx.shadowBlur = 0;
    return layout;
}

function drawNote(
    ctx: CanvasRenderingContext2D,
    palette: Palette,
    strings: number,
    note: LaneNote,
    mark: MarkText | null | undefined,
    x: number,
    y: number,
    h: number,
    pxPerTick: number,
    isPast: boolean,
) {
    const w = Math.max(h, note.duration * pxPerTick - 4);
    const color = mark ? TONES[mark.tone] : STRING_COLORS[(strings - 1 - note.string) % STRING_COLORS.length];
    ctx.globalAlpha = isPast && !mark ? 0.35 : 1;
    // The head is the fret, the tail how long it sounds
    ctx.fillStyle = color + "88";
    pill(ctx, x - h / 2, y - h / 2, w, h);
    ctx.fill();
    ctx.fillStyle = color;
    pill(ctx, x - h / 2, y - h / 2, h, h);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.font = `700 ${Math.round(h * 0.6)}px ${palette.font}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(note.isDead ? "×" : String(note.fret), x, y + 1);
    if (note.technique) {
        // From the previous note of its string
        ctx.strokeStyle = palette.ink;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x - h * 1.4, y - h * 0.15);
        ctx.quadraticCurveTo(x - h * 0.9, y - h * 0.95, x - h * 0.45, y - h * 0.15);
        ctx.stroke();
        const r = Math.max(8, h * 0.3);
        ctx.fillStyle = palette.canvas;
        ctx.beginPath();
        ctx.arc(x - h * 0.9, y - h * 0.72, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.font = `700 ${Math.round(r * 1.15)}px ${palette.font}`;
        ctx.fillText(note.technique === "slide" ? "/" : note.technique, x - h * 0.9, y - h * 0.7);
    }
    if (mark && mark.tone !== "good" && mark.lines[0]) {
        ctx.fillStyle = TONES[mark.tone];
        ctx.font = `600 12px ${palette.font}`;
        ctx.fillText(mark.lines[0], x, y + h / 2 + 10);
    }
    ctx.globalAlpha = 1;
}

function drawChord(
    ctx: CanvasRenderingContext2D,
    palette: Palette,
    chord: LaneChord,
    mark: MarkText | null | undefined,
    x: number,
    yOf: (string: number) => number,
    h: number,
    strings: number,
    boardTop: number,
    isPast: boolean,
) {
    const [top, bottom] = spanOf(chord, strings);
    const y0 = yOf(top) - h / 2;
    const y1 = yOf(bottom) + h / 2;
    ctx.globalAlpha = isPast && !mark ? 0.35 : 1;
    ctx.fillStyle = mark ? TONES[mark.tone] : palette.ink;
    if (!mark && !chord.isNew) ctx.globalAlpha *= 0.35;
    ctx.beginPath();
    ctx.roundRect(x - CHORD_WIDTH / 2, y0, CHORD_WIDTH, y1 - y0, 9);
    ctx.fill();
    if (chord.stroke === "muted") {
        ctx.fillStyle = palette.canvas;
        ctx.font = `700 22px ${palette.font}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("×", x, (y0 + y1) / 2);
    }
    // The stroke over the neck
    const size = chord.accent ? 30 : 24;
    ctx.globalAlpha = isPast && !mark ? 0.35 : 1;
    ctx.strokeStyle = ctx.fillStyle = chord.accent ? palette.hit : palette.ink;
    ctx.lineWidth = chord.accent ? 5 : 4;
    if (chord.stroke !== "muted") arrow(ctx, x, boardTop - 22, chord.stroke === "down", size);
    if (chord.isNew && chord.fingering.name) label(ctx, palette, chord.fingering.name, x, boardTop - 62);
    ctx.globalAlpha = 1;
}
