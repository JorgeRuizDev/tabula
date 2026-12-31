// The keys of the player: space, the arrows and S.
import { expect, test } from "./fixtures.ts";
import { currentBarIndex, openTab, playerState, selectBars, tickPosition } from "./helpers.ts";

test.describe("keys of the player", () => {
    test.beforeEach(async ({ page }) => {
        await openTab(page, "synth");
    });

    test("space toggles play/pause", async ({ page }) => {
        for (const state of [1, 0]) {
            await page.keyboard.press("Space");
            await expect.poll(() => playerState(page)).toBe(state);
        }
    });

    test("arrow keys move the cursor bar by bar", async ({ page }) => {
        const last = await page.evaluate(() => window.api.score!.masterBars.length - 1);
        const from = await currentBarIndex(page);
        await page.keyboard.press("ArrowRight");
        await expect.poll(() => currentBarIndex(page)).toBe(Math.min(from + 1, last));
        await page.keyboard.press("ArrowLeft");
        await expect.poll(() => currentBarIndex(page)).toBe(from);
    });

    test("arrow left stays on the first bar", async ({ page }) => {
        await page.evaluate(() => (window.api.tickPosition = 0));
        await page.keyboard.press("ArrowLeft");
        const bar = () => currentBarIndex(page);
        await expect.poll(bar).toBe(0);
    });

    test("arrow up plays from the highlighted range", async ({ page }) => {
        const loop = await selectBars(page, 1, 3);
        await page.keyboard.press("ArrowUp");
        await expect.poll(() => playerState(page)).toBe(1);
        await expect.poll(() => tickPosition(page)).toBeGreaterThanOrEqual(loop.startTick);
    });

    test("key s plays from the first bar containing notes", async ({ page }) => {
        await page.keyboard.press("KeyS");
        await expect.poll(() => playerState(page)).toBe(1);
    });
});
