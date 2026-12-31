/**
 * Where the tiles over the bar go: the video, the strumming guide, the chord and the pitch line. They stand on the
 * bar, in the two lower corners, never anywhere else. Each corner has columns, from its edge inwards, and each
 * column has tiles, from the bar upwards. No DOM here: the dock measures them and places them with this.
 */
export type Side = "left" | "right";
export type TileId = "video" | "strum" | "chord" | "pitch";
export const TILE_IDS: TileId[] = ["video", "strum", "chord", "pitch"];

export interface TileLayout {
    left: TileId[][];
    right: TileId[][];
}

export interface Size {
    width: number;
    height: number;
}

/** Pixels from the edge of its side, and from the top of the bar */
export interface Placed extends Size {
    side: Side;
    x: number;
    y: number;
}

export interface Placement {
    tiles: Partial<Record<TileId, Placed>>;
    /** What each corner takes, from its edge and from the bar */
    corners: Record<Side, Size>;
    /** Where a notice fits without going over a tile: from the left edge, and up from the bar */
    notices: { left: number; bottom: number; side: Side };
    /** Up from the bar for what is shown in the middle, as the count-in */
    center: number;
}

/** Between the two corners, so that they are not seen as one */
const GAP = 8;
/** Room for a notice between the corners */
const NOTICE_WIDTH = 260;
const MARGIN = 16;
/** Of what goes in the middle */
const CENTER_WIDTH = 320;

export function defaultLayout(side: Side = "right"): TileLayout {
    const tiles: TileId[][] = [["video"], ["strum", "pitch"], ["chord"]];
    return side === "right" ? { left: [], right: tiles } : { left: tiles, right: [] };
}

/** A saved layout with each tile once, and those it lacks where they go by default */
export function readLayout(saved: unknown, side: Side = "right"): TileLayout {
    const isColumns = (value: unknown): value is unknown[][] => Array.isArray(value) && value.every(Array.isArray);
    const value = saved as Partial<TileLayout> | null;
    if (!value || !isColumns(value.left) || !isColumns(value.right)) {
        return defaultLayout(side);
    }
    const seen = new Set<TileId>();
    const clean = (columns: unknown[][]) =>
        columns.map((column) =>
            column.filter((id): id is TileId => {
                if (!TILE_IDS.includes(id as TileId) || seen.has(id as TileId)) return false;
                seen.add(id as TileId);
                return true;
            })
        ).filter((column) => column.length);
    const layout = { left: clean(value.left), right: clean(value.right) };
    const usual = defaultLayout(side);
    for (const id of TILE_IDS.filter((id) => !seen.has(id))) {
        const place = (["left", "right"] as Side[]).flatMap((s) => usual[s].map((column, c) => ({ s, c, i: column.indexOf(id) }))).find(({ i }) => i >= 0)!;
        const columns = layout[place.s];
        if (columns[place.c]) columns[place.c].splice(Math.min(place.i, columns[place.c].length), 0, id);
        else columns.push([id]);
    }
    return layout;
}

function columnsOf(columns: TileId[][], sizes: Partial<Record<TileId, Size>>): TileId[][] {
    return columns.map((column) => column.filter((id) => sizes[id])).filter((column) => column.length);
}

function widthOf(columns: TileId[][], sizes: Partial<Record<TileId, Size>>): number {
    return columns.reduce((sum, column) => sum + Math.max(...column.map((id) => sizes[id]!.width)), 0);
}

/**
 * Places the tiles that are shown, those with a size. Where the columns of both corners do not fit side by side,
 * each corner piles its own; where even that does not fit, all of them go to one corner, one over the other.
 */
export function place(layout: TileLayout, sizes: Partial<Record<TileId, Size>>, viewport: number): Placement {
    let shown: Record<Side, TileId[][]> = { left: columnsOf(layout.left, sizes), right: columnsOf(layout.right, sizes) };
    const fits = () => {
        const [left, right] = [widthOf(shown.left, sizes), widthOf(shown.right, sizes)];
        return left + right + (left && right ? GAP : 0) <= viewport;
    };
    if (!fits()) {
        shown = { left: shown.left.length ? [shown.left.flat()] : [], right: shown.right.length ? [shown.right.flat()] : [] };
    }
    if (!fits()) {
        const side: Side = shown.left.flat().length > shown.right.flat().length ? "left" : "right";
        const other: Side = side === "left" ? "right" : "left";
        shown = { [side]: [[...shown[side].flat(), ...shown[other].flat()]], [other]: [] } as Record<Side, TileId[][]>;
    }
    const tiles: Partial<Record<TileId, Placed>> = {};
    const corners = {} as Record<Side, Size>;
    for (const side of ["left", "right"] as Side[]) {
        let x = 0;
        let height = 0;
        for (const column of shown[side]) {
            let y = 0;
            const width = Math.max(...column.map((id) => sizes[id]!.width));
            for (const id of column) {
                const size = sizes[id]!;
                tiles[id] = { side, x, y, width: Math.min(size.width, viewport), height: size.height };
                y += size.height;
            }
            height = Math.max(height, y);
            x += width;
        }
        corners[side] = { width: Math.min(x, viewport), height };
    }
    const reaches = (side: Side) => corners[side].width > (viewport - CENTER_WIDTH) / 2;
    const center = Math.max(...(["left", "right"] as Side[]).filter(reaches).map((side) => corners[side].height + 12), 20);
    return { tiles, corners, notices: noticesOf(corners, viewport), center };
}

/** Between the corners when there is room, otherwise over the lower one */
function noticesOf(corners: Record<Side, Size>, viewport: number): Placement["notices"] {
    const { left, right } = corners;
    if (viewport - left.width - right.width >= NOTICE_WIDTH + 2 * MARGIN) {
        return { left: left.width + MARGIN, bottom: MARGIN, side: "left" };
    }
    const side: Side = left.height <= right.height ? "left" : "right";
    return { left: MARGIN, bottom: corners[side].height + MARGIN, side };
}

/** All the places where a tile could go, each as the whole layout with it there */
export function slots(layout: TileLayout, id: TileId): TileLayout[] {
    const without: TileLayout = {
        left: layout.left.map((column) => column.filter((other) => other !== id)).filter((column) => column.length),
        right: layout.right.map((column) => column.filter((other) => other !== id)).filter((column) => column.length),
    };
    const all: TileLayout[] = [];
    for (const side of ["left", "right"] as Side[]) {
        const columns = without[side];
        // A column of its own, between the others
        for (let c = 0; c <= columns.length; c++) {
            all.push({ ...without, [side]: [...columns.slice(0, c), [id], ...columns.slice(c)] });
        }
        // Over or under a tile of a column
        columns.forEach((column, c) => {
            for (let i = 0; i <= column.length; i++) {
                const changed = [...column.slice(0, i), id, ...column.slice(i)];
                all.push({ ...without, [side]: columns.map((other, j) => j === c ? changed : other) });
            }
        });
    }
    const seen = new Set<string>();
    return all.filter((one) => {
        const key = JSON.stringify(one);
        return !seen.has(key) && seen.add(key);
    });
}

/** The place of a tile closest to a point given from the left edge and up from the bar */
export function closestSlot(layout: TileLayout, id: TileId, sizes: Partial<Record<TileId, Size>>, viewport: number, point: { x: number; y: number }) {
    let best: { layout: TileLayout; placed: Placed; distance: number } | null = null;
    for (const candidate of slots(layout, id)) {
        const placed = place(candidate, sizes, viewport).tiles[id];
        if (!placed) continue;
        const left = placed.side === "left" ? placed.x : viewport - placed.x - placed.width;
        const distance = Math.hypot(left + placed.width / 2 - point.x, placed.y + placed.height / 2 - point.y);
        if (!best || distance < best.distance - 0.5) best = { layout: candidate, placed, distance };
    }
    return best;
}

/** From the left edge of the window */
export function leftOf(placed: Placed, viewport: number): number {
    return placed.side === "left" ? placed.x : viewport - placed.x - placed.width;
}

const KEY = "tileLayout";

/** Of this browser. The corner chosen before the tiles is where they all start. */
export function loadLayout(side: Side = "right", storage: Pick<Storage, "getItem"> = localStorage): TileLayout {
    try {
        return readLayout(JSON.parse(storage.getItem(KEY) ?? "null"), side);
    } catch {
        return defaultLayout(side);
    }
}

export function saveLayout(layout: TileLayout, storage: Pick<Storage, "setItem"> = localStorage): void {
    storage.setItem(KEY, JSON.stringify(layout));
}
