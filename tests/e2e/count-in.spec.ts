// The count-in before a recording: the audio waits for it, also after a jump on the score while playing.
import { expect, type Page, test } from "./fixtures.ts";
import { AUDIO_FILENAME, beatPosition, openTab } from "./helpers.ts";

/** Whether the <audio> of the page sounds, or null without one */
const isSounding = (page: Page) => page.evaluate(() => (document.querySelector("audio") ? !document.querySelector("audio")!.paused : null));

/** One bar of the first tempo and time signature, as long as the count-in */
const barMs = (page: Page) =>
    page.evaluate(() => {
        const first = window.api.score!.masterBars[0];
        const bpm = first.tempoAutomations?.[0]?.value ?? 120;
        return Math.round((first.timeSignatureNumerator ?? 4) * 60_000 / bpm);
    });

/** How long until the recording sounds, in ms */
async function waitUntilSounding(page: Page, countIn: number): Promise<number> {
    const from = Date.now();
    await expect.poll(() => isSounding(page), { timeout: countIn + 8000 }).toBe(true);
    return Date.now() - from;
}

async function openWithCountIn(page: Page): Promise<number> {
    await openTab(page, `audio-${AUDIO_FILENAME}`);
    await expect.poll(() => isSounding(page)).toBe(false);
    const button = page.getByRole("button", { name: "Count in", exact: true });
    await button.click();
    await expect(button).toHaveClass(/active/);
    return barMs(page);
}

test.describe("the count-in", () => {
    // The media clock of WebKit drifts under load
    test.describe.configure({ retries: 5 });

    test("the recording starts when the count-in ends", async ({ page }) => {
        const countIn = await openWithCountIn(page);
        await page.getByRole("button", { name: "Play" }).click();
        const waited = await waitUntilSounding(page, countIn);
        expect(waited).toBeGreaterThanOrEqual(countIn - 500);
        expect(waited).toBeLessThanOrEqual(countIn + 2000);
    });

    test("re-runs the count-in when seeking by clicking the score while playing", async ({ page }) => {
        const countIn = await openWithCountIn(page);
        await page.getByRole("button", { name: "Play" }).click();
        await waitUntilSounding(page, countIn);

        const secondBar = await beatPosition(page, 1, 0);
        const from = Date.now();
        await page.mouse.click(secondBar.x, secondBar.y);
        // The recording stops for the count-in, and comes back after it
        await expect.poll(() => isSounding(page), { timeout: Math.max(1000, countIn) }).toBe(false);
        await expect.poll(() => isSounding(page), { timeout: countIn + 8000 }).toBe(true);
        const waited = Date.now() - from;
        expect(waited).toBeGreaterThanOrEqual(countIn - 500);
        expect(waited).toBeLessThanOrEqual(countIn + 2000);
    });
});
