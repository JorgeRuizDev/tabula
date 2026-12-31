// Sync by tapping (R54), in the editor of a song of the browser. YouTube is simulated, so the right times are known.
import { expect, type Page, test } from "./fixtures.ts";
import { browserLibrary, logClicks } from "./helpers.ts";
import { simulatedApi } from "./simulated-youtube.ts";

/** Time of the first beat in the video, and of a beat: the score is at 110 and the video goes 1 % slower */
const START = 4000;
const BEAT = (60000 / 110) * 1.01;

async function openEditor(page: Page) {
    await browserLibrary(page);
    await logClicks(page);
    await page.route("https://www.youtube.com/player_api", (route) => route.fulfill({ contentType: "text/javascript", body: `(${simulatedApi})();` }));
    await page.goto("/new-tab");
    await page.locator('input[type="file"]').setInputFiles("tests/e2e/fixtures/backing.gp");
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await page.getByRole("button", { name: "Add to library", exact: true }).click();
    await page.waitForURL(/\/tab\/[\w-]+$/);
    await page.goto(`${page.url()}/edit?section=youtube`);
    await page.getByLabel("YouTube URL").fill("https://youtu.be/M7lc1UVf-VE");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByRole("region", { name: "Tap sync" })).toBeVisible();
    await page.waitForFunction(() => window.video?.state === 5 && window.mediaClick);
}

/** Press the space bar when the video is on each beat, as someone who listens to it. */
async function tapBeats(page: Page, first: number, count: number) {
    await page.evaluate(async ([from, beat, count]) => {
        const video = window.video;
        for (let i = 0; i < count; i++) {
            await new Promise<void>((done) => {
                const check = () => video.state === 1 && video.now() >= from + i * beat ? done() : setTimeout(check, 4);
                check();
            });
            document.body.dispatchEvent(new KeyboardEvent("keydown", { code: "Space", key: " ", bubbles: true, cancelable: true }));
        }
    }, [START + first * BEAT, BEAT, count]);
}

const marks = (page: Page) => page.evaluate(() => window.api.score!.exportFlatSyncPoints().map((p) => ({ bar: p.barIndex, position: p.barPosition, ms: p.millisecondOffset })));

test("CA-R54 two takes of some beats align the whole song, and it is saved", { tag: "@timing" }, async ({ page }) => {
    test.setTimeout(120_000);
    await openEditor(page);
    const tapSync = page.getByRole("region", { name: "Tap sync" });
    await page.evaluate(() => window.video.move(2500));
    await tapSync.locator(".go").click();
    await tapBeats(page, 0, 8);
    // It plays the result by itself, with the click
    await expect(tapSync).toContainText("8 taps");
    await expect(tapSync.getByRole("button", { name: "Stop" })).toBeVisible();
    await page.waitForFunction(() => window.clicks.some((c) => !c.cancelled));
    const [mark] = await marks(page);
    console.log("First take:", mark);

    await tapSync.getByRole("button", { name: /^Good, tap/ }).click();
    // The video goes by itself to two bars before
    await tapBeats(page, 16 * 4, 8);
    await expect(tapSync).toContainText("8 taps");
    await tapSync.getByRole("button", { name: "Done" }).click();
    await expect(tapSync).toContainText("The whole song is aligned");

    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
    const saved = await marks(page);
    console.log("Saved:", JSON.stringify(saved));
    for (const { bar, position, ms } of saved) {
        expect(Math.abs(ms - START - (bar + position) * 4 * BEAT), `bar ${bar + 1}`).toBeLessThan(60);
    }
    expect(saved.at(-1)).toMatchObject({ bar: 21, position: 1 });
});

test("R54 a take can be moved by a beat, corrected for the next ones, cancelled and discarded", { tag: "@timing" }, async ({ page }) => {
    test.setTimeout(120_000);
    await openEditor(page);
    const tapSync = page.getByRole("region", { name: "Tap sync" });
    await page.evaluate(() => window.video.move(2500));
    await tapSync.locator(".go").click();
    await page.keyboard.press("Escape");
    await expect.poll(() => page.evaluate(() => window.video.state)).not.toBe(1);
    await tapSync.locator(".go").click();
    await tapBeats(page, 0, 5);
    const own = async () => (await tapSync.getByRole("status").textContent())!.trim();
    await expect.poll(own).toContain("bar 1, beat 1.");
    await tapSync.getByRole("button", { name: "+1 beat" }).click();
    await expect.poll(own).toContain("bar 1, beat 2.");
    await tapSync.getByRole("button", { name: "+10 ms" }).click();
    await tapSync.getByRole("button", { name: "Discard" }).click();
    await expect(tapSync).toContainText("+10 ms, as you corrected");
    await expect(tapSync).toContainText("Not known yet");
    await expect(page.getByRole("button", { name: "Save", exact: true })).toBeVisible();
});
