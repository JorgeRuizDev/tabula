// How a recording follows the score: the offset of a simple sync, which the settings may hide, and the
// marks of an advanced sync, which nothing else may replace.
import { expect, test } from "./fixtures.ts";
import { AUDIO_FILENAME, AUDIO_FILENAME2, openTab } from "./helpers.ts";

/** e2e-silence-2.ogg has a simple sync: the player shows its offset */
const SIMPLE_SYNC = `audio-${AUDIO_FILENAME2}`;

test.describe("the offset of a simple sync", () => {
    test("the player shows it, at 0, unless the settings hide it", async ({ page }) => {
        await openTab(page, SIMPLE_SYNC);
        const offset = page.locator(".sync-offset");
        await expect(offset).toBeVisible();
        await expect(offset).toContainText("Sync Offset");
        await expect(offset.locator("input")).toHaveValue("0");
    });

    test("the settings hide it, and keep that", async ({ page }) => {
        await page.goto("/settings");
        const control = page.locator("#showSyncOffset");
        await expect(control).toHaveValue("true");
        await control.selectOption("false");
        await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("userSetting") ?? "{}").showSyncOffset)).toBe(false);
        await openTab(page, SIMPLE_SYNC);
        await expect(page.locator(".sync-offset")).toHaveCount(0);
    });
});

test("the marks of an advanced sync stay once the recording is chosen", async ({ page }) => {
    // The demo song syncs e2e-silence.ogg at bars 0, 28 (1'10) and 93 (4'32)
    await openTab(page, `audio-${AUDIO_FILENAME}`);
    // What the page does after loading the recording must not bring a simple sync over them
    await page.waitForTimeout(2000);
    const marks = await page.evaluate(() => window.api.score!.exportFlatSyncPoints());
    expect(marks).toContainEqual(expect.objectContaining({ barIndex: 28, millisecondOffset: 70_000 }));
});
