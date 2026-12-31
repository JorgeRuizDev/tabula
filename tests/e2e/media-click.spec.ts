// Metronome over a recording: R15 and R39 of specs/05 with score A and an audio file of 20 s.
import { expect, type Page, test } from "./fixtures.ts";
import { clicks, editStoredSong, findTabId, gaps, logClicks, openTab, playerState, readStoredScore, seedLibrary, selectBars, setStoredMedia, setStoredSync, waitForAudioReady } from "./helpers.ts";

const TIMING = { tag: "@timing" };
const AUDIO = "patio.ogg";
// Bar 1 at 0 s, bar 5 at 8 s and the end at 12 s, as written
const MARKS = { syncMethod: "advanced", simpleSync: 0, advancedSync: "\\sync 0 0 0\n\\sync 4 0 8000\n\\sync 5 0 12000 1", route: "0-3:3840:4/4,4-5:2880:3/4" };

const metronome = (page: Page) => page.getByRole("button", { name: "Metronome", exact: true });

/** Tests share the tab, so each one sets the marks it needs. */
async function openRecorded(page: Page, sync: object = MARKS) {
    await logClicks(page);
    await seedLibrary(page);
    const id = findTabId("Patio grabado");
    await setStoredSync(page, id, { filename: AUDIO }, sync);
    await openTab(page, `audio-${AUDIO}`, id);
    await waitForAudioReady(page);
    return id;
}

test("CA-R15 R39 four clicks at 500 ms in bar 4 and three at 667 in bar 5, with the recording", TIMING, async ({ page }) => {
    await openRecorded(page);
    await metronome(page).click();
    await expect(metronome(page)).toHaveAttribute("aria-pressed", "true");
    await selectBars(page, 3, 4);
    await page.getByRole("button", { name: "Return to the start", exact: true }).click();
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await page.waitForFunction(() => window.clicks.filter((c) => !c.cancelled).length >= 7);
    await page.waitForTimeout(1000);
    const list = await clicks(page);
    console.log("Gaps:", gaps(list).map(Math.round));
    expect(list.map((c) => c.accent)).toEqual([true, false, false, false, true, false, false]);
    // The first one waits for the recording to be moving
    const [first, ...others] = gaps(list);
    expect(Math.abs(first - 500)).toBeLessThan(80);
    others.forEach((gap, i) => expect(Math.abs(gap - (i < 3 ? 500 : 666.7))).toBeLessThan(35));
});

test("CA-R15 with the lead-in only, the clicks stop when the recording starts", TIMING, async ({ page }) => {
    await openRecorded(page);
    await page.getByRole("button", { name: "Count in", exact: true }).click();
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect.poll(() => playerState(page)).toBe(1);
    await page.waitForTimeout(1500);
    expect((await clicks(page)).length).toBe(4);
    expect(await page.evaluate(() => document.querySelector("audio")!.currentTime)).toBeGreaterThan(1);
});

test("CA-R39 bar 5 is at 8 s", async ({ page }) => {
    await openRecorded(page);
    await page.getByRole("button", { name: "Salida", exact: true }).click();
    await expect.poll(() => page.evaluate(() => document.querySelector("audio")!.currentTime)).toBeCloseTo(8, 1);
});

test("R39 the metronome says what is missing without enough marks or without confirming them", async ({ page }) => {
    for (
        const [sync, text] of [
            [{ syncMethod: "simple", simpleSync: 0, advancedSync: "" }, "at least two sync marks"],
            [{ ...MARKS, route: undefined }, "confirm them to use the metronome"],
        ] as const
    ) {
        await openRecorded(page, sync);
        await expect(metronome(page)).toHaveAttribute("aria-disabled", "true");
        await metronome(page).click({ force: true });
        await expect(page.locator(".vue-notification").last()).toContainText(text);
        await page.context().clearCookies();
    }
});

test("CA-R39 a bar inserted before bar 5 is pointed out and stops the metronome", async ({ page }) => {
    const id = await openRecorded(page);
    const longer = await readStoredScore(page, findTabId("Patio con un compás más"));
    // The score is replaced by one with a bar more, as when its file is replaced
    await editStoredSong(page, id, () => {}, undefined, longer);
    {
        await openTab(page, `audio-${AUDIO}`, id);
        await expect(metronome(page)).toHaveAttribute("aria-description", /changed around bar 5/);
        await page.locator(".audio-selector .button").click();
        await page.getByRole("button", { name: "Sync marks…" }).click();
        await expect(page.getByRole("dialog", { name: "Sync marks" })).toContainText("changed around bar 5");
        await expect(page.locator(".sync-editor .affected")).toHaveCount(2);
    }
});

test("CA-R39 without the audio file the score stays and the synthesizer is offered", async ({ page }, testInfo) => {
    testInfo.annotations.push({ type: "expect-errors" });
    await seedLibrary(page);
    await setStoredMedia(page, findTabId("Patio grabado"), AUDIO, new TextEncoder().encode("not a recording"));
    await openTab(page, `audio-${AUDIO}`, findTabId("Patio grabado"));
    const alert = page.getByRole("alert").filter({ hasText: "cannot be opened" });
    await expect(alert).toBeVisible();
    await page.getByRole("button", { name: "Play", exact: true }).click();
    expect(await playerState(page)).toBe(0);
    await alert.getByRole("button", { name: "Use Synth" }).click();
    await expect(alert).toHaveCount(0);
    await page.waitForFunction(() => window.api.player?.isReadyForPlayback);
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect.poll(() => playerState(page)).toBe(1);
});
