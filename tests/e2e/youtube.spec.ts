// Playing along a YouTube video. They need the network and YouTube's own player: TABULA_SKIP_YOUTUBE=1
// leaves them out, as CI does. Otherwise they run.
import { expect, type Page, test } from "./fixtures.ts";
import { seedLibrary, TAB_ID } from "./helpers.ts";

/** "Me at the zoo": a video that any page may embed. The tests add it to the demo song. */
const VIDEO = "M7lc1UVf-VE";
/** alphaTab's PlayerMode for a recording or a video */
const EXTERNAL_MEDIA = 4;

const skipYoutube = ["1", "true"].includes(process.env.TABULA_SKIP_YOUTUBE ?? "");

async function openVideo(page: Page) {
    await seedLibrary(page);
    await page.goto(`/tab/${TAB_ID}?audio=youtube-${VIDEO}`);
}

test.describe("a YouTube video", () => {
    test.skip(skipYoutube, "YouTube tests skipped via TABULA_SKIP_YOUTUBE=1");

    test("loads the embed, is selectable and plays", async ({ page }) => {
        test.setTimeout(90_000);
        await openVideo(page);
        // The iframe has the video once it is cued, and the player follows it
        await page.waitForFunction(
            ([id, mode]) => {
                const src = document.querySelector(".player iframe")?.getAttribute("src") ?? "";
                return src.includes(id) && window.api?.settings?.player?.playerMode === mode;
            },
            [VIDEO, EXTERNAL_MEDIA] as const,
            { timeout: 60_000 },
        );

        await page.click(".audio-selector .button");
        await expect(page.locator(".audio-list .audio.item", { hasText: `Youtube: ${VIDEO}` })).toHaveClass(/active/);
        await page.click(".audio-selector .button");

        await page.getByRole("button", { name: "Play" }).click();
        await expect.poll(() => page.evaluate(() => window.api.playerState), { timeout: 30_000 }).toBe(1);
        await expect.poll(() => page.evaluate(() => window.api.timePosition ?? 0), { timeout: 30_000 }).toBeGreaterThan(200);
    });

    test("R55 N13 the real player: position, speed, pause, seek, and it stops when leaving", async ({ page }) => {
        test.setTimeout(90_000);
        await openVideo(page);
        await page.waitForFunction((mode) => window.mediaClick && window.api?.settings?.player?.playerMode === mode, EXTERNAL_MEDIA, { timeout: 60_000 });
        const state = () => page.evaluate(() => window.mediaClick.state);
        const position = () => page.evaluate(() => window.mediaClick.position ?? 0);

        // Without marks there is no click, but the position is followed
        await page.getByRole("button", { name: "Play" }).click();
        await expect.poll(position, { timeout: 30_000 }).toBeGreaterThan(1500);
        const samples = await page.evaluate(async () => {
            const list = [];
            for (let i = 0; i < 40; i++) {
                // Null while the video stops to load
                const { position } = window.mediaClick;
                list.push(position === null ? NaN : position - performance.now());
                await new Promise((resolve) => setTimeout(resolve, 100));
            }
            return list.filter(Number.isFinite);
        });
        const spread = Math.max(...samples) - Math.min(...samples);
        console.log(`Projected position over 4 s: spread ${Math.round(spread)} ms, ${samples.length} of 40 steady`);
        // If the video stopped to load, the positions before and after are not comparable
        if (samples.length === 40) {
            expect(spread).toBeLessThan(100);
        }
        console.log("Suspensions:", JSON.stringify(await page.evaluate(() => window.mediaClick.suspensions)));

        await page.keyboard.press("v");
        await page.locator("#speed").fill("75");
        await page.locator("#speed").blur();
        await expect.poll(() => page.evaluate(() => (window.api.player!.output as unknown as ExternalOutput).handler.playbackRate)).toBe(0.75);
        await page.locator("#speed").fill("250");
        await page.locator("#speed").blur();
        await expect(page.locator("#speed")).not.toHaveValue("250");

        await page.getByRole("button", { name: "Pause" }).click();
        await expect.poll(() => page.evaluate(() => window.api.playerState)).toBe(0);
        await page.keyboard.press("ArrowRight");
        await page.keyboard.press("ArrowRight");
        await page.getByRole("button", { name: "Play" }).click();
        await expect.poll(position, { timeout: 20_000 }).toBeGreaterThan(0);

        await page.click(".audio-selector .button");
        await page.locator(".audio-list .audio.item", { hasText: "Synth", hasNotText: "Synth · Rust" }).click();
        await expect(page.locator(".player iframe")).toBeHidden();
        expect(await state()).toBe("none");
    });
});
