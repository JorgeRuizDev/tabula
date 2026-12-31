// The loop chosen on the score (R13): its handles, its cross, and what clicks and drags do to it.
import { expect, type Page, test } from "./fixtures.ts";
import { AUDIO_FILENAME, beatPosition, openTab, playbackRange, selectBars } from "./helpers.ts";

const handles = (page: Page) => ({
    start: page.locator(".loop-edge-from"),
    end: page.locator(".loop-edge-to"),
    cross: page.locator(".loop-cross"),
});

const cursor = (page: Page) => page.evaluate(() => window.api.tickPosition ?? 0);

/** The first tick of the first note of a bar, from 0 */
const noteTick = (page: Page, bar: number) => page.evaluate((index) => window.api.score!.tracks[0].staves[0].bars[index].voices[0].beats[0].absolutePlaybackStart, bar);

/** Grabs a handle and lets it go over the first note of a bar */
async function dragHandle(page: Page, handle: "start" | "end", toBar: number) {
    const box = (await handles(page)[handle].boundingBox())!;
    expect(box).toBeTruthy();
    const target = await beatPosition(page, toBar, 0);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(target.x, target.y, { steps: 10 });
    await page.mouse.up();
}

/** Drags over the score from the first note of a bar to the first of another */
async function dragScore(page: Page, fromBar: number, toBar: number) {
    const [from, to] = [await beatPosition(page, fromBar, 0), await beatPosition(page, toBar, 0)];
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 10 });
    await page.mouse.up();
}

test.beforeEach(async ({ page }) => {
    // The synthesizer: no recording or video to wait for
    await openTab(page, "synth");
});

test("the loop stays when the source changes", async ({ page }) => {
    const loop = await page.evaluate(() => {
        const bars = window.api.score!.tracks[0].staves[0].bars;
        const last = bars[Math.min(2, bars.length - 1)].voices[0].beats.at(-1)!;
        // alphaTab ends its own ranges 50 ticks before the end of the note, inside the bar
        const range = { startTick: bars[0].voices[0].beats[0].absolutePlaybackStart, endTick: last.absolutePlaybackStart + last.playbackDuration - 50 };
        window.api.playbackRange = range;
        return range;
    });
    await expect(handles(page).start).toBeVisible();

    await page.click(".audio-selector .button");
    await page.locator(".audio-list .audio.item", { hasText: AUDIO_FILENAME }).click();

    // A new player takes over, and gets the loop once it is ready
    await expect.poll(() => playbackRange(page)).toEqual(loop);
    await expect(handles(page).start).toBeVisible();
});

test("a loop shows both handles and the cross", async ({ page }) => {
    await selectBars(page, 1, 3);
    for (const part of Object.values(handles(page))) await expect(part).toBeVisible();
});

test("a click outside the loop neither takes it away nor moves the cursor out of it", async ({ page }) => {
    const loop = await selectBars(page, 1, 3);
    await expect.poll(() => cursor(page)).toBeGreaterThanOrEqual(loop.startTick);
    const before = await cursor(page);

    const outside = await beatPosition(page, 0, 0);
    await page.mouse.click(outside.x, outside.y);
    await expect.poll(() => playbackRange(page)).toEqual(loop);
    await expect.poll(() => cursor(page)).toBe(before);
    await expect(handles(page).start).toBeVisible();
});

test("a click inside the loop moves the cursor there", async ({ page }) => {
    await selectBars(page, 1, 3);
    const inside = await beatPosition(page, 2, 0);
    await page.mouse.click(inside.x, inside.y);
    await expect.poll(() => cursor(page)).toBeGreaterThanOrEqual(await noteTick(page, 2));
    await expect(handles(page).start).toBeVisible();
});

test("the end handle takes the loop further", async ({ page }) => {
    const before = await selectBars(page, 1, 2);
    await dragHandle(page, "end", 5);
    const after = (await playbackRange(page))!;
    expect(after.startTick).toBe(before.startTick);
    expect(after.endTick).toBeGreaterThan(before.endTick);
});

test("the start handle takes the loop back", async ({ page }) => {
    const before = await selectBars(page, 2, 3);
    await dragHandle(page, "start", 0);
    const after = (await playbackRange(page))!;
    expect(after.startTick).toBeLessThan(before.startTick);
    expect(after.endTick).toBe(before.endTick);
});

test("an end handle taken past the other end leaves the shortest loop, not none", async ({ page }) => {
    const before = await selectBars(page, 1, 3);
    await dragHandle(page, "end", 0);
    const after = (await playbackRange(page))!;
    expect(after.startTick).toBe(before.startTick);
    expect(after.endTick).toBeGreaterThan(after.startTick);
    expect(after.endTick).toBeLessThan(before.endTick);
    await expect(handles(page).start).toBeVisible();
    await expect(handles(page).end).toBeVisible();
});

test("a start handle taken past the other end leaves the shortest loop, not none", async ({ page }) => {
    const before = await selectBars(page, 1, 3);
    await dragHandle(page, "start", 5);
    const after = (await playbackRange(page))!;
    expect(after.startTick).toBeGreaterThan(before.startTick);
    expect(after.startTick).toBeLessThan(after.endTick);
    expect(after.endTick).toBe(before.endTick);
    await expect(handles(page).start).toBeVisible();
    await expect(handles(page).end).toBeVisible();
});

test("dragging over the score makes a loop", async ({ page }) => {
    await dragScore(page, 0, 2);
    const loop = (await playbackRange(page))!;
    expect(loop.endTick).toBeGreaterThan(loop.startTick);
    await expect(handles(page).start).toBeVisible();
});

test("dragging over the score does not replace the loop, and only the cross takes it away", async ({ page }) => {
    const loop = await selectBars(page, 1, 3);
    await dragScore(page, 0, 5);
    expect(await playbackRange(page)).toEqual(loop);
    await expect(handles(page).start).toBeVisible();

    await handles(page).cross.click();
    await expect.poll(() => playbackRange(page)).toBeNull();
    for (const part of Object.values(handles(page))) await expect(part).toBeHidden();
});
