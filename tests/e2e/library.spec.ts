import { readFileSync } from "node:fs";
import { expect, type Page, test } from "./fixtures.ts";
import { browserLibrary, chooseAction, extendLoopTo, readStoredSong } from "./helpers.ts";

const score = readFileSync(new URL("./fixtures/backing.gp", import.meta.url));

async function importFile(page: Page, name: string, buffer: Buffer) {
    await page.goto("/new-tab");
    await page.locator('input[type="file"]').setInputFiles({ name, buffer, mimeType: "application/octet-stream" });
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await page.getByRole("button", { name: "Add to library", exact: true }).click();
    await page.waitForFunction(() => window.api?.player?.isReadyForPlayback);
}

test("local library plays and round-trips a song without a backend", async ({ page }) => {
    await browserLibrary(page);
    const apiRequests: string[] = [];
    page.on("request", (request) => {
        if (/\/(api|socket\.io)\//.test(request.url())) apiRequests.push(request.url());
    });
    await importFile(page, "song.gp", score);
    const song = page.url();
    const loop = page.getByRole("button", { name: "Loop", exact: true });
    await loop.click();
    await extendLoopTo(page, 3);
    await expect(loop).toContainText("1.1–3.4");
    await page.getByRole("button", { name: "Count in", exact: true }).click();
    await page.getByRole("button", { name: "Cues", exact: true }).click();
    await page.getByRole("textbox", { name: "New cue" }).fill("Verse");
    await page.getByRole("button", { name: /Add at bar/ }).click();
    await expect(page.getByRole("group", { name: "Edit Verse" })).toBeVisible();
    // Cues are written in the editor, and saved there
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
    await page.goto(song);
    await page.waitForFunction(() => window.api?.player?.isReadyForPlayback);
    await expect(loop).toContainText("1.1–3.4");
    await expect(page.getByRole("button", { name: "Count in", exact: true })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("link", { name: "Details", exact: true }).click();
    await page.getByLabel("Folder", { exact: true }).fill("Practice");
    await page.getByLabel("Subfolder").fill("Warmups");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Tab info updated successfully")).toBeVisible();
    // Videos are added in the editor
    await page.route("https://www.youtube.com/**", (route) => route.fulfill({ body: "" }));
    await page.goto(`${song.match(/.*\/tab\/[\w-]+/)![0]}/edit?section=youtube`);
    await page.getByLabel("YouTube URL").fill("https://youtu.be/M7lc1UVf-VE");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
    await page.goto("/");
    await expect(page.getByText("Practice / Warmups")).toBeVisible();
    const download = async (name: string) => {
        const pending = page.waitForEvent("download");
        await chooseAction(page.locator(".song-row"), name);
        return readFileSync(await (await pending).path());
    };
    expect(await download("Original file (GP)")).toEqual(score);
    const gpc = await download("Song with media (GPC)");
    expect(gpc.subarray(0, 2).toString()).toBe("PK");
    await importFile(page, "song.gpc", gpc);
    expect(page.url()).not.toBe(song);
    const copy = await readStoredSong(page, page.url().match(/\/tab\/([\w-]+)/)![1]);
    expect(copy.youtube.map((video: { videoID: string }) => video.videoID)).toEqual(["M7lc1UVf-VE"]);
    await expect(loop).toContainText("1.1–3.4");
    await expect(page.getByRole("button", { name: "Verse", exact: true })).toHaveCount(1);
    await page.getByRole("button", { name: "Count in", exact: true }).click();
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await page.waitForFunction(() => window.api.tickPosition > 0);
    await page.goto(song);
    await expect(page.getByRole("button", { name: "Count in", exact: true })).toHaveAttribute("aria-pressed", "true");
    expect(apiRequests).toEqual([]);
});

test("selective account sync and playback while Supabase is unavailable", async ({ page }) => {
    await browserLibrary(page, true);
    await importFile(page, "first.gp", score);
    await importFile(page, "second.gp", score);
    await page.goto("/");
    await page.getByLabel("New list name").fill("Gira");
    await page.getByRole("button", { name: "Create", exact: true }).first().click();
    for (const index of [0, 1]) {
        await chooseAction(page.locator(".song-row").nth(index), "Lists…");
        await page.getByRole("dialog", { name: /Lists with/ }).getByLabel("Gira").check();
        await page.getByRole("button", { name: "Done" }).click();
    }
    await expect(page.getByRole("link", { name: "Gira 2" })).toBeVisible();
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("button", { name: "Continue with Microsoft" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();

    const owner = "82086e87-c05e-4023-adec-723107c1834d";
    const session = {
        user: { id: owner, email: "test@example.com" },
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        access_token: "mock-token",
        refresh_token: "mock-refresh",
    };
    let row: { owner: string; id: string; manifest: { fav: boolean } | null } | undefined;
    let uploads = 0;
    let available = true;
    await page.route("**/rest/v1/songs**", async (route) => {
        if (!available) return route.fulfill({ status: 503, json: { message: "Cloud unavailable" } });
        const request = route.request();
        if (request.method() === "GET") return route.fulfill({ json: row ? [row] : [] });
        row = request.postDataJSON();
        await route.fulfill({ json: [{ id: row!.id }] });
    });
    // A project made before the file history (R71): the sync goes on without it
    await page.route("**/rest/v1/song_history**", (route) => route.fulfill({ status: 404, json: { code: "PGRST205", message: "Could not find the table" } }));
    await page.route("**/storage/v1/object/song-files/**", (route) => {
        uploads++;
        return route.fulfill({ json: { Key: route.request().url() } });
    });
    await page.evaluate((session) => localStorage.setItem("sb-127-auth-token", JSON.stringify(session)), session);
    await page.reload();
    await page.getByRole("button", { name: "Upload local songs (2)" }).click();
    await page.getByRole("checkbox").first().check();
    await page.getByRole("button", { name: "Move and sync (1)" }).click();
    await expect.poll(() => uploads).toBe(1);
    await expect.poll(() => row?.owner).toBe(owner);
    await expect(page.getByText("The cloud project needs an update for the file history")).toBeVisible();
    await expect(page.getByRole("button", { name: "Upload local songs (1)" })).toBeVisible();
    await page.locator(".home-col-tablist .fav-btn").click();
    await expect.poll(() => row?.manifest?.fav).toBe(true);
    expect(uploads).toBe(1);

    // R05 R06: the song takes its place in the list, and the trash works with the account
    await expect(page.getByRole("link", { name: "Gira 1" })).toBeVisible();
    await page.route("**/storage/v1/object/song-files", (route) => route.fulfill({ json: [] }));
    await chooseAction(page.locator(".song-row"), "Move to trash");
    await expect.poll(() => row?.manifest).toBe(null);
    await page.getByRole("link", { name: "Trash 1" }).click();
    await page.getByRole("button", { name: "Restore" }).click();
    await expect.poll(() => row?.manifest?.fav).toBe(true);
    await expect.poll(() => uploads).toBe(2);
    await page.getByRole("link", { name: "Gira 1" }).click();
    await expect(page.locator(".song-row")).toHaveCount(1);

    // A second browser profile starts with an empty IndexedDB.
    const other = await page.context().browser()!.newPage();
    await browserLibrary(other, true);
    await other.addInitScript((session) => localStorage.setItem("sb-127-auth-token", JSON.stringify(session)), session);
    await other.route("**/rest/v1/songs**", (route) => route.fulfill({ json: [row] }));
    await other.route("**/rest/v1/song_history**", (route) => route.fulfill({ status: 404, json: { code: "PGRST205", message: "Could not find the table" } }));
    await other.route("**/storage/v1/object/**", (route) => route.fulfill({ body: score, contentType: "application/octet-stream" }));
    await other.goto("/");
    await expect(other.locator(".home-col-tablist .fav-active")).toBeVisible();
    await other.locator(".home-col-tablist .info").click();
    await other.waitForFunction(() => window.api?.player?.isReadyForPlayback);
    await other.close();

    // The test deliberately returns HTTP 503 to exercise the cached library. The client retries it for a few seconds.
    test.slow();
    test.info().annotations.push({ type: "expect-errors" });
    available = false;
    await page.reload();
    await expect(page.getByText("Cloud unavailable")).toBeVisible();
    await page.locator(".home-col-tablist .info").click();
    await page.waitForFunction(() => window.api?.player?.isReadyForPlayback);
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await page.waitForFunction(() => window.api.tickPosition > 0);
});

test("R13 a loop between notes and the count of each lap are kept, and travel with the song", async ({ page }) => {
    await browserLibrary(page);
    await page.goto("/new-tab");
    await page.locator('input[type="file"]').setInputFiles({ name: "demo.gp", mimeType: "application/octet-stream", buffer: readFileSync("tests/e2e/fixtures/demo.gp") });
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await page.getByRole("button", { name: "Add to library", exact: true }).click();
    await page.waitForURL(/\/tab\/[\w-]+$/);
    const ready = () => page.waitForFunction(() => window.api?.isReadyForPlayback && window.api.boundsLookup?.isFinished);
    await ready();
    const loop = { startTick: 3840 + 960, endTick: 2 * 3840 + 1919 };
    await page.evaluate((loop) => (window.api.playbackRange = loop), loop);
    await page.keyboard.press("l");
    await page.getByRole("button", { name: "Count in", exact: true }).click();
    await page.keyboard.press("Shift+c");
    await page.getByRole("button", { name: "Don't count" }).click();
    await page.waitForTimeout(500);
    await page.reload();
    await ready();
    await expect.poll(() => page.evaluate(() => window.api.playbackRange && { startTick: window.api.playbackRange!.startTick, endTick: window.api.playbackRange!.endTick })).toEqual(loop);
    await expect(page.getByRole("button", { name: "Loop", exact: true })).toContainText("2.2–3.2");
    await page.keyboard.press("Shift+c");
    await expect(page.getByRole("button", { name: "Don't count" })).toHaveAttribute("aria-pressed", "true");
});
