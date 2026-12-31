/// <reference lib="dom" />
/**
 * Behind the neck of Beginner mode (R78): dark silk with soft folds and one band of the colors of the app.
 * Painted once per size, at a quarter of it, and stretched: the blur is part of the look.
 */

export interface SilkColors {
    /** The dark of the folds */
    base: string;
    /** The band, from its top to its bottom */
    light: string;
    warm: string;
    cool: string;
    /** The shine on the folds: the ink, dark on a light page */
    sheen: string;
    /** On a light page the band is softer and the edges are not darker */
    isLight: boolean;
}

const STEP = 4;

type Rgb = [number, number, number];

function rgbOf(color: string): Rgb {
    const hex = color.trim().replace("#", "");
    const full = hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex.slice(0, 6);
    const value = Number.parseInt(full, 16);
    return Number.isNaN(value) ? [0, 0, 0] : [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

export function paintSilk(canvas: HTMLCanvasElement, width: number, height: number, colors: SilkColors) {
    const w = Math.max(1, Math.ceil(width / STEP));
    const h = Math.max(1, Math.ceil(height / STEP));
    const small = document.createElement("canvas");
    small.width = w;
    small.height = h;
    const image = small.getContext("2d")!.createImageData(w, h);
    const base = rgbOf(colors.base);
    const sheen = rgbOf(colors.sheen);
    const [light, warm, cool] = [colors.light, colors.warm, colors.cool].map(rgbOf);
    for (let sy = 0; sy < h; sy++) {
        const ny = sy / h;
        for (let sx = 0; sx < w; sx++) {
            const nx = sx / w;
            // The folds: waves bent by other waves
            const fold = Math.sin(nx * 7 + 2.2 * Math.sin(ny * 5 + nx * 3) + 1.3 * Math.sin(nx * 2.5 - ny * 4));
            const shine = Math.pow(0.5 + 0.5 * fold, 3);
            // The band only crosses the corner at the bottom right, and waves with the cloth
            const center = 1.42 - nx * 0.68 + 0.05 * Math.sin(nx * 9 + fold);
            const across = (ny - center) / 0.22;
            const inBand = Math.exp(-across * across);
            const t = clamp01((across + 1.4) / 2.8);
            const strong = t < 0.5 ? mix(light, warm, t * 2) : mix(warm, cool, (t - 0.5) * 2);
            const band = colors.isLight ? mix(strong, base, 0.45) : strong;
            const cloth = mix(base, sheen, shine * (colors.isLight ? 0.06 : 0.16));
            const lit = mix(mix(base, band, 0.78 + 0.22 * shine), sheen, shine * (colors.isLight ? 0.04 : 0.12));
            // Darker at the edges, as in a photograph
            const edge = colors.isLight ? 1 : 1 - 0.35 * Math.pow(Math.abs(nx - 0.5) * 2, 3);
            const [r, g, b] = mix(cloth, lit, inBand * 0.95).map((value) => value * edge);
            const i = (sy * w + sx) * 4;
            image.data[i] = r;
            image.data[i + 1] = g;
            image.data[i + 2] = b;
            image.data[i + 3] = 255;
        }
    }
    small.getContext("2d")!.putImageData(image, 0, 0);
    const ratio = devicePixelRatio || 1;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const context = canvas.getContext("2d")!;
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(small, 0, 0, canvas.width, canvas.height);
}
