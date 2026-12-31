// Going from any source to any other keeps the loop, and the cursor inside it.
import { expect, type Page, test } from "./fixtures.ts";
import { AUDIO_FILENAME, AUDIO_FILENAME2, findTabId, openTab, playbackRange, selectBars, tickPosition, waitForAudioReady } from "./helpers.ts";

/** The sources of the demo song: how the address chooses each one, and its name in the menu */
const SOURCES = [
    { key: "synth", param: "synth", name: "Synth" },
    { key: "audio", param: `audio-${AUDIO_FILENAME}`, name: AUDIO_FILENAME },
    { key: "audio2", param: `audio-${AUDIO_FILENAME2}`, name: AUDIO_FILENAME2 },
    { key: "none", param: "none", name: "No Audio (Mute)" },
];

/** The rows of the menu, without the Rust synthesizer, whose name also says Synth */
const item = (page: Page, name: string) => page.locator(".audio-list .audio.item", { hasText: name, hasNotText: "Synth · Rust" });

async function switchTo(page: Page, name: string) {
    await page.click(".audio-selector .button");
    await item(page, name).click();
    await page.click(".audio-selector .button");
    await expect(item(page, name)).toHaveClass(/active/);
    await page.click(".audio-selector .button");
}

async function expectLoopKept(page: Page, loop: { startTick: number; endTick: number }) {
    // A new kind of player has no loop until it is ready and gets it back
    await expect.poll(() => playbackRange(page)).toEqual(loop);
    await expect.poll(() => tickPosition(page)).toBeGreaterThanOrEqual(loop.startTick);
    await expect.poll(() => tickPosition(page)).toBeLessThan(loop.endTick);
}

for (const from of SOURCES) {
    for (const to of SOURCES.filter(({ key }) => key !== from.key)) {
        test(`switching ${from.key} -> ${to.key} keeps the highlighted range and cursor`, async ({ page }) => {
            await openTab(page, from.param);
            if (from.key.startsWith("audio")) await waitForAudioReady(page);
            const loop = await selectBars(page, 5, 6);
            await switchTo(page, to.name);
            await expectLoopKept(page, loop);
        });
    }
}

test.describe("the backing track of the score", () => {
    // It lasts about 8.5 s: a loop further on would start after its end
    const EARLY_BARS = [1, 2] as const;

    test("synth -> backing track keeps the highlighted range and cursor", async ({ page }) => {
        await openTab(page, "synth", findTabId("Backing Track Test"));
        const loop = await selectBars(page, ...EARLY_BARS);
        await switchTo(page, "Embedded Backing Track");
        await expectLoopKept(page, loop);
    });

    test("backing track -> synth keeps the highlighted range and cursor", async ({ page }) => {
        await openTab(page, "backingTrack", findTabId("Backing Track Test"));
        const loop = await selectBars(page, ...EARLY_BARS);
        await switchTo(page, "Synth");
        await expectLoopKept(page, loop);
    });
});
