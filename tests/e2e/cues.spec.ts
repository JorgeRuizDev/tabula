// Cues in the browser (F23), with score A: bar 5 starts at 8 s.
import { readFileSync } from "node:fs";
import type { EmittedCue } from "../../src/features/cues/cue-player.ts";
import type { Locator } from "@playwright/test";
import { expect, type Page, test } from "./fixtures.ts";
import { browserLibrary, chooseAction, chooseBar, extendLoopTo, saveEditor } from "./helpers.ts";

// With this class alphaTab takes Deno for a browser and fails while loading.
delete (globalThis as { Window?: unknown }).Window;
const { scoreA } = await import("./study.ts");

declare global {
    interface Window {
        cuePlayer: { log: EmittedCue[]; lap: number; clock: { now(): number; beat(at: number, level: number, accent: boolean): () => void } };
        beats: number[];
    }
}

/** A recording of a tone. */
function clip(seconds: number): Buffer {
    const rate = 22050;
    const samples = Math.round(rate * seconds);
    const wav = Buffer.alloc(44 + samples * 2);
    wav.write("RIFF", 0);
    wav.writeUInt32LE(36 + samples * 2, 4);
    wav.write("WAVEfmt ", 8);
    wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20);
    wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(rate, 24);
    wav.writeUInt32LE(rate * 2, 28);
    wav.writeUInt16LE(2, 32);
    wav.writeUInt16LE(16, 34);
    wav.write("data", 36);
    wav.writeUInt32LE(samples * 2, 40);
    for (let i = 0; i < samples; i++) {
        wav.writeInt16LE(Math.round(8000 * Math.sin(i / 8)), 44 + i * 2);
    }
    return wav;
}

/** In the place of Piper: a voice of 0.6 s, or 5 s for a text that says so. */
const fakeVoice = `
const MODEL = "https://huggingface.co/rhasspy/piper-voices/resolve/main/es/es_ES/davefx/medium/es_ES-davefx-medium.onnx.json";
self.onmessage = async ({ data: { request, cmd, text } }) => {
    if (cmd === "install") {
        self.postMessage({ request, progress: 0.5 });
        await (await caches.open("tabula-voice-models")).put(MODEL, new Response("{}"));
        return self.postMessage({ request, result: true });
    }
    const samples = Float32Array.from({ length: 22050 * (text.includes("larga") ? 5 : 0.6) }, (_, i) => Math.sin(i / 10) / 4);
    self.postMessage({ request, result: { samples, sampleRate: 22050 } });
};`;

async function importFile(page: Page, name: string, buffer: Buffer) {
    await page.goto("/new-tab");
    await page.locator('input[type="file"]').setInputFiles({ name, buffer, mimeType: "application/octet-stream" });
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await page.getByRole("button", { name: "Add to library", exact: true }).click();
    await page.waitForURL(/\/tab\/[\w-]+$/);
    await ready(page);
}

const ready = (page: Page) => page.waitForFunction(() => window.api?.player?.isReadyForPlayback && window.api.boundsLookup?.isFinished);
/** In the editor, under its tool */
const panel = (page: Page) => page.getByRole("group", { name: "Cues", exact: true });
const banner = (page: Page) => page.getByRole("status", { name: "Cues" });
const log = (page: Page) => page.evaluate(() => window.cuePlayer.log);
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

/** The page writes the cues a moment after they change. */
const saved = (page: Page, count: number) =>
    expect.poll(() =>
        page.evaluate(() =>
            new Promise<number>((resolve) => {
                const opening = indexedDB.open("tabula-library");
                opening.onsuccess = () => {
                    const db = opening.result;
                    const all = db.transaction("songs").objectStore("songs").getAll();
                    all.onsuccess = () => {
                        db.close();
                        resolve(all.result[0].data.cues.length);
                    };
                };
            })
        )
    ).toBe(count);

async function openCues(page: Page) {
    if (!await panel(page).isVisible()) {
        await button(page, "Configure Cues").click();
    }
}

async function addCue(page: Page, bar: number, label: string) {
    await openCues(page);
    await chooseBar(page, bar);
    await panel(page).getByRole("textbox", { name: "New cue" }).fill(label);
    await panel(page).getByRole("button", { name: `Add at bar ${bar}` }).click();
    await expect(panel(page).getByRole("group", { name: `Edit ${label}` })).toBeVisible();
}

const field = (page: Page, name: string) => panel(page).getByRole("group", { name: /^Edit / }).getByLabel(name, { exact: true });
/** Fields kept in the dialog of the advanced options */
const ADVANCED = new Set(["Beat", "For", "Before", "Unit", "Volume (%)", "Laps", "On", "Tone if there is no voice"]);

/** Does something with a field of the open cue, opening its advanced options when it is there, and closing them */
async function onField(page: Page, name: string, act: (field: Locator) => Promise<unknown>) {
    const isAdvanced = ADVANCED.has(name);
    if (isAdvanced) await panel(page).getByRole("button", { name: "Advanced options" }).click();
    await act(field(page, name));
    if (isAdvanced) await panel(page).getByRole("dialog", { name: /^Advanced options for / }).getByRole("button", { name: "Done" }).click();
}

async function setField(page: Page, name: string, value: string) {
    await onField(page, name, async (field) => {
        await field.fill(value);
        await field.blur();
    });
}

/** The time of the audio clock when the music gets to a position, from what the player says for a while. */
async function musicReaches(page: Page, tick: number, targetMs: number): Promise<number> {
    return page.evaluate(({ tick, targetMs }) =>
        new Promise<number>((resolve) => {
            const origins: number[] = [];
            const timer = setInterval(() => {
                const position = window.api.tickPosition;
                // Before bar 5 there is a single tempo of 120
                if (window.api.playerState === 1 && position > 960 && position < 15360) {
                    origins.push(window.cuePlayer.clock.now() - (position / 1920) * 1000 / window.api.playbackSpeed);
                }
                if (position >= tick) {
                    clearInterval(timer);
                    // The position is told in steps, so it is only ever late
                    resolve(Math.min(...origins) + targetMs / window.api.playbackSpeed);
                }
            }, 5);
        }), { tick, targetMs });
}

test("CA-R63 a clip of 0.7 s starts 1 s before bar 5, and 1.333 s at 75 % @timing", async ({ page }) => {
    // Two plays of the music, at 100 and at 75 %
    test.setTimeout(60_000);
    await browserLibrary(page);
    await importFile(page, "a.gp", Buffer.from(scoreA()));
    await addCue(page, 5, "Entra el bajo");
    await expect(field(page, "Clicks before")).toHaveValue("4");
    await expect(field(page, "Before")).toHaveValue("6");
    await setField(page, "Before", "2");
    await panel(page).getByLabel("Your own recording").setInputFiles({ name: "voz.wav", mimeType: "audio/wav", buffer: clip(0.7) });
    await expect(panel(page)).toContainText("From bar 4, beat 3 · 1.0 s before · voice of 0.7 s · 0.3 s free");
    // Played out of the editor, where the speed can be chosen
    await saveEditor(page);
    await panel(page).getByRole("button", { name: "Close" }).click();

    for (const [speed, lead] of [[100, 1000], [75, 4000 / 3]]) {
        await page.locator("#speed").fill(String(speed));
        await page.locator("#speed").press("Enter");
        await page.waitForFunction((speed) => window.api.playbackSpeed === speed / 100, speed);
        await button(page, "Return to the start").click();
        await page.evaluate(() => {
            const { log, clock } = window.cuePlayer;
            log.length = 0;
            window.beats = [];
            const beat = Object.getPrototypeOf(clock).beat;
            clock.beat = function (at, ...more) {
                window.beats.push(at);
                return beat.call(this, at, ...more);
            };
        });
        await button(page, "Play").click();
        const target = await musicReaches(page, 15400, 8000);
        const [cue, ...others] = await log(page);
        await button(page, "Pause").click();
        console.log(`CA-R63 at ${speed} %: ${(target - cue.at).toFixed(0)} ms before, voice of ${cue.durationMs.toFixed(0)} ms`);
        expect(others).toEqual([]);
        // Four clicks, one per beat up to the change
        const beats = await page.evaluate(() => window.beats);
        console.log(`Clicks: ${beats.map((at) => (target - at).toFixed(0)).join(", ")} ms before`);
        expect(beats).toHaveLength(4);
        beats.forEach((at, i) => expect(Math.abs(target - at - (4 - i) * 50000 / speed)).toBeLessThan(60));
        expect(cue.sound).toBe("voice");
        expect(Math.abs(target - cue.at - lead)).toBeLessThan(60);
        expect(Math.abs(cue.durationMs - 700)).toBeLessThan(5);
    }
});

test("CA-R51 the guide, its text and its editor", async ({ page }) => {
    await browserLibrary(page);
    await page.route("**/voice-worker*.js", (route) => route.fulfill({ contentType: "text/javascript", body: fakeVoice }));
    await importFile(page, "a.gp", Buffer.from(scoreA()));
    await addCue(page, 1, "Respira");
    await setField(page, "Before", "0");
    await onField(page, "Tone if there is no voice", (field) => field.check());
    await addCue(page, 5, "Entra el bajo");
    await onField(page, "For", (field) => field.selectOption("Bajo"));
    // Nothing is downloaded until it is asked for
    await expect(panel(page)).toContainText("The voice is not ready");
    await panel(page).getByRole("button", { name: /Download voice/ }).click();
    await expect(panel(page)).toContainText("voice of 0.6 s");
    await panel(page).getByRole("button", { name: "Listen to Entra el bajo" }).click();

    // Move, duplicate, turn off, delete and undo
    // Another bar: chosen on the score, then the cue is used there and taken from the old one
    await chooseBar(page, 4);
    await panel(page).getByRole("button", { name: /^Entra el bajo/ }).click();
    await panel(page).getByRole("button", { name: "Use at bar 4" }).click();
    await panel(page).getByRole("button", { name: "Remove from bar 5" }).click();
    await onField(page, "Beat", (field) => field.selectOption("Beat 2"));
    await expect(panel(page).locator("li", { hasText: "Entra el bajo" })).toContainText("4 · Bajo");
    await expect(field(page, "Beat").locator("option:checked")).toHaveText("Beat 2");
    // In the advanced options: the copy is opened instead
    await panel(page).getByRole("button", { name: "Advanced options" }).click();
    await panel(page).getByRole("button", { name: "Duplicate" }).click();
    const rows = panel(page).locator("li", { hasText: "Entra el bajo" });
    await expect(rows).toHaveCount(2);
    await onField(page, "On", (field) => field.uncheck());
    await expect(rows.last()).toContainText("off");
    await panel(page).getByRole("button", { name: "Delete" }).click();
    await expect(rows).toHaveCount(1);
    await page.getByRole("group", { name: "Edit history" }).getByRole("button", { name: "Undo" }).click();
    await expect(rows).toHaveCount(2);
    await saveEditor(page);
    await saved(page, 3);
    await page.reload();
    await ready(page);
    await openCues(page);
    await expect(rows).toHaveCount(2);
    await saveEditor(page);
    await panel(page).getByRole("button", { name: "Close" }).click();

    // The line is hidden and the voice is heard, also with the bass muted
    await expect(banner(page)).toBeHidden();
    await page.locator(".track-selector button").click();
    const guide = page.getByRole("group", { name: "Guide", exact: true });
    await page.getByRole("group", { name: "Bajo", exact: true }).getByRole("button", { name: "Mute" }).click();
    await guide.getByRole("button", { name: "Show" }).click();
    await expect(page.locator(".cue-mark")).toHaveText(["Respira"]);
    await guide.getByRole("button", { name: "Mute" }).click();
    await expect(guide.getByRole("button", { name: "Mute" })).toHaveAttribute("aria-pressed", "true");
    // The button of the bar is the same switch, and says how many there are
    await expect(button(page, "Cues")).toHaveAttribute("aria-pressed", "false");
    await expect(button(page, "Configure Cues")).toContainText("3");
    await button(page, "Play").click();
    // Muting the guide keeps the text
    await expect(banner(page)).toContainText("Respira");
    await expect(banner(page)).toContainText("Entra el bajo");
    const events = await log(page);
    expect(events.map(({ label, sound }) => [label, sound])).toEqual([["Respira", "tone"], ["Entra el bajo", "voice"]]);
});

test("CA-R52 CA-R56 laps, a pause and the count-in", async ({ page }) => {
    await browserLibrary(page);
    await importFile(page, "a.gp", Buffer.from(scoreA()));
    await addCue(page, 1, "Vuelta");
    await setField(page, "Before", "2");
    await onField(page, "Say it aloud", (field) => field.uncheck());
    await onField(page, "Tone if there is no voice", (field) => field.check());
    await addCue(page, 2, "Segunda");
    await setField(page, "Before", "2");
    await onField(page, "Say it aloud", (field) => field.uncheck());
    await onField(page, "Tone if there is no voice", (field) => field.check());
    await setField(page, "Laps", "2");
    await saveEditor(page);
    await panel(page).getByRole("button", { name: "Close" }).click();
    await button(page, "Return to the start").click();
    await button(page, "Loop").click();
    await extendLoopTo(page, 2);

    await button(page, "Play").click();
    // The first time there is no room before the bar: it is shown
    await expect.poll(() => log(page).then((events) => events.map(({ lap, label, sound }) => [lap, label, sound]))).toEqual([[1, "Vuelta", "none"]]);
    await expect(banner(page)).toContainText("Vuelta");
    // The second one comes at the end of the lap before, and a pause after it does not repeat it
    await page.waitForFunction(() => window.cuePlayer.log.length >= 2);
    expect(await log(page)).toHaveLength(2);
    await button(page, "Pause").click();
    await button(page, "Play").click();
    await expect.poll(() => log(page).then((events) => events.map(({ lap, label, sound }) => [lap, label, sound]))).toEqual([[1, "Vuelta", "none"], [2, "Vuelta", "tone"], [2, "Segunda", "tone"]]);
    await button(page, "Pause").click();

    // With a count the cue sounds during it, two beats before the music
    await button(page, "Return to the start").click();
    await page.evaluate(() => window.cuePlayer.log.length = 0);
    await button(page, "Count in").click();
    await button(page, "Play").click();
    await expect.poll(() => log(page).then((events) => events.map(({ label, sound, at, targetAt }) => [label, sound, Math.round(targetAt - at)]))).toEqual([["Vuelta", "tone", 1000]]);
    expect(await page.evaluate(() => window.api.playerState)).toBe(0);
});

test("CA-R60 CA-R65 a project keeps its cues and a mix travels alone", async ({ page }) => {
    await browserLibrary(page);
    await importFile(page, "a.gp", Buffer.from(scoreA()));
    await addCue(page, 5, "Entra el bajo");
    await setField(page, "Laps", "2");
    await setField(page, "Volume (%)", "60");
    await panel(page).getByLabel("Your own recording").setInputFiles({ name: "voz.wav", mimeType: "audio/wav", buffer: clip(0.7) });
    await expect(panel(page)).toContainText("Your recording: voz.wav");
    await addCue(page, 2, "Respira");
    await onField(page, "On", (field) => field.uncheck());
    await saveEditor(page);
    await panel(page).getByRole("button", { name: "Close" }).click();

    await page.locator(".track-selector button").click();
    await page.getByRole("switch", { name: "Track pan" }).click();
    const pan = page.getByLabel("Pan of Guitarra");
    await pan.fill("-60");
    const pending = page.waitForEvent("download");
    await button(page, "Export mix").click();
    const mix = JSON.parse(readFileSync(await (await pending).path(), "utf8"));
    const load = (data: object) => page.getByLabel("Mix file").setInputFiles({ name: "a.mezcla.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(data)) });
    const key = Object.keys(mix.pan)[0];
    await load({ ...mix, pan: { ...mix.pan, [key]: 101 } });
    await expect(page.getByText("Nothing was changed")).toBeVisible();
    await expect(pan).toHaveValue("-60");
    await load({ ...mix, version: 1, pan: undefined });
    await expect(pan).toHaveValue("0");
    await load(mix);
    await expect(pan).toHaveValue("-60");

    await page.goto("/");
    const download = page.waitForEvent("download");
    await chooseAction(page.locator(".song-row"), "Song with media (GPC)");
    const gpc = readFileSync(await (await download).path());
    // Another browser
    await page.evaluate(() => indexedDB.deleteDatabase("tabula-library"));
    await importFile(page, "a.gpc", gpc);
    await openCues(page);
    await expect(panel(page).locator("li")).toHaveCount(2);
    await panel(page).getByRole("button", { name: /^Entra el bajo/ }).click();
    await expect(field(page, "Laps")).toHaveValue("2");
    await expect(field(page, "Volume (%)")).toHaveValue("60");
    await expect(panel(page)).toContainText("voice of 0.7 s");
    await expect(panel(page).locator("li", { hasText: "Respira" })).toContainText("off");
});

test("CA-R63 a phrase that does not fit, and two at once", async ({ page }) => {
    await browserLibrary(page);
    await page.route("**/voice-worker*.js", (route) => route.fulfill({ contentType: "text/javascript", body: fakeVoice }));
    await importFile(page, "a.gp", Buffer.from(scoreA()));
    await addCue(page, 3, "Una frase muy larga");
    await panel(page).getByRole("button", { name: /Download voice/ }).click();
    await expect(panel(page)).toContainText("The voice does not fit before its place. Only the clicks will sound.");
    await panel(page).getByRole("button", { name: "Start earlier" }).click();
    await expect(field(page, "Before")).toHaveValue("10");
    await expect(field(page, "Unit")).toHaveValue("beats");
});

test("CA-R61 CA-R62 cues go to a Guitar Pro score and come back once", async ({ page }) => {
    await browserLibrary(page);
    await importFile(page, "a.gp", Buffer.from(scoreA()));
    await addCue(page, 5, "Entra el bajo");
    await onField(page, "For", (field) => field.selectOption("Bajo"));
    await addCue(page, 5, "Sube el volumen");
    await addCue(page, 2, "Respira");
    await onField(page, "Beat", (field) => field.selectOption({ label: "Beat 2 & (triplet)" }));
    // Exported out of the editor
    await saveEditor(page);
    await panel(page).getByRole("button", { name: "Close" }).click();

    const dialog = page.getByRole("dialog", { name: "Export" });
    const save = async (name: string) => {
        const pending = page.waitForEvent("download");
        await dialog.getByRole("button", { name }).click();
        const file = await pending;
        await expect(dialog).toBeHidden();
        return { name: file.suggestedFilename(), bytes: readFileSync(await file.path()) };
    };
    const open = () => page.getByRole("button", { name: "Export", exact: true }).click();
    await open();
    await expect(dialog).toContainText("3 cues · 2 for everyone · 1 for a track");
    await dialog.getByLabel(/^Score with the cues/).check();
    await expect(dialog).toContainText("3 in their exact place · 0 moved to a close one · 0 left out");
    await expect(dialog).toContainText("are the same as in the original");
    await dialog.getByLabel("Write the cues").selectOption("In a silent track of their own");
    const gp = await save("Save score");
    expect(gp.name).toBe("Patio de sal.gp");

    await open();
    await dialog.getByLabel(/^Score with the cues/).check();
    await dialog.getByLabel("Write the cues").selectOption("Next to the part they are for");
    // Bar 2 of the guitar has no beat there
    await expect(dialog).toContainText("2 in their exact place · 1 moved to a close one");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();

    await open();
    await dialog.getByLabel(/^Include a copy/).check();
    await expect(dialog).toContainText("3 in their exact place");
    const gpc = await save("Save project");

    // The same score again adds nothing
    await openCues(page);
    await panel(page).getByRole("button", { name: "Import from score…" }).click();
    await expect(panel(page)).toContainText("no texts that start with [cue]");
    await panel(page).getByLabel("Score with cues").setInputFiles({ name: "b.gp", mimeType: "application/octet-stream", buffer: gp.bytes });
    await expect(panel(page)).toContainText("already here");
    await panel(page).getByRole("button", { name: /^Respira/ }).click();
    await panel(page).getByRole("button", { name: "Delete" }).click();
    await panel(page).getByLabel("Score with cues").setInputFiles({ name: "b.gp", mimeType: "application/octet-stream", buffer: gp.bytes });
    await expect(panel(page).getByRole("form", { name: "Cues found" }).getByRole("checkbox")).toHaveCount(1);
    await panel(page).getByRole("button", { name: "Add chosen" }).click();
    await expect(panel(page).locator("li")).toHaveCount(3);

    // The project brings its own cues, not those of the copy. The score offers its texts.
    for (const [name, bytes] of [["a.gpc", gpc.bytes], ["b.gp", gp.bytes]] as const) {
        await importFile(page, name, bytes);
        await openCues(page);
        await expect(panel(page).locator("li")).toHaveCount(3);
        await expect(panel(page).locator("li", { hasText: "Entra el bajo" })).toContainText("Bajo");
        await expect(panel(page).locator("li", { hasText: "Con fuerza" })).toHaveCount(0);
    }
    // A file that is not a project
    await page.goto("/new-tab");
    await page.locator('input[type="file"]').setInputFiles({ name: "falso.gpc", mimeType: "application/octet-stream", buffer: gp.bytes });
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await expect(page.getByText(/Missing GPC manifest/)).toBeVisible();
});
