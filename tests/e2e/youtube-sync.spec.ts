// Clicks, lead-in and problems with a video: CA-R54, R55, R56 and N13 of specs/05.
// YouTube is replaced by a simulated player, so the times are known. youtube.spec.ts uses the real one.
import { expect, type Page, test } from "./fixtures.ts";
import { browserLibrary, clicks, findTabId, gaps, logClicks, openTab, playerState, readStoredSong, seedLibrary, selectBars, setStoredSync, SIMULATED_VIDEO } from "./helpers.ts";
import { simulatedApi } from "./simulated-youtube.ts";

const TIMING = { tag: "@timing" };
const VIDEO = SIMULATED_VIDEO;
/** Video V: bars 1, 2 and 3 at 10, 12 and 15 s. */
const V = { syncMethod: "advanced", simpleSync: 0, advancedSync: "\\sync 0 0 10000\n\\sync 1 0 12000\n\\sync 2 0 15000", route: "0-3:3840:4/4,4-5:2880:3/4" };

async function openVideo(page: Page, { sync = V as object, error = 0 } = {}) {
    await logClicks(page);
    await page.route("https://www.youtube.com/player_api", (route) => route.fulfill({ contentType: "text/javascript", body: `(${simulatedApi})(); window.video.error = ${error};` }));
    await seedLibrary(page);
    const id = findTabId("Patio grabado");
    await setStoredSync(page, id, { videoID: VIDEO }, sync);
    await openTab(page, `youtube-${VIDEO}`, id);
    await videoReady(page);
    return id;
}

const videoReady = (page: Page) => page.waitForFunction(() => window.video?.state === 5 && window.api.settings.player.playerMode === 4 && window.mediaClick?.state !== undefined);

const metronome = (page: Page) => page.getByRole("button", { name: "Metronome", exact: true });
const play = (page: Page) => page.getByRole("button", { name: "Play", exact: true }).click();
const now = (page: Page) => page.evaluate(() => performance.now());
/** Clicks that sounded once the player had time to notice the stop */
const clicksAfter = async (page: Page, time: number) => (await clicks(page)).filter(({ at }) => at > time + 150);
const clickCount = (page: Page, count: number) => page.waitForFunction((n) => window.clicks.filter((c) => !c.cancelled && c.at < performance.now()).length >= n, count);

// The marks of a video are edited in the song editor (SyncEditor direct), without Confirm nor the list of problems.
// This test drives the panel that only recordings open now: it has to be written again for the editor.
test.fixme("CA-R54 marks V in the editor, rejects inverted ones, and keeps what is confirmed", TIMING, async ({ page }) => {
    const id = await openVideo(page, { sync: { syncMethod: "simple", simpleSync: 10000, advancedSync: "" } });
    await expect(metronome(page)).toHaveAttribute("aria-description", /at least two sync marks/);
    await page.locator(".audio-selector .button").click();
    await page.getByRole("button", { name: "Sync marks…" }).click();
    const editor = page.getByRole("dialog", { name: "Sync marks" });
    const confirm = editor.getByRole("button", { name: "Confirm" });
    await expect(editor.getByLabel("Seconds of mark 1")).toHaveValue("10");
    await expect(editor).toContainText("Add at least 2 marks");

    // The next bar is offered after each mark
    await editor.getByLabel("Bar", { exact: true }).fill("2");
    await editor.getByLabel("Bar", { exact: true }).press("Enter");
    for (const seconds of [15, 12]) {
        await page.evaluate((ms) => window.video.ms = ms, seconds * 1000);
        await editor.getByRole("button", { name: "Mark now" }).click();
    }
    await expect(editor).toContainText("The time of bar 3 must be later than that of bar 2");
    await expect(confirm).toBeDisabled();
    await editor.getByLabel("Seconds of mark 2").fill("12");
    await editor.getByLabel("Seconds of mark 2").press("Enter");
    await editor.getByLabel("Seconds of mark 3").fill("15");
    await editor.getByLabel("Seconds of mark 3").press("Enter");
    await expect(confirm).toBeDisabled();

    // The metronome is off, but listening to the marks has a click
    await editor.getByRole("button", { name: "Start" }).click();
    await clickCount(page, 3);
    await confirm.click();
    await expect(editor).toHaveCount(0);
    await expect(metronome(page)).not.toHaveAttribute("aria-disabled", "true");

    await openTab(page, `youtube-${VIDEO}`, id);
    await videoReady(page);
    await expect(metronome(page)).not.toHaveAttribute("aria-disabled", "true");
    // It opens where the preview was left
    await page.keyboard.press("Backspace");
    await metronome(page).click();
    await play(page);
    await clickCount(page, 7);
    const list = gaps(await clicks(page)).slice(1, 6).map(Math.round);
    console.log("V gaps:", list);
    expect(list.some((gap) => Math.abs(gap - 500) < 60) && list.some((gap) => Math.abs(gap - 750) < 60)).toBe(true);
    const saved = (await readStoredSong(page, id)).youtube.find((video: { videoID: string }) => video.videoID === VIDEO);
    expect(saved).toMatchObject({ syncMethod: "advanced", advancedSync: V.advancedSync, route: V.route });
});

test("CA-R55 CA-N12 pausing, waiting and jumping stop the click, and it comes back aligned", TIMING, async ({ page }) => {
    await openVideo(page);
    await metronome(page).click();
    await play(page);
    await clickCount(page, 2);

    await page.evaluate(() => window.video.buffer(3000));
    const waiting = await now(page);
    await expect(page.locator(".click-notice")).toContainText("Waiting for the recording");
    expect(await clicksAfter(page, waiting)).toEqual([]);
    await expect.poll(() => page.evaluate(() => window.mediaClick.state)).toBe("stable");

    await page.evaluate(() => window.video.move(250));
    await expect.poll(() => page.evaluate(() => window.mediaClick.suspensions.at(-1)!.reason)).toBe("jump");
    await expect.poll(() => page.evaluate(() => window.mediaClick.state)).toBe("stable");
    expect(await page.evaluate(() => window.mediaClick.suspensions.at(-1)!.durationMs)).toBeLessThan(1000);

    await page.getByRole("button", { name: "Pause" }).click();
    const paused = await now(page);
    await page.waitForTimeout(1200);
    expect(await clicksAfter(page, paused)).toEqual([]);
});

test("CA-R55 0.75 is followed, and a speed the video does not offer is not shown", TIMING, async ({ page }) => {
    await openVideo(page);
    await metronome(page).click();
    await page.keyboard.press("v");
    await page.locator("#speed").fill("75");
    await page.locator("#speed").press("Enter");
    await page.locator("#speed").blur();
    await play(page);
    await clickCount(page, 4);
    const [, ...slow] = gaps(await clicks(page));
    console.log("0.75 gaps:", slow.map(Math.round));
    slow.slice(0, 2).forEach((gap) => expect(Math.abs(gap - 666.7)).toBeLessThan(80));

    await page.locator("#speed").fill("60");
    await page.locator("#speed").blur();
    await expect(page.locator("#speed")).toHaveValue("75");
    expect(await page.evaluate(() => [window.video.rate, window.api.playbackSpeed])).toEqual([0.75, 0.75]);
    await expect(page.locator(".vue-notification").last()).toContainText("75 %");
});

test("CA-R56 eight clicks before a late video, which is said, and eight before the next lap", TIMING, async ({ page }) => {
    await openVideo(page);
    await page.evaluate(() => window.video.startDelay = 600);
    await selectBars(page, 0, 0);
    await page.keyboard.press("Shift+c");
    await page.locator("#countInBars").fill("2");
    await page.locator("#countInBars").press("Enter");
    await page.keyboard.press("Escape");
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await page.getByRole("button", { name: "Loop", exact: true }).click();

    await page.getByRole("button", { name: "Return to the start", exact: true }).click();
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect.poll(() => page.evaluate(() => window.video.state), { timeout: 10_000 }).toBe(1);
    expect((await clicks(page)).length).toBe(8);
    await expect(page.locator(".click-notice")).toContainText("late. Join in at the next beat");
    await clickCount(page, 16);
    await page.waitForTimeout(1300);
    const list = await clicks(page);
    expect(list.length).toBe(16);
    expect(list.map((c) => c.accent)).toEqual([0, 1, 2, 3].flatMap(() => [true, false, false, false]));
    await expect.poll(() => page.evaluate(() => window.video.state)).toBe(1);
    expect(await page.evaluate(() => window.video.ms)).toBeLessThan(11500);
});

test("R55 pressing play before the video is loaded starts it once it is", async ({ page }) => {
    await page.addInitScript(() => setInterval(() => window.video && (window.video.cueDelay = 1500), 0));
    await openVideo(page);
    await page.evaluate(() => window.early = (window.api.player!.output as unknown as ExternalOutput).handler.play());
    await expect.poll(() => page.evaluate(() => window.video.state)).toBe(1);
    await expect(page.getByRole("alert")).toHaveCount(0);
});

test("R56 cancelling the count of a late video does not start it", async ({ page }) => {
    await openVideo(page);
    await page.getByRole("button", { name: "Count in", exact: true }).click();
    await play(page);
    await page.waitForTimeout(300);
    await page.getByRole("button", { name: "Cancel" }).click();
    await page.waitForTimeout(2500);
    expect(await page.evaluate(() => window.video.state)).not.toBe(1);
    expect(await playerState(page)).toBe(0);
});

test("CA-R55 a video that cannot be shown says why and offers other sources", async ({ page }) => {
    await openVideo(page, { error: 101 });
    const alert = page.getByRole("alert").filter({ hasText: "does not allow playing it here" });
    await expect(alert).toBeVisible();
    await expect(alert.getByRole("button", { name: "Use patio.ogg" })).toBeVisible();
    await alert.getByRole("button", { name: "Use Synth" }).click();
    await expect(alert).toHaveCount(0);
});

test("CA-R55 a blocked start asks to press play in the video, and follows it", async ({ page }) => {
    await openVideo(page);
    await page.evaluate(() => window.video.isBlocked = true);
    await play(page);
    const alert = page.getByRole("alert").filter({ hasText: "Press play in the video" });
    await expect(alert).toBeVisible();
    // The musician starts it there
    await page.evaluate(() => window.video.buffer(100));
    await expect(alert).toHaveCount(0);
    await expect.poll(() => playerState(page)).toBe(1);
});

test("CA-N13 without a connection to YouTube the rest goes on", async ({ page }, testInfo) => {
    testInfo.annotations.push({ type: "expect-errors" });
    await page.route("https://www.youtube.com/**", (route) => route.abort());
    await seedLibrary(page);
    await openTab(page, `youtube-${VIDEO}`, findTabId("Patio grabado"));
    const alert = page.getByRole("alert").filter({ hasText: "YouTube cannot be reached" });
    await expect(alert).toBeVisible();
    await alert.getByRole("button", { name: "Use Synth" }).click();
    await page.waitForFunction(() => window.api.player?.isReadyForPlayback);
    await play(page);
    await expect.poll(() => playerState(page)).toBe(1);
});

test("CA-N13 nothing covers the video, also in a narrow window, and leaving stops it", async ({ page }) => {
    await openVideo(page);
    await metronome(page).click();
    await page.getByRole("button", { name: "Count in", exact: true }).click();
    for (const width of [1280, 600, 390]) {
        await page.setViewportSize({ width, height: 800 });
        for (
            const button of [".audio-selector .button", ".track-selector .button", '.settings-button[aria-label="Settings"]', '[aria-label="Configure Count in"]', '[aria-label="Configure Volume"]']
        ) {
            if (!await page.locator(button).isVisible()) {
                await page.getByRole("button", { name: "All controls", exact: true }).click();
            }
            await page.locator(button).click();
            expect(await coveredPoints(page), `${button} at ${width}`).toEqual([]);
            await page.keyboard.press("Escape");
        }
        await play(page);
        await expect(page.locator(".count-in-display")).toBeVisible();
        expect(await coveredPoints(page), `lead-in at ${width}`).toEqual([]);
        await page.getByRole("button", { name: "Cancel" }).click();
    }
    const size = await page.locator(".player iframe").evaluate((frame) => [frame.clientWidth, frame.clientHeight]);
    expect(Math.min(...size)).toBeGreaterThanOrEqual(200);

    await page.keyboard.press("c");
    await play(page);
    await expect.poll(() => page.evaluate(() => window.video.state)).toBe(1);
    await page.getByRole("button", { name: "All controls", exact: true }).click();
    await page.locator(".audio-selector .button").click();
    await page.locator(".audio-list .audio.item", { hasText: "Synth", hasNotText: "Synth · Rust" }).click();
    await expect.poll(() => page.evaluate(() => window.video.state)).toBe(5);
    await expect(page.locator(".player iframe")).toBeHidden();
});

test("CA-R68 the video and the strumming guide share a corner, and nothing goes over the video", async ({ page }) => {
    await browserLibrary(page);
    // The last route is the first one to be asked
    await page.route("https://www.youtube.com/player_api", (route) => route.fulfill({ contentType: "text/javascript", body: `(${simulatedApi})();` }));
    await page.goto("/new-tab");
    await page.locator('input[type="file"]').setInputFiles("tests/e2e/fixtures/backing.gp");
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await page.getByRole("button", { name: "Add to library", exact: true }).click();
    await page.waitForURL(/\/tab\/[\w-]+$/);
    await page.waitForFunction(() => window.api?.player?.isReadyForPlayback);
    const song = page.url();
    await page.goto(`${song.match(/.*\/tab\/[\w-]+/)![0]}/edit?section=youtube`);
    await page.getByLabel("YouTube URL").fill("https://youtu.be/M7lc1UVf-VE");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
    await page.goto(song);
    await page.waitForFunction(() => window.api?.player?.isReadyForPlayback);
    await page.getByRole("button", { name: "Audio", exact: true }).click();
    await page.locator(".audio-list .audio.item", { hasText: "M7lc1UVf-VE" }).click();
    await page.waitForFunction(() => window.video?.state === 5 && window.api.boundsLookup?.isFinished);

    const all = page.getByRole("button", { name: "All controls", exact: true });
    const press = async (name: string) => {
        const control = page.getByRole("button", { name, exact: true });
        if (!await control.isVisible()) await all.click();
        await control.click();
    };
    const guide = page.getByRole("region", { name: "Strumming guide" });
    for (const [width, height] of [[1440, 900], [390, 844]]) {
        await page.setViewportSize({ width, height });
        if (!await guide.isVisible()) await press("Strumming");
        for (const side of ["right", "left"]) {
            await page.keyboard.press("Escape");
            const frame = (await page.locator(".player iframe").boundingBox())!;
            const strums = (await guide.boundingBox())!;
            // Side by side if they fit, otherwise the video is under the guide
            if (width > 1020) {
                expect(side === "right" ? frame.x - strums.x - strums.width : strums.x - frame.x - frame.width).toBeGreaterThanOrEqual(-1);
                expect(Math.abs(strums.y + strums.height - frame.y - frame.height)).toBeLessThanOrEqual(2);
            } else {
                expect(strums.y + strums.height).toBeLessThanOrEqual(frame.y + 1);
            }
            expect(frame.y + frame.height).toBeLessThanOrEqual((await page.locator(".toolbar").boundingBox())!.y + 1);
            expect(Math.round(side === "right" ? frame.x + frame.width : frame.x)).toBe(side === "right" ? width : 0);
            for (const name of ["Audio", "Configure Speed", "Configure Volume", "Settings"]) {
                await press(name);
                await expect(page.getByRole("dialog").last()).toBeVisible();
                expect(await coveredPoints(page), `${name} at ${width}, ${side}`).toEqual([]);
                await page.keyboard.press("Escape");
            }
            // The last line can be read over the corner
            await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
            const bottom = await page.evaluate(() => {
                const lines = window.api.boundsLookup!.staffSystems.at(-1)!.realBounds;
                return document.querySelector(".at-surface")!.getBoundingClientRect().y + lines.y + lines.h;
            });
            expect(bottom).toBeLessThanOrEqual(await tilesTop(page));
            await moveCorner(page, side === "right" ? "ArrowLeft" : "ArrowRight");
        }
        // With the pitch line too, one over the other
        await press("Pitch");
        await page.keyboard.press("Escape");
        // What is seen of it: on a short screen it scrolls in its tile
        await expect(page.getByRole("region", { name: "Pitch line" })).toBeVisible();
        const pitch = (await page.locator('.dock-tile[data-tile="pitch"]').boundingBox())!;
        const strums = (await guide.boundingBox())!;
        expect(pitch.y + pitch.height).toBeLessThanOrEqual(strums.y + 1);
        expect(pitch.y).toBeGreaterThanOrEqual(0);
        expect(pitch.x).toBeGreaterThanOrEqual(0);
        expect(pitch.x + pitch.width).toBeLessThanOrEqual(width + 1);
        expect(await coveredPoints(page), `both guides at ${width}`).toEqual([]);
        await page.getByRole("button", { name: "Close the pitch line" }).click();
    }

    // Everything fits in the bar from here on, with cues, strumming, listening and pitch
    await page.setViewportSize({ width: 1240, height: 720 });
    await expect(all).toBeHidden();
    const controls = await page.locator(".controls .control").evaluateAll((items) => items.map((item) => item.getBoundingClientRect()).map(({ left, right }) => ({ left, right })));
    expect(controls).toHaveLength(16);
    controls.forEach(({ left, right }, i) => {
        expect(left).toBeGreaterThanOrEqual((controls[i - 1]?.right ?? 0) - 0.1);
        expect(right).toBeLessThanOrEqual(1240.1);
    });
    await page.locator(".toolbar").screenshot({ path: "test-results/bar-1240.png" });
});

test("CA-N13 the help of a control stays next to the bar, beside the video", async ({ page }) => {
    await openVideo(page);
    for (const side of ["right", "left"]) {
        for (const name of ["speed", "volume", "audio", "track"]) {
            const control = page.locator(`[data-control="${name}"]`);
            await control.hover();
            const help = (await control.locator(".help").boundingBox())!;
            for (const dock of await tileBoxes(page)) {
                expect(help.x + help.width <= dock.x || help.x >= dock.x + dock.width, `${name}, ${side}`).toBe(true);
            }
            expect((await page.locator(".toolbar").boundingBox())!.y - help.y - help.height, `${name}, ${side}`).toBeLessThan(12);
        }
        await moveCorner(page, side === "right" ? "ArrowLeft" : "ArrowRight");
    }
});

/** The tiles that are seen over the bar */
function tileBoxes(page: Page) {
    return page.locator(".dock-tile:visible").evaluateAll((tiles) => tiles.map((tile) => tile.getBoundingClientRect()).map(({ x, y, width, height }) => ({ x, y, width, height })));
}

async function tilesTop(page: Page) {
    return Math.min(...(await tileBoxes(page)).map(({ y }) => y));
}

/** The video and the strumming guide, with what is over them, to the other corner */
async function moveCorner(page: Page, key: "ArrowLeft" | "ArrowRight") {
    for (const name of ["Move the video", "Move the strumming guide"]) {
        const grip = page.getByRole("button", { name, exact: true });
        if (!await grip.isVisible()) continue;
        await grip.focus();
        await page.keyboard.press(key);
    }
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    // They slide there
    await page.waitForTimeout(300);
}

/** Points of the video where something else would get the click. pointer-events does not hide it from here. */
function coveredPoints(page: Page) {
    return page.evaluate(() => {
        const frame = document.querySelector(".player iframe")!;
        const { left, top, width, height } = frame.getBoundingClientRect();
        const covered = [];
        const overlays = [...document.querySelectorAll(".count-in-display, .click-notice, .media-problem, .follow-button")].map((el) => el.getBoundingClientRect());
        for (const x of [0.05, 0.5, 0.95]) {
            for (const y of [0.05, 0.5, 0.95]) {
                const point = [left + width * x, top + height * y];
                const isUnder = overlays.some((box) => point[0] > box.left && point[0] < box.right && point[1] > box.top && point[1] < box.bottom);
                if (isUnder || document.elementFromPoint(point[0], point[1]) !== frame) {
                    covered.push(point.map(Math.round));
                }
            }
        }
        return covered;
    });
}
