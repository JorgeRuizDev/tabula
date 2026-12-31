import type { Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { expect, test } from "./fixtures.ts";
import { browserLibrary, chooseAction } from "./helpers.ts";

const section = (page: Page) => page.getByRole("region", { name: "Local Storage" });
const row = (page: Page, name: string) => section(page).getByRole("listitem").filter({ hasText: name });

async function add(page: Page) {
    await page.goto("/new-tab");
    await page.locator('input[type="file"]').setInputFiles({ name: "demo.gp", mimeType: "application/octet-stream", buffer: readFileSync("tests/e2e/fixtures/backing.gp") });
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await page.getByRole("button", { name: "Add to library", exact: true }).click();
    await page.waitForURL(/\/tab\/[\w-]+$/);
}

test("CA-R72 local storage shows what it keeps and cleans only what was asked", async ({ page }) => {
    let accept = true;
    const questions: string[] = [];
    await browserLibrary(page, false, (dialog) => {
        questions.push(dialog.message());
        return accept ? dialog.accept() : dialog.dismiss();
    });
    await add(page);
    await add(page);
    await page.goto("/");
    await page.getByLabel("New list name").fill("Repaso");
    await page.getByRole("button", { name: "Create" }).first().click();
    const songs = page.locator(".home-col-tablist .song-row");
    await chooseAction(songs.first(), "Lists…");
    await page.getByRole("dialog", { name: /Lists with/ }).getByLabel("Repaso").check();
    await page.getByRole("button", { name: "Done" }).click();
    await chooseAction(songs.first(), "Move to trash");
    await expect(songs).toHaveCount(1);
    // In the place of a real voice, which takes 63 MB
    await page.evaluate(async () => {
        const model = "https://huggingface.co/rhasspy/piper-voices/resolve/main/es/es_ES/davefx/medium/es_ES-davefx-medium.onnx";
        const models = await caches.open("tabula-voice-models");
        await models.put(model, new Response(new Uint8Array(2_000_000)));
        await models.put(model + ".json", new Response("{}"));
        await (await caches.open("tabula-voice-speech")).put("/voice/1/x/hola", new Response(new Uint8Array(5000)));
    });

    await page.goto("/settings");
    await expect(row(page, "Library")).toContainText("1 tab,");
    await expect(row(page, "Library").getByRole("button")).toHaveCount(0);
    await expect(row(page, "Cue voice")).toContainText("2.0 MB");
    await expect(row(page, "Spoken cues")).toContainText("5 KB");

    accept = false;
    await page.getByRole("button", { name: "Empty trash" }).click();
    expect(questions.at(-1)).toContain("cannot be undone");
    await expect(row(page, "Trash")).toContainText("1 tab");
    accept = true;
    await page.getByRole("button", { name: "Empty trash" }).click();
    await expect(row(page, "Trash")).toHaveCount(0);
    await expect(row(page, "Cue voice")).toHaveCount(1);
    await page.getByRole("button", { name: "Remove voice" }).click();
    await expect(row(page, "Cue voice")).toHaveCount(0);
    await expect(row(page, "Spoken cues")).toHaveCount(1);
    await page.getByRole("button", { name: "Clear spoken cues" }).click();
    await expect(section(page).getByRole("listitem")).toHaveCount(1);
    await section(page).screenshot({ path: test.info().outputPath("storage.png") });

    // The other tab still opens and the list lost only the reference
    await page.goto("/");
    await expect(page.getByRole("link", { name: "Repaso 0" })).toBeVisible();
    await expect(songs).toHaveCount(1);
    await songs.first().locator(".info").click();
    await page.waitForFunction(() => !!window.api?.score?.masterBars.length);
});
