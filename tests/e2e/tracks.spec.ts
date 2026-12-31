// The tracks of the player: which one is shown, solo, mute and volume, and several at once (CA-R19).
import { expect, type Page, test } from "./fixtures.ts";
import { findTabId, openTab, playbackRange, selectBars } from "./helpers.ts";

/** Opens the list of tracks of the player */
async function openTracks(page: Page) {
    await page.click(".track-selector .button");
    return page.locator(".track-list .track");
}

test.describe("the list of tracks", () => {
    test.beforeEach(async ({ page }) => {
        await openTab(page, "synth");
    });

    test("track list opens, lists the tracks and closes", async ({ page }) => {
        const rows = await openTracks(page);
        const list = page.locator(".track-list");
        await expect(list).toBeVisible();
        // All the instruments first, the four tracks, and the guide of cues last
        await expect(rows).toHaveCount(6);
        const names = await rows.locator(".name").allTextContents();
        expect([names[0], names.at(-1)]).toEqual(["All instruments", "Guide of cues"]);
        expect(names.filter((name) => !name.trim())).toEqual([]);
        // A click elsewhere closes it
        await page.mouse.click(5, 400);
        await expect(list).toBeHidden();
    });

    test("switching track updates the selected track", async ({ page }) => {
        const rows = await openTracks(page);
        await rows.locator(".name").nth(2).click();
        await page.click(".track-selector .button");
        await expect(rows.nth(1)).not.toHaveClass(/active/);
        await expect(rows.nth(2)).toHaveClass(/active/);
    });

    test("solo silences the other tracks and can be undone", async ({ page }) => {
        const solo = (await openTracks(page)).locator(".solo").first();
        const silenced = page.getByText("Another track is solo");
        await solo.click();
        await expect(solo).toHaveClass(/active/);
        // The others say why they are silent, and are not muted for that
        await expect(silenced).toHaveCount(3);
        await expect(page.locator(".track-list .mute.active")).toHaveCount(0);
        await solo.click();
        await expect(solo).not.toHaveClass(/active/);
        await expect(silenced).toHaveCount(0);
    });

    test("mute toggles the track and can be undone", async ({ page }) => {
        const mute = (await openTracks(page)).locator(".mute").first();
        await mute.click();
        await expect(mute).toHaveClass(/active/);
        await mute.click();
        await expect(mute).not.toHaveClass(/active/);
    });

    test("track volume input is accepted", async ({ page }) => {
        const volume = (await openTracks(page)).locator("input[type=number]").first();
        await volume.fill("60");
        await volume.press("Tab");
        await expect(volume).toHaveValue("60");
    });

    test("switching track keeps the highlighted range", async ({ page }) => {
        const loop = await selectBars(page, 1, 3);
        const handle = page.locator(".loop-edge-from");
        await expect(handle).toBeVisible();
        const rows = await openTracks(page);
        await rows.locator(".name").nth(2).click();
        await expect(page.locator(".track-selector .button")).toContainText(await page.evaluate(() => window.api.score!.tracks[1].name));
        expect(await playbackRange(page)).toEqual(loop);
        await expect(handle).toBeVisible();
    });

    test("switching to the drums track while playing keeps the position", async ({ page }) => {
        // The drums play with program 0, and showing them draws the score again from the start
        const drums = await page.evaluate(() => window.api.score!.tracks.findIndex(({ playbackInfo }) => playbackInfo.program === 0));
        expect(drums).toBeGreaterThan(-1);
        await page.evaluate(() => {
            window.firstApi = window.api;
            window.states = [];
            window.api.playerStateChanged.on(({ state }) => window.states.push(state));
            // alphaTab tells a new listener the state it is in: only what comes next counts
            window.states = [];
            window.api.tickPosition = window.api.score!.masterBars[2].start;
        });
        await page.keyboard.press("Space");
        await expect.poll(() => page.evaluate(() => window.api.tickPosition > window.api.score!.masterBars[2].start + 500)).toBe(true);
        const before = await page.evaluate(() => window.api.tickPosition);

        for (const index of [drums, 0]) {
            const rows = await openTracks(page);
            await rows.locator(".name").nth(index + 1).click();
            await expect.poll(() => page.evaluate(() => window.api.tracks[0].index)).toBe(index);
            await expect.poll(() => page.evaluate(() => window.api.boundsLookup?.isFinished === true)).toBe(true);
        }
        // Still playing, further on, with the same player and without a pause
        expect(await page.evaluate(() => window.api.tickPosition)).toBeGreaterThan(before);
        expect(await page.evaluate(() => [window.api === window.firstApi, window.states])).toEqual([true, [1]]);
    });
});

test("the name of a track: its long name, else its short name, else its instrument", async ({ page }) => {
    await openTab(page, "synth", findTabId("Backing Track Test"));
    const rows = await openTracks(page);
    // Without the row of all the instruments and that of the guide of cues
    const names = (await rows.locator(".name").allTextContents()).map((name) => name.trim()).slice(1, -1);
    expect(names).toEqual(["Clean Guitar", "el.guit.", "Electric Guitar (clean)"]);
});

test("CA-R19 several tracks share the position, and showing them does not change what is heard", async ({ page }) => {
    await openTab(page, "synth", findTabId("Estudio multipista"));
    await page.locator(".track-selector .button").click();
    const row = (name: string) => page.locator(".track-list").getByRole("group", { name, exact: true });
    const shown = () => page.evaluate(() => window.api.tracks.map((track) => track.name.trim()));
    await page.getByRole("switch", { name: "Multitrack" }).click();
    expect(await shown()).toEqual(["Limpia"]);
    // Anywhere on the row
    await row("Bajo").locator("small").click();
    await expect(row("Bajo")).toHaveClass(/active/);
    await expect.poll(shown).toEqual(["Limpia", "Bajo"]);

    // The bass is seen and not heard, and the guitar is heard and not seen
    await row("Bajo").getByRole("button", { name: "Mute" }).click();
    await row("Limpia").locator(".name").click();
    await expect.poll(shown).toEqual(["Bajo"]);
    await expect(row("Limpia")).not.toHaveClass(/active/);
    await expect(row("Limpia").getByRole("button", { name: "Mute" })).toHaveAttribute("aria-pressed", "false");
    await expect(row("Bajo").getByRole("button", { name: "Mute" })).toHaveAttribute("aria-pressed", "true");
    // The last one stays
    await row("Bajo").locator(".name").click();
    expect(await shown()).toEqual(["Bajo"]);

    await row("Limpia").locator(".name").click();
    await row("Batería").locator(".name").click();
    await expect.poll(shown).toEqual(["Bajo", "Limpia", "Batería"]);
    await page.waitForFunction(() => window.api.boundsLookup?.isFinished);
    await page.evaluate(() => window.api.tickPosition = 4 * 3840 + 2 * 960);
    // The same place for all of them, under a single cursor
    const places = await page.evaluate(() => {
        const bar = window.api.boundsLookup!.findMasterBarByIndex(4)!;
        return bar.bars.map(({ beats }) => Math.round(beats[2].onNotesX));
    });
    expect(places.length).toBe(3);
    expect(Math.max(...places) - Math.min(...places)).toBeLessThanOrEqual(1);
    await expect(row("Bajo").getByRole("button", { name: "Mute" })).toHaveAttribute("aria-pressed", "true");

    await page.reload();
    await page.waitForFunction(() => window.api?.boundsLookup?.isFinished);
    expect(await shown()).toEqual(["Bajo", "Limpia", "Batería"]);
});
