// Strumming guide and patterns (F28).
import { readFileSync } from "node:fs";
import { expect, type Page, test } from "./fixtures.ts";
import { browserLibrary, saveEditor } from "./helpers.ts";

// With this class alphaTab takes Deno for a browser and fails while loading.
delete (globalThis as { Window?: unknown }).Window;
const { strumScore } = await import("./study.ts");

async function importFile(page: Page, name: string, buffer: Buffer) {
    await page.goto("/new-tab");
    await page.locator('input[type="file"]').setInputFiles({ name, buffer, mimeType: "application/octet-stream" });
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await page.getByRole("button", { name: "Add to library", exact: true }).click();
    await page.waitForURL(/\/tab\/[\w-]+$/);
    await page.waitForFunction(() => window.api?.player?.isReadyForPlayback && window.api.boundsLookup?.isFinished);
}

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const guide = (page: Page) => page.getByRole("region", { name: "Strumming guide" });
const fingering = (page: Page) => page.getByRole("region", { name: "Fingering" });
/** In the editor, under its tool */
const editor = (page: Page) => page.getByRole("group", { name: "Strumming patterns", exact: true });

/** The strokes as arrows, in the guide or in the editor */
const row = (page: Page, where = guide) =>
    where(page).locator(".step").evaluateAll((steps) => steps.map((step) => step.classList.contains("down") ? "↓" : step.classList.contains("up") ? "↑" : "·").join(" "));

async function goTo(page: Page, bar: number) {
    await page.evaluate((bar) => window.api.tickPosition = (bar - 1) * 3840, bar);
    await expect(guide(page)).toContainText(`Bar ${bar} ·`);
}

test("CA-R69 strokes of each bar, by track, position and lap", async ({ page }) => {
    await browserLibrary(page);
    await importFile(page, "r.gp", Buffer.from(strumScore()));
    await button(page, "Strumming").click();

    await expect(guide(page)).toContainText("Bar 1 · Guitarra");
    expect(await row(page)).toBe("↑ ↑ ↓ ↑");
    await expect(guide(page)).toContainText("From Guitar Pro (GP), the rest by alternation");
    await expect(guide(page).getByRole("img", { name: "1: up, written in the score" })).toBeVisible();
    await expect(guide(page).getByRole("img", { name: "2: up, by alternation" })).toBeVisible();
    for (const [bar, strokes] of [[2, "↓ ↑ ↓ ↑"], [3, "↓ · ↓ ↑ · ↑ ↓ ↑"], [4, "↓ · ↓ ↑"], [5, Array(4).fill("↓ ↑").join(" ")], [6, Array(8).fill("↓ ↑").join(" ")]] as const) {
        await goTo(page, bar);
        await expect.poll(() => row(page)).toBe(strokes);
    }
    await goTo(page, 3);
    expect(await guide(page).locator(".count").allInnerTexts()).toEqual(["1", "&", "2", "&", "3", "&", "4", "&"]);
    await guide(page).getByLabel("Steps").selectOption("Sixteenths");
    await expect.poll(() => row(page)).toBe("↓ · · · ↓ · ↓ · · · ↓ · ↓ · ↓ ·");
    await guide(page).getByLabel("Steps").selectOption("Steps: automatic");

    // The other track has its own strokes
    await page.locator(".track-selector button").click();
    await page.locator(".list").getByText("Bajo", { exact: true }).click();
    await expect(guide(page)).toContainText("Bar 3 · Bajo");
    await expect.poll(() => row(page)).toBe("↓ · ↓ ·");
    await page.locator(".track-selector button").click();
    await page.locator(".list").getByText("Guitarra", { exact: true }).click();

    // Two bars in a loop at 75 %
    await page.evaluate(() => {
        window.api.playbackRange = { startTick: 0, endTick: 7679 };
        window.api.tickPosition = 0;
    });
    await button(page, "Loop").click();
    await page.locator("#speed").fill("75");
    await page.locator("#speed").press("Enter");
    await expect(guide(page)).toContainText("Bar 1 ·");
    await page.evaluate(() => {
        const seen: string[] = (window as unknown as { seen: string[] }).seen = [];
        const look = () => {
            const root = document.querySelector(".strum-guide")!;
            const step = [...root.querySelectorAll(".step")].findIndex((step) => step.classList.contains("active"));
            const place = `${/Bar (\d+)/.exec(root.textContent!)![1]}.${step + 1}`;
            if (seen.at(-1) !== place) seen.push(place);
            requestAnimationFrame(look);
        };
        look();
    });
    await button(page, "Play").click();
    const lap = ["1.1", "1.2", "1.3", "1.4", "2.1", "2.2", "2.3", "2.4"];
    await expect.poll(() => page.evaluate(() => (window as unknown as { seen: string[] }).seen.length)).toBeGreaterThan(10);
    expect((await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).slice(0, 11)).toEqual([...lap, ...lap.slice(0, 3)]);
});

test("CA-R69 the fingering follows the chord and closes without stopping the music", async ({ page }) => {
    await browserLibrary(page);
    await importFile(page, "r.gp", Buffer.from(strumScore()));
    await button(page, "Strumming").click();
    await goTo(page, 3);
    await button(page, "View fingering").focus();
    await page.keyboard.press("Enter");
    await expect(fingering(page)).toContainText("Diagram of the score");
    await expect(fingering(page).getByRole("img")).toHaveAccessibleName("Frets from the lowest string: muted, 0, 2, 2, 1, 0");
    await expect(guide(page).locator(".step").first()).toBeInViewport();
    await page.keyboard.press("Space");
    await page.keyboard.press("Space");
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await page.keyboard.press("Space");
    await page.waitForFunction(() => window.api.playerState === 1 && window.api.tickPosition > 7680);
    // Left open, it changes with the chord inside the bar
    await expect(fingering(page)).toContainText("Notes of the tab");
    await expect(fingering(page).getByRole("img")).toHaveAccessibleName("Frets from the lowest string: 3, 2, 0, 0, 0, 3");
    await page.keyboard.press("Escape");
    await expect(fingering(page)).toBeHidden();
    expect(await page.evaluate(() => window.api.playerState)).toBe(1);
    await page.keyboard.press("Space");
    // A bar without a chord
    await goTo(page, 2);
    await button(page, "View fingering").click();
    await expect(fingering(page)).toContainText("Notes of the tab");
});

test("CA-R70 patterns are kept, shared, edited and taken away", async ({ page, browser }) => {
    // Two browsers, each going to the editor and back
    test.setTimeout(60_000);
    await browserLibrary(page);
    const original = Buffer.from(strumScore());
    await importFile(page, "r.gp", original);
    await button(page, "Strumming").click();
    await button(page, "Patterns…").click();
    const dialog = editor(page);

    await dialog.getByLabel("New pattern").fill("Sin asignar");
    await dialog.getByRole("button", { name: "Empty", exact: true }).click();
    await dialog.getByLabel("New pattern").fill("Simple");
    await dialog.getByRole("button", { name: "Extract from bar 1" }).click();
    expect(await row(page, editor)).toBe("↑ ↑ ↓ ↑");
    // Up becomes nothing
    await dialog.getByRole("button", { name: /^2: up/ }).click();
    await expect.poll(() => row(page, editor)).toBe("↑ · ↓ ↑");
    await dialog.getByLabel("Bars", { exact: true }).fill("1-9");
    await dialog.getByRole("button", { name: "Use in these bars" }).click();
    await expect(dialog.getByRole("alert")).toContainText("Write bars from 1 to 6");
    await dialog.getByLabel("Bars", { exact: true }).fill("1, 2");
    await dialog.getByRole("button", { name: "Use in these bars" }).click();
    await expect(dialog.getByRole("alert")).toBeHidden();
    await expect(dialog.locator("li", { hasText: "Simple" })).toContainText("Bars 1, 2");
    await dialog.getByLabel("New pattern").fill("Pulsos");
    await dialog.getByRole("button", { name: "From the beats" }).click();
    expect(await row(page, editor)).toBe("↓ ↑ ↓ ↑");
    await dialog.getByLabel("Bars", { exact: true }).fill("2");
    await dialog.getByRole("button", { name: "Use in these bars" }).click();
    await expect(dialog.locator("li", { hasText: "Simple" })).toContainText("Bars 1");
    await saveEditor(page);
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect.poll(() => row(page)).toBe("↑ · ↓ ↑");
    await expect(guide(page)).toContainText("Pattern “Simple”");

    await page.getByRole("button", { name: "Export", exact: true }).click();
    const download = page.waitForEvent("download");
    await page.getByRole("dialog", { name: "Export" }).getByRole("button", { name: "Save project" }).click();
    const gpc = readFileSync(await (await download).path());

    const context = await browser.newContext({ baseURL: new URL(page.url()).origin });
    const other = await context.newPage();
    await browserLibrary(other);
    await importFile(other, "r.gpc", gpc);
    await button(other, "Strumming").click();
    await expect.poll(() => row(other)).toBe("↑ · ↓ ↑");
    await goTo(other, 2);
    await expect(guide(other)).toContainText("Pattern “Pulsos”");
    await button(other, "Patterns…").click();
    await expect(editor(other).locator("li")).toHaveCount(3);
    await expect(editor(other).locator("li", { hasText: "Sin asignar" })).toContainText("Not used in this track");
    await button(other, "Pulsos").click();
    await button(other, "Stop using it in bar 2").click();
    // The guide is seen out of the editor
    await saveEditor(other);
    await editor(other).getByRole("button", { name: "Close" }).click();
    await goTo(other, 2);
    await expect(guide(other)).toContainText("By alternation");
    await goTo(other, 1);
    await expect(guide(other)).toContainText("Pattern “Simple”");
    await button(other, "Patterns…").click();
    await expect(editor(other).locator("li")).toHaveCount(3);
    await context.close();
});

test("the strumming guide and its chord are tiles that are dragged to a corner, and they stay there", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await browserLibrary(page);
    await importFile(page, "r.gp", Buffer.from(strumScore()));
    await button(page, "Strumming").click();
    await goTo(page, 3);
    await button(page, "View fingering").click();
    const tile = (name: string) => page.locator(`.dock-tile[data-tile="${name}"]`);
    const bar = (await page.locator(".toolbar").boundingBox())!;
    // The chord is a tile of its own beside the guide, both on the bar
    const strum = (await tile("strum").boundingBox())!;
    const chord = (await tile("chord").boundingBox())!;
    expect(Math.round(strum.x + strum.width)).toBe(1280);
    expect(chord.x + chord.width).toBeLessThanOrEqual(strum.x + 1);
    for (const box of [strum, chord]) expect(Math.abs(box.y + box.height - bar.y)).toBeLessThanOrEqual(1);

    // Carried to the lower left corner, a box shows where it falls
    const grip = (await button(page, "Move the chord").boundingBox())!;
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(300, bar.y - 150, { steps: 8 });
    await page.mouse.move(120, bar.y - 80, { steps: 8 });
    const ghost = (await page.locator(".ghost").boundingBox())!;
    expect(Math.round(ghost.x)).toBe(0);
    expect(Math.abs(ghost.y + ghost.height - bar.y)).toBeLessThanOrEqual(1);
    await page.mouse.up();
    await expect(page.locator(".ghost")).toHaveCount(0);
    await expect.poll(async () => Math.round((await tile("chord").boundingBox())!.x)).toBe(0);
    // The guide keeps its corner
    expect(Math.round(strum.x)).toBe(Math.round((await tile("strum").boundingBox())!.x));

    // With the keys its column goes to the other corner too
    await button(page, "Move the strumming guide").focus();
    await page.keyboard.press("ArrowLeft");
    await expect.poll(async () => Math.round((await tile("strum").boundingBox())!.x)).toBe(Math.round((await tile("chord").boundingBox())!.width));
    expect(await page.evaluate(() => window.api.tickPosition)).toBeGreaterThanOrEqual(2 * 3840);

    // The next time it is where it was left
    const saved = await page.evaluate(() => localStorage.getItem("tileLayout"));
    await page.reload();
    await page.waitForFunction(() => window.api?.player?.isReadyForPlayback);
    expect(await page.evaluate(() => localStorage.getItem("tileLayout"))).toBe(saved);
    expect(JSON.parse(saved!).left.flat()).toEqual(expect.arrayContaining(["chord", "strum"]));
});
