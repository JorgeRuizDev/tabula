// Beginner mode (R78): the neck instead of the tab, with the controls of the rehearsal.
import { expect, type Page, test } from "./fixtures.ts";
import { browserLibrary, tickPosition } from "./helpers.ts";

// With this class alphaTab takes Deno for a browser and fails while loading.
delete (globalThis as { Window?: unknown }).Window;
const { chordScore } = await import("./study.ts");

const ready = (page: Page) => page.waitForFunction(() => window.api?.player?.isReadyForPlayback && window.api.boundsLookup?.isFinished);
const view = (page: Page) => page.getByRole("region", { name: "Beginner mode" });

async function importFile(page: Page, data: Uint8Array) {
    await page.goto("/new-tab");
    await page.locator('input[type="file"]').setInputFiles({ name: "b.gp", buffer: Buffer.from(data), mimeType: "application/octet-stream" });
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await page.getByRole("button", { name: "Add to library", exact: true }).click();
    await page.waitForURL(/\/tab\/[\w-]+$/);
    await ready(page);
}

test("CA-R78 the neck covers the tab, follows the music and is kept with the song", async ({ page }) => {
    await browserLibrary(page);
    await importFile(page, chordScore());
    const toggle = page.getByRole("button", { name: "Beginner", exact: true });
    await toggle.click();

    await expect(view(page)).toBeVisible();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect(view(page).locator("canvas")).toHaveCount(2);
    await expect(view(page).locator("canvas").last()).toBeVisible();
    await expect(page.locator(".score-area")).toHaveCSS("visibility", "hidden");
    await expect(view(page)).toContainText("Bar 1");

    // The controls of the bar go on working under it
    await page.keyboard.press("l");
    await expect(page.getByRole("button", { name: "Loop", exact: true })).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("l");
    await page.keyboard.press("Space");
    await expect.poll(() => tickPosition(page)).toBeGreaterThan(0);
    await page.keyboard.press("Space");

    await page.reload();
    await ready(page);
    await expect(view(page)).toBeVisible();

    await view(page).getByRole("button", { name: "Back to the tab" }).click();
    await expect(view(page)).toBeHidden();
    // And the key B, in and out
    await page.keyboard.press("b");
    await expect(view(page)).toBeVisible();
    await page.keyboard.press("b");
    await expect(view(page)).toBeHidden();
    await expect(page.locator(".score-area")).toHaveCSS("visibility", "visible");
});
