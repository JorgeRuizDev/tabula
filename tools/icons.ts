/**
 * Draws the PNG icons of the app from its SVGs, with the browser of the e2e tests.
 * Usage: deno run -A tools/icons.ts
 */
import { chromium } from "@playwright/test";

const ICONS = new URL("../public/icons/", import.meta.url);
/** File, the SVG it comes from, and its side in pixels */
const PNGS: [string, string, number][] = [
    ["icon-192.png", "icon.svg", 192],
    ["icon-512.png", "icon.svg", 512],
    ["maskable-512.png", "maskable.svg", 512],
    // iOS rounds the corners itself
    ["apple-touch-icon.png", "maskable.svg", 180],
];

/** An .ico with one 32 px PNG inside, which every browser reads */
function ico(png: Uint8Array): Uint8Array {
    const head = new DataView(new ArrayBuffer(22));
    head.setUint16(2, 1, true); // icon
    head.setUint16(4, 1, true); // one image
    head.setUint8(6, 32);
    head.setUint8(7, 32);
    head.setUint16(10, 1, true); // planes
    head.setUint16(12, 32, true); // bits per pixel
    head.setUint32(14, png.length, true);
    head.setUint32(18, 22, true); // where it starts
    const file = new Uint8Array(22 + png.length);
    file.set(new Uint8Array(head.buffer));
    file.set(png, 22);
    return file;
}

const browser = await chromium.launch();
try {
    const page = await browser.newPage();
    for (const [png, svg, size] of PNGS) {
        const source = await Deno.readTextFile(new URL(svg, ICONS));
        await page.setViewportSize({ width: size, height: size });
        await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${source}`);
        await Deno.writeFile(new URL(png, ICONS), await page.screenshot({ omitBackground: true }));
        console.log(`${png} (${size} px)`);
    }
    await page.setViewportSize({ width: 32, height: 32 });
    await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:32px;height:32px}</style>${await Deno.readTextFile(new URL("favicon.svg", ICONS))}`);
    await Deno.writeFile(new URL("../favicon.ico", ICONS), ico(await page.screenshot({ omitBackground: true })));
    console.log("favicon.ico (32 px)");
} finally {
    await browser.close();
}
