// The rehearsal screen of a song of the browser: chords, cursor, corner, settings and top bar (R68, R74, R75).
import { expect, type Page, test } from "./fixtures.ts";
import { browserLibrary, playerState, tickPosition } from "./helpers.ts";

// With this class alphaTab takes Deno for a browser and fails while loading.
delete (globalThis as { Window?: unknown }).Window;
const { chordScore, mutedScore, scoreA, study, sungScore } = await import("./study.ts");

declare global {
    interface Window {
        /** What was written on the score */
        texts: { text: string; left: number; right: number; y: number }[];
    }
}

async function importFile(page: Page, name: string, data: Uint8Array) {
    await page.goto("/new-tab");
    await page.locator('input[type="file"]').setInputFiles({ name, buffer: Buffer.from(data), mimeType: "application/octet-stream" });
    await button(page, "Import").click();
    await button(page, "Add to library").click();
    await page.waitForURL(/\/tab\/[\w-]+$/);
    await ready(page);
}

const ready = (page: Page) => page.waitForFunction(() => window.api?.player?.isReadyForPlayback && window.api.boundsLookup?.isFinished);
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

test("CA-R75 a chord of the tab shows its fingering without touching the music", async ({ page }) => {
    await browserLibrary(page);
    await importFile(page, "a.gp", chordScore());
    const chord = (name: string) => button(page, `${name}, bar 1: view fingering`);
    const open = page.getByRole("region", { name: /^Fingering of/ });
    await expect(page.locator(".chord-marks button")).toHaveCount(3);

    // The button is over the name, right above its notes
    const place = await page.evaluate(() => {
        const bounds = window.api.boundsLookup!.findBeat(window.api.score!.tracks[0].staves[0].bars[0].voices[0].beats[1])!;
        const surface = document.querySelector(".at-surface")!.getBoundingClientRect();
        return { x: surface.x + bounds.onNotesX, y: surface.y + bounds.visualBounds.y };
    });
    const box = (await chord("Em").boundingBox())!;
    expect(Math.abs(box.x + box.width / 2 - place.x)).toBeLessThan(12);
    expect(place.y - box.y).toBeGreaterThan(0);
    expect(place.y - box.y).toBeLessThan(60);

    await button(page, "Play").click();
    await expect.poll(() => tickPosition(page)).toBeGreaterThan(960);
    const before = await tickPosition(page);
    await chord("Am").click();
    await expect(open).toContainText("Diagram of the score");
    await expect(open.getByRole("img")).toHaveAccessibleName("Frets from the lowest string: muted, 0, 2, 2, 1, 0");
    await chord("Em").click();
    await expect(open).toHaveCount(1);
    await expect(open).toContainText("Em");
    await expect(open).toContainText("Notes of the tab");
    // Pressed, it stays when the pointer leaves
    await page.mouse.move(5, 300);
    await expect(open).toContainText("Em");
    await chord("Em").click();
    await expect(open).toHaveCount(0);
    // Passing over the name is enough to see it
    await page.mouse.move(5, 300);
    await chord("Am").hover();
    await expect(open).toContainText("Am");
    await page.mouse.move(5, 300);
    await expect(open).toHaveCount(0);
    // With the keyboard
    await chord("G7#5b9").focus();
    await page.keyboard.press("Enter");
    await expect(open).toHaveCount(1);
    await expect(open).toContainText("Fingering not available");
    await page.keyboard.press("Escape");
    await expect(open).toHaveCount(0);
    await chord("Am").click();
    await chord("Am").click();
    await expect(open).toHaveCount(0);
    expect(await playerState(page)).toBe(1);
    expect(await tickPosition(page)).toBeGreaterThan(before);
});

test("CA-R74 the cursor slides from note to note, turns back only at the lap and stops with the music", { tag: "@timing" }, async ({ page }) => {
    await browserLibrary(page);
    await importFile(page, "a.gp", study());
    await button(page, "Strumming").click();
    // From the middle of bar 5 to the middle of bar 6, in the same line
    await page.evaluate(() => window.api.playbackRange = { startTick: 6 * 3840 + 1920, endTick: 7 * 3840 + 1919 });
    await button(page, "Loop").click();
    await page.locator("#speed").fill("50");
    await page.locator("#speed").press("Enter");
    await button(page, "Return to the start").click();
    await page.evaluate(() => {
        const places: number[] = (window as unknown as { places: number[] }).places = [];
        const look = () => {
            const box = document.querySelector(".at-cursor-beat")!.getBoundingClientRect();
            places.push(box.x + box.width / 2);
            requestAnimationFrame(look);
        };
        look();
    });
    await button(page, "Play").click();
    await page.waitForTimeout(6500);
    // Stopping puts it back on the note
    const places = await page.evaluate(() => (window as unknown as { places: number[] }).places.slice());
    await button(page, "Pause").click();
    await page.waitForTimeout(200);
    const steps = places.slice(1).map((x, i) => x - places[i]);
    const width = Math.max(...places) - Math.min(...places);
    const back = steps.filter((step) => step < -2);
    console.log(`Cursor: ${places.length} frames, ${width.toFixed(0)} px, longest step ${Math.max(...steps).toFixed(1)} px, back ${back.map(Math.round)}`);
    expect(back).toHaveLength(1);
    expect(back[0]).toBeLessThan(-width / 2);
    // A jump would be of a whole note
    expect(Math.max(...steps)).toBeLessThan(width / 8);
    const stopped = await page.evaluate(() => (window as unknown as { places: number[] }).places.at(-1));
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => (window as unknown as { places: number[] }).places.at(-1))).toBe(stopped);

    // It covers a note and lets see it
    const cursor = page.locator(".at-cursor-beat");
    const color = await cursor.evaluate((element) => getComputedStyle(element).backgroundColor);
    expect(Number(/[\d.]+(?=\)$)/.exec(color)![0])).toBeLessThan(0.5);
    expect((await cursor.boundingBox())!.width).toBeGreaterThan(15);
});

test("CA-R74 the line of the strumming guide goes on into the next bar without stopping", { tag: "@timing" }, async ({ page }) => {
    await browserLibrary(page);
    await importFile(page, "a.gp", study());
    await button(page, "Strumming").click();
    expect((await page.locator(".strum-guide .cursor").boundingBox())!.width).toBeLessThan(5);
    await button(page, "Play").click();
    await page.waitForFunction(() => window.api.tickPosition > 960);
    const places = await page.evaluate(async () => {
        const places: number[][] = [];
        const start = performance.now();
        while (performance.now() - start < 5000) {
            await new Promise(requestAnimationFrame);
            places.push([performance.now(), parseFloat(document.querySelector<HTMLElement>(".strum-guide .cursor")!.style.left)]);
        }
        return places;
    });
    let since = places[0][0];
    let still = 0;
    let laps = 0;
    places.slice(1).forEach(([time, left], i) => {
        if (left !== places[i][1]) since = time;
        still = Math.max(still, time - since);
        if (left < places[i][1] - 50) laps++;
    });
    console.log(`Strumming line: ${laps} bars, still for ${still.toFixed(0)} ms at most`);
    expect(laps).toBeGreaterThanOrEqual(2);
    // It waited half a step at the end of each bar
    expect(still).toBeLessThan(100);
});

test("CA-R68 bars per line, lyrics and paper change at once and keep the place", async ({ page }) => {
    await browserLibrary(page);
    await page.setViewportSize({ width: 1920, height: 1000 });
    await importFile(page, "a.gp", study());
    await page.evaluate(() => window.api.tickPosition = 5 * 3840);
    const place = await tickPosition(page);
    const lines = () => page.evaluate(() => window.api.boundsLookup?.isFinished ? window.api.boundsLookup!.staffSystems.map(({ bars }) => bars.length) : []);
    expect((await lines())[0]).toBeGreaterThan(4);
    await button(page, "Settings").click();
    const settings = page.getByRole("dialog", { name: "Settings" });
    await settings.getByLabel("Bars per line").selectOption("4");
    await expect.poll(lines).toEqual(Array(6).fill(4));
    await settings.getByLabel("Bars per line").selectOption("As many as fit");
    await expect.poll(async () => (await lines())[0]).toBeGreaterThan(4);
    await settings.getByLabel("Zoom").selectOption("150%");
    await expect.poll(() => page.evaluate(() => window.api.settings.display.scale)).toBe(1.5);
    await settings.getByRole("button", { name: /^Dark paper/ }).click();
    await expect(page.locator(".rehearsal")).not.toHaveClass(/light/);
    await settings.getByLabel("Notation").selectOption("Horizontal tab");
    const rows = () => page.evaluate(() => new Set(window.api.boundsLookup?.staffSystems.map(({ realBounds }) => realBounds.y)).size);
    await expect.poll(rows).toBe(1);
    await settings.getByLabel("Notation").selectOption("Tablature");
    await expect.poll(rows).toBeGreaterThan(1);
    // alphaTab rounds the time, which may be a tick away
    expect(Math.abs(await tickPosition(page) - place)).toBeLessThanOrEqual(1);
    await page.keyboard.press("Escape");
    await expect(settings).toBeHidden();
    await expect(button(page, "Settings")).toBeFocused();
    await page.reload();
    await ready(page);
    await expect(page.locator(".rehearsal")).not.toHaveClass(/light/);
    expect(await page.evaluate(() => window.api.settings.display.scale)).toBe(1.5);
});

test("the lyrics of the voice are over the guitar, apart, and the sections are where the position says", async ({ page }) => {
    // The score is a canvas
    await page.addInitScript(() => {
        window.texts = [];
        const { fillText } = CanvasRenderingContext2D.prototype;
        CanvasRenderingContext2D.prototype.fillText = function (text, x, y, ...rest) {
            const half = this.measureText(text).width / 2;
            window.texts.push({ text, left: x - half, right: x + half, y });
            return fillText.call(this, text, x, y, ...rest);
        };
    });
    await browserLibrary(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await importFile(page, "a.gp", sungScore());
    expect(await page.evaluate(() => window.api.tracks.map(({ name }) => name))).toEqual(["Guitarra"]);
    const words = ["Voy", "bus-", "can-", "do", "luz", "que", "se", "fue"];
    await expect.poll(() => page.evaluate(() => window.texts.some(({ text }) => text === "fue"))).toBe(true);
    const boxes = (await page.evaluate(() => window.texts)).filter(({ text }) => words.includes(text)).slice(-words.length);
    expect(boxes.map(({ text }) => text)).toEqual(words);
    boxes.slice(1).forEach(({ left, y }, i) => {
        expect(left - boxes[i].right).toBeGreaterThan(5);
        expect(y).toBe(boxes[0].y);
    });

    // Their margins moved the ones on the right
    for (const part of [2, 8, 14]) {
        await page.evaluate((bar) => window.api.tickPosition = bar * 3840, (part - 1) * 3);
        const section = (await button(page, `Parte ${part}`).boundingBox())!;
        await expect.poll(async () => Math.abs((await page.locator(".strip .mark").boundingBox())!.x - section.x)).toBeLessThan(2);
    }
});

test("the texts over the tab are not written one over another", async ({ page }) => {
    await page.addInitScript(() => {
        window.texts = [];
        const sheets: CanvasRenderingContext2D[] = [];
        const { fillText } = CanvasRenderingContext2D.prototype;
        CanvasRenderingContext2D.prototype.fillText = function (text, x, y, ...rest) {
            if (!sheets.includes(this)) sheets.push(this);
            const { width } = this.measureText(text);
            const left = this.textAlign === "center" ? x - width / 2 : this.textAlign === "right" ? x - width : x;
            // Each line of bars has its own canvas
            window.texts.push({ text, left, right: left + width, y: y + sheets.indexOf(this) * 10_000 });
            return fillText.call(this, text, x, y, ...rest);
        };
    });
    await browserLibrary(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await importFile(page, "a.gp", mutedScore());
    await expect.poll(() => page.evaluate(() => window.texts.filter(({ text }) => text === "Instrumental").length)).toBeGreaterThanOrEqual(3);
    const words = (await page.evaluate(() => window.texts)).filter(({ text }) => ["Instrumental", "P.M.", "P.H."].includes(text));
    expect(new Set(words.map(({ text }) => text)).size).toBe(3);
    const covered = words.flatMap((a, i) =>
        words.slice(i + 1).filter((b) => a.text !== b.text && Math.abs(a.y - b.y) < 10 && a.left < b.right && b.left < a.right).map((b) => `${a.text} and ${b.text}`)
    );
    // Also in the preview of the import, which is drawn before
    expect(covered).toEqual([]);
});

test("CA-R68 the sections can be read whole: under the pointer, and in a list on small screens", async ({ page }) => {
    await browserLibrary(page);
    await importFile(page, "a.gp", sungScore());
    const strip = page.locator(".strip .song");
    const whole = page.locator(".strip .whole-name strong");
    for (const name of ["Parte 2", "Parte 14"]) {
        await button(page, name).hover();
        await expect(whole).toHaveText(name);
        const [box, limits] = [(await whole.boundingBox())!, (await strip.boundingBox())!];
        expect(box.x).toBeGreaterThanOrEqual(limits.x);
        expect(box.x + box.width).toBeLessThanOrEqual(limits.x + limits.width + 1);
    }
    await page.mouse.move(5, 300);
    await expect(whole).toHaveCount(0);

    await page.setViewportSize({ width: 390, height: 844 });
    const list = page.getByRole("dialog", { name: "Sections" });
    await button(page, "Sections: Parte 1").click();
    await expect(list.getByRole("button")).toHaveCount(14);
    await expect(list.getByRole("button", { name: "Parte 1 Bar 1", exact: true })).toBeFocused();
    // The same button closes it, and Escape too
    await button(page, "Sections: Parte 1").click();
    await expect(list).toHaveCount(0);
    await button(page, "Sections: Parte 1").click();
    await page.keyboard.press("Escape");
    await expect(list).toHaveCount(0);
    await expect(button(page, "Sections: Parte 1")).toBeFocused();

    await button(page, "Sections: Parte 1").click();
    await list.getByRole("button", { name: "Parte 9 Bar 25", exact: true }).click();
    await expect(list).toHaveCount(0);
    await expect(button(page, "Sections: Parte 9")).toBeVisible();
    expect(Math.abs(await tickPosition(page) - 24 * 3840)).toBeLessThan(5);
});

test("CA-R68 the top bar leads to the library, and to the next song of the last view", async ({ page }) => {
    await browserLibrary(page);
    await importFile(page, "a.gp", scoreA());
    // Opened without going through the library there is nothing to go to
    await expect(page.getByRole("link", { name: "Next song" })).toHaveCount(0);
    await button(page, "Favorite").click();
    await expect(button(page, "Favorite")).toHaveAttribute("aria-pressed", "true");
    await button(page, "Lists").click();
    const lists = page.getByRole("dialog", { name: "Lists with Patio de sal" });
    await lists.getByLabel("Name of a new list").fill("Directo");
    await lists.getByRole("button", { name: "Create" }).click();
    await lists.getByLabel("Directo").check();
    await lists.getByRole("button", { name: "Done" }).click();
    await importFile(page, "b.gp", study());

    const nav = page.getByRole("navigation", { name: "Main" });
    await nav.getByRole("link", { name: "Favorites" }).click();
    await expect(page.locator(".song-row")).toHaveCount(1);
    await page.goBack();
    await ready(page);
    await nav.getByRole("link", { name: "Directo" }).click();
    await expect(page.locator(".song-row")).toHaveCount(1);
    await page.goBack();
    await ready(page);
    await page.getByLabel("Search the library").fill("Patio");
    await page.getByLabel("Search the library").press("Enter");
    await expect(page.locator(".song-row")).toHaveCount(1);
    await page.goto("/recent");
    await expect(page.locator(".song-row")).toHaveCount(2);
    await page.locator(".song-row").first().getByRole("link").first().click();
    await ready(page);
    const title = await page.locator("h1").textContent();
    await page.getByRole("link", { name: "Next song" }).click();
    await expect(page.locator("h1")).not.toHaveText(title!);
    await ready(page);
    await expect(page.getByRole("link", { name: "Next song" })).toHaveCount(0);
    await page.getByRole("link", { name: "Previous song" }).click();
    await expect(page.locator("h1")).toHaveText(title!);
    await page.locator(".library-link").click();
    await expect(page).toHaveURL("/recent");
});

test("CA-R68 going down the score the header keeps what is used while playing, and going up brings back the rest", async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 420 });
    await browserLibrary(page);
    await importFile(page, "b.gp", study());
    const header = page.locator(".song-header");
    const scoreTop = () => page.locator(".score-area").evaluate((area) => area.getBoundingClientRect().top + scrollY);
    const before = await scoreTop();
    await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();

    await page.mouse.move(500, 300);
    await page.mouse.wheel(0, 600);
    await expect(header).toHaveClass(/compact/);
    // Over the score, so the score stays where it was
    expect(await scoreTop()).toBe(before);
    await expect(header.locator("h1")).toBeVisible();
    await expect(button(page, "Favorite")).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Main" })).toBeHidden();
    await expect(button(page, "Lists")).toBeHidden();
    await button(page, "Settings").click();
    await expect(page.getByRole("dialog", { name: "Settings" })).toBeInViewport();
    await button(page, "Settings").click();

    await page.mouse.wheel(0, -100);
    await expect(header).not.toHaveClass(/compact/);
    await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
    await expect(button(page, "Lists")).toBeVisible();
});
