// R71: every state of the score file is kept, and can be listened to, downloaded and restored
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { Cloud, owner } from "./cloud.ts";
import { browserLibrary } from "./helpers.ts";

const tracks = (page: Page) => page.evaluate(() => window.api?.score?.tracks.length);
const ready = (page: Page) => page.waitForFunction(() => window.api?.player?.isReadyForPlayback && window.api.boundsLookup?.isFinished);
const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

async function importScore(page: Page) {
    await page.goto("/new-tab");
    await page.locator('input[type="file"]').setInputFiles("tests/e2e/fixtures/backing.gp");
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await page.getByRole("button", { name: "Add to library", exact: true }).click();
    await page.waitForURL(/\/tab\/[\w-]+$/);
    await ready(page);
    return page.url().replace(/(\/tab\/[^/]+).*$/, "$1");
}

async function replaceScore(page: Page, url: string, file: string) {
    await page.goto(url + "/edit/tab-file");
    await page.locator('input[type="file"]').last().setInputFiles(file);
    await page.getByRole("button", { name: "Upload", exact: true }).click();
    await page.getByRole("button", { name: "Replace score" }).click();
    await page.waitForURL(new RegExp(url.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(/[\\w-]+)?$"));
    await ready(page);
}

test("CA-R71 replacing a score keeps the earlier one: undo, listen, download and restore", async ({ page }) => {
    await browserLibrary(page);
    const url = await importScore(page);
    expect(await tracks(page)).toBe(3);

    // Replaced, it can be undone at once
    await replaceScore(page, url, "tests/e2e/fixtures/empty-bass.gp");
    expect(await tracks(page)).toBe(1);
    const notice = page.getByRole("status").filter({ hasText: "Score replaced" });
    await expect(notice).toBeVisible();
    await Promise.all([page.waitForEvent("load"), notice.getByRole("button", { name: "Undo" }).click()]);
    await expect.poll(() => tracks(page)).toBe(3);
    await expect(page.getByRole("status").filter({ hasText: "Score replaced" })).toHaveCount(0);

    // Three states: added, replaced and restored, the newest first
    await page.getByRole("button", { name: "File history" }).click();
    const dialog = page.getByRole("dialog", { name: /File history/ });
    await expect(dialog.locator("li.state")).toHaveCount(3);
    await expect(dialog.locator("li.state").first()).toContainText("Restored");
    await expect(dialog.locator("li.state").first()).toContainText("Current");
    await expect(dialog.locator("li.state").last()).toContainText("Added");

    // The earliest one downloads with the same bytes that were imported
    const [download] = await Promise.all([page.waitForEvent("download"), dialog.locator("li.state").last().getByRole("button", { name: "Download" }).click()]);
    const bytes = await readFile(await download.path());
    expect(sha(bytes)).toBe(sha(await readFile("tests/e2e/fixtures/backing.gp")));

    // The replaced one opens only to be listened to
    await dialog.locator("li.state").nth(1).getByRole("button", { name: "Listen" }).click();
    await page.waitForURL(/\/history\/[\w-]+$/);
    await expect.poll(() => tracks(page)).toBe(1);
    await expect(page.getByText("Nothing you change here is saved")).toBeVisible();
    await expect(page.getByRole("button", { name: "Favorite" })).toHaveCount(0);
    await page.getByRole("button", { name: "Back to the current one" }).click();
    await expect.poll(() => tracks(page)).toBe(3);

    // Restoring it adds a fourth state, and keeps the others
    await page.getByRole("button", { name: "File history" }).click();
    await Promise.all([page.waitForEvent("load"), dialog.locator("li.state").nth(1).getByRole("button", { name: "Restore" }).click()]);
    await expect.poll(() => tracks(page)).toBe(1);
    await page.getByRole("button", { name: "File history" }).click();
    await expect(dialog.locator("li.state")).toHaveCount(4);

    // The same file again is not a new state
    await dialog.getByRole("button", { name: "Close" }).click();
    await page.goto(url + "/edit/tab-file");
    await page.locator('input[type="file"]').last().setInputFiles("tests/e2e/fixtures/empty-bass.gp");
    await page.getByRole("button", { name: "Upload", exact: true }).click();
    await page.getByRole("button", { name: "Replace score" }).click();
    await expect(page.getByText("That file is the same as the current one")).toBeVisible();
    await expect(page.getByText("4 states")).toBeVisible();
});

test("CA-R71 the history travels with the account, and survives a cut in the network", async ({ page }) => {
    // Two profiles and a cut in the network, whose requests the client retries
    test.slow();
    const cloud = new Cloud();
    await browserLibrary(page, true);
    await cloud.connect(page);
    // The first time an account signs in, the library opens again under it
    await page.goto("/");
    await expect(page.getByText("Sync now")).toBeVisible();
    const url = await importScore(page);
    await expect.poll(() => cloud.history.length).toBe(1);
    await expect.poll(() => cloud.songs[0]?.entry).toBe(cloud.history[0].id);
    const original = cloud.history[0];

    await replaceScore(page, url, "tests/e2e/fixtures/empty-bass.gp");
    await expect.poll(() => cloud.history.length).toBe(2);
    await expect.poll(() => cloud.songs[0]?.entry).not.toBe(original.id);
    // The earlier file stays in the cloud
    const file = (row: Record<string, unknown>) => `${owner}/${row.song}/${(row.file as { key: string }).key}`;
    expect(cloud.files.has(file(original))).toBe(true);
    expect(sha(cloud.files.get(file(original))!)).toBe(sha(await readFile("tests/e2e/fixtures/backing.gp")));

    // Another device of the account sees both states, and listens to the one that only the cloud has
    const other = await page.context().browser()!.newPage();
    await browserLibrary(other, true);
    await cloud.connect(other);
    await other.goto("/");
    await expect(other.getByText("Sync now")).toBeVisible();
    await other.goto(url);
    await ready(other);
    expect(await tracks(other)).toBe(1);
    await other.getByRole("button", { name: "File history" }).click();
    const dialog = other.getByRole("dialog", { name: /File history/ });
    await expect(dialog.locator("li.state")).toHaveCount(2);
    await expect(dialog.locator("li.state").last()).toContainText("Cloud only");
    await dialog.locator("li.state").last().getByRole("button", { name: "Listen" }).click();
    await other.waitForURL(/\/history\/[\w-]+$/);
    await expect.poll(() => tracks(other)).toBe(3);

    // Without network, the first device restores it: the cloud learns of it once it is back
    test.info().annotations.push({ type: "expect-errors" });
    cloud.available = false;
    await page.getByRole("button", { name: "File history" }).click();
    await Promise.all([page.waitForEvent("load"), page.getByRole("dialog", { name: /File history/ }).locator("li.state").last().getByRole("button", { name: "Restore" }).click()]);
    await expect.poll(() => tracks(page)).toBe(3);
    expect(cloud.history.length).toBe(2);
    cloud.available = true;
    await page.reload();
    await expect.poll(() => cloud.history.length).toBe(3);
    const restored = cloud.history.find((row) => row.origin === "restored")!;
    expect(restored.restored_from).toBe(original.id);
    // The song row goes after its entries
    await expect.poll(() => cloud.songs[0].entry).toBe(restored.id);
    // Same content, same file: nothing new was uploaded for it
    expect(file(restored)).toBe(file(original));
    await other.close();
});
