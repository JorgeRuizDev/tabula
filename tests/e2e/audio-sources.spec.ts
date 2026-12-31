// The sources a song can play from (the synthesizer, a recording, the backing track of the score, or
// none) and the controls of the player on each of them.
import { expect, type Page, test } from "./fixtures.ts";
import { AUDIO_FILENAME, AUDIO_FILENAME2, beatPosition, findTabId, openTab, playbackRange, playerState, selectBars, tickPosition, waitForAudioReady } from "./helpers.ts";

/** alphaTab's PlayerMode */
const PLAYER_MODE = { synthesizer: 2, backingTrack: 3, externalMedia: 4 };

/** Opens the menu of sources and chooses one by its name */
async function chooseSource(page: Page, name: string | RegExp) {
    await page.click(".audio-selector .button");
    const items = page.locator(".audio-list .audio.item");
    await (typeof name === "string" ? items.filter({ hasText: name }) : items.filter({ has: page.locator(".name", { hasText: name }) })).click();
}

const SYNTH = /^Synth$/;
const playerMode = (page: Page) => page.evaluate(() => window.api.settings.player.playerMode);
const isAudioPaused = (page: Page) => page.evaluate(() => document.querySelector("audio")?.paused ?? true);

test.describe("choosing the source", () => {
    test.beforeEach(async ({ page }) => {
        await openTab(page, "synth");
    });

    test("a recording, and the synthesizer again", async ({ page }) => {
        await chooseSource(page, AUDIO_FILENAME);
        await expect.poll(() => page.evaluate(() => document.querySelector("audio")?.getAttribute("src") ?? "")).toMatch(/^blob:/);
        await expect.poll(() => playerMode(page)).toBe(PLAYER_MODE.externalMedia);
        await page.click(".audio-selector .button");
        await expect(page.locator(".audio-list .audio.item", { hasText: AUDIO_FILENAME })).toHaveClass(/active/);

        await page.locator(".audio-list .audio.item").filter({ has: page.locator(".name", { hasText: SYNTH }) }).click();
        await expect.poll(() => playerMode(page)).toBe(PLAYER_MODE.synthesizer);
    });

    test("no audio silences the player, and the synthesizer brings it back", async ({ page }) => {
        const volume = () => page.evaluate(() => window.api.player!.masterVolume);
        await chooseSource(page, "No Audio");
        await expect.poll(volume).toBe(0);
        await chooseSource(page, SYNTH);
        await expect.poll(volume).toBe(1);
    });

    test("with a recording the cursor stays at the start of the loop", async ({ page }) => {
        const loop = await selectBars(page, 5, 6);
        await chooseSource(page, AUDIO_FILENAME);
        // At the start of the loop, not at the first bar
        await expect.poll(() => tickPosition(page)).toBeGreaterThanOrEqual(loop.startTick);
        await expect.poll(() => tickPosition(page)).toBeLessThan(loop.startTick + 100);
        expect(await playbackRange(page)).toEqual(loop);
    });

    test("the backing track is offered only when the score has one", async ({ page }) => {
        const hasOne = await page.evaluate(() => !!window.api.score!.backingTrack);
        await page.click(".audio-selector .button");
        const item = page.locator(".audio-list .audio.item", { hasText: "Embedded Backing Track" });
        if (!hasOne) return await expect(item).toHaveCount(0);
        await item.click();
        await expect(item).toHaveClass(/active/);
    });
});

test.describe("switching often", () => {
    test.beforeEach(async ({ page }) => {
        await openTab(page, "synth");
    });

    test("ten switches at a normal pace never start playing", async ({ page }) => {
        const order = [AUDIO_FILENAME, AUDIO_FILENAME2, "Synth", "No Audio (Mute)", AUDIO_FILENAME, "Synth", AUDIO_FILENAME2, AUDIO_FILENAME, "No Audio (Mute)", AUDIO_FILENAME2];
        const isPlaying = () => page.evaluate(() => window.api.playerState === 1 || document.querySelector("audio")?.paused === false);
        await selectBars(page, 5, 6);
        const played: string[] = [];
        for (const [i, name] of order.entries()) {
            await page.click(".audio-selector .button");
            await page.locator(".audio-list .audio.item", { hasText: name, hasNotText: "Synth · Rust" }).click();
            // Time for the switch to settle, as a person would leave it
            await page.waitForTimeout(800);
            if (await isPlaying()) played.push(`after switch ${i + 1} (${name})`);
        }
        await page.waitForTimeout(2000);
        if (await isPlaying()) played.push("at the end");
        expect(played).toEqual([]);
    });

    test("after going to a recording the cursor does not drift out of the loop", async ({ page }) => {
        const loop = await selectBars(page, 5, 6);
        await expect(page.locator(".loop-edge-from")).toBeVisible();
        await chooseSource(page, AUDIO_FILENAME);
        // Ten seconds, for a late drift
        await page.waitForTimeout(10_000);
        expect(await playbackRange(page)).toEqual(loop);
        const tick = await tickPosition(page);
        expect(tick).toBeGreaterThanOrEqual(loop.startTick);
        expect(tick).toBeLessThan(loop.endTick);
    });
});

test("the backing track of the score is offered, chosen and plays", async ({ page }) => {
    await openTab(page, "synth", findTabId("Backing Track Test"));
    // The score of the fixture carries its audio
    expect(await page.evaluate(() => (window.api.score!.backingTrack?.rawAudioFile?.length ?? 0) > 0)).toBe(true);
    await chooseSource(page, "Embedded Backing Track");
    await expect.poll(() => playerMode(page)).toBe(PLAYER_MODE.backingTrack);
    await page.click(".audio-selector .button");
    await expect(page.locator(".audio-list .audio.item", { hasText: "Embedded Backing Track" })).toHaveClass(/active/);
    await expect.poll(() => page.evaluate(() => window.api.player?.isReadyForPlayback ?? false)).toBe(true);

    await page.getByRole("button", { name: "Play" }).click();
    await expect.poll(() => playerState(page)).toBe(1);
    await expect.poll(() => page.evaluate(() => window.api.timePosition ?? 0), { timeout: 10_000 }).toBeGreaterThan(100);
});

test.describe("a recording plays", () => {
    // WebKit misses a click on play while the player starts again
    test.describe.configure({ retries: 5 });

    test("and pauses", async ({ page }) => {
        await openTab(page, `audio-${AUDIO_FILENAME}`);
        await waitForAudioReady(page);
        await page.getByRole("button", { name: "Play" }).click();
        await expect.poll(() => isAudioPaused(page)).toBe(false);
        await page.getByRole("button", { name: "Pause" }).click();
        await expect.poll(() => isAudioPaused(page)).toBe(true);
    });
});

type Source = "synth" | "audio" | "backing" | "none";

const SOURCES: { source: Source; name: string; retries: number }[] = [
    // WebKit is late to seek under load
    { source: "synth", name: "synth", retries: 3 },
    // Above all for WebKit on macOS
    { source: "audio", name: "audio file", retries: 5 },
    { source: "backing", name: "embedded backing track", retries: 5 },
    { source: "none", name: "no audio", retries: 3 },
];

async function openSource(page: Page, source: Source) {
    if (source === "backing") return openTab(page, "backingTrack", findTabId("Backing Track Test"));
    if (source !== "audio") return openTab(page, source);
    await openTab(page, `audio-${AUDIO_FILENAME}`);
    await waitForAudioReady(page);
}

for (const { source, name, retries } of SOURCES) {
    test.describe(`core player functions on ${name}`, () => {
        test.describe.configure({ retries });

        test.beforeEach(async ({ page }) => {
            await openSource(page, source);
        });

        test("play/pause toggles playback", async ({ page }) => {
            await page.getByRole("button", { name: "Play" }).click();
            await expect.poll(() => playerState(page)).toBe(1);
            await page.getByRole("button", { name: "Pause" }).click();
            await expect.poll(() => playerState(page)).toBe(0);
        });

        test("loop toggles", async ({ page }) => {
            const loop = page.getByRole("button", { name: "Loop", exact: true });
            const isLooping = () => page.evaluate(() => window.api.isLooping);
            await loop.click();
            await expect(loop).toHaveClass(/active/);
            await expect.poll(isLooping).toBe(true);
            await loop.click();
            await expect.poll(isLooping).toBe(false);
        });

        test("speed input changes the playback speed", async ({ page }) => {
            await page.locator("#speed").fill("50");
            await page.locator("#speed").press("Enter");
            const rate = () => page.evaluate(() => window.api.playbackSpeed);
            await expect.poll(rate).toBeCloseTo(0.5);
        });

        test("returning to the start and playing goes from the highlighted range", async ({ page }) => {
            const loop = await selectBars(page, 1, 3);
            await page.getByRole("button", { name: "Return to the start", exact: true }).click();
            await page.getByRole("button", { name: "Play", exact: true }).click();
            await expect.poll(() => playerState(page)).toBe(1);
            await expect.poll(() => tickPosition(page)).toBeGreaterThanOrEqual(loop.startTick);
        });

        test("clicking a note inside the range seeks", async ({ page }) => {
            await selectBars(page, 1, 3);
            // While playing, so that every source takes the jump
            await page.getByRole("button", { name: "Play" }).click();
            await expect.poll(() => playerState(page)).toBe(1);
            // The last bar of the loop, well ahead of the cursor
            const target = await beatPosition(page, 3, 0);
            const targetTick = await page.evaluate(() => window.api.score!.tracks[0].staves[0].bars[3].voices[0].beats[0].absolutePlaybackStart);
            await page.mouse.click(target.x, target.y);
            await expect.poll(() => tickPosition(page), { timeout: 3000 }).toBeGreaterThanOrEqual(targetTick);
            await page.getByRole("button", { name: "Pause" }).click();
        });
    });
}
