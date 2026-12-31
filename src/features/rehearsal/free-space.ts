const MARGIN = 8;

/**
 * Where something this wide fits over the bar: between the tiles of both corners, never over them (N13).
 * Without room between them, `lift` is what it has to go up.
 */
export function freeSpace(width: number): { min: number; max: number; lift: number } {
    const viewport = document.documentElement.clientWidth;
    const tiles = [...document.querySelectorAll<HTMLElement>(".tile-dock:not(.static) .dock-tile")].map((tile) => ({ side: tile.dataset.side, box: tile.getBoundingClientRect() }))
        .filter(({ box }) => box.width && box.height);
    if (!tiles.length) return { min: MARGIN, max: viewport - MARGIN, lift: 0 };
    const left = tiles.filter(({ side }) => side === "left").map(({ box }) => box);
    const right = tiles.filter(({ side }) => side === "right").map(({ box }) => box);
    const min = Math.max(0, ...left.map((box) => box.right)) + MARGIN;
    const max = Math.min(viewport, ...right.map((box) => box.left)) - MARGIN;
    if (max - min >= width) return { min, max, lift: 0 };
    const bar = Math.max(...tiles.map(({ box }) => box.bottom));
    const top = Math.min(...tiles.map(({ box }) => box.top));
    return { min: MARGIN, max: viewport - MARGIN, lift: bar - top + MARGIN };
}
