import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { brotliCompressSync } from "node:zlib";
import { expect, type Page, test } from "./fixtures.ts";
import { browserLibrary, chooseAction } from "./helpers.ts";

// With this class alphaTab takes Deno for a browser and fails while loading.
delete (globalThis as { Window?: unknown }).Window;
const { exporter, importer, Settings } = await import("@coderline/alphatab");

// Scores A, B and C of specs/05
const GUITAR = "e4 b3 g3 d3 a2 e2";
const DROP_D = "e4 b3 g3 d3 a2 d2";
const guitar = (name: string, tuning: string) => `\\track "${name}" {instrument 25} \\staff{tabs} \\tuning (${tuning}) 5.3.4 5.3.4 5.3.4 5.3.4`;
const scores = {
    A: ["Patio de sal", guitar("Guitarra", GUITAR), '\\track "Bajo" {instrument 33} \\staff{tabs} \\tuning (g2 d2 a1 e1) 3.3.4 3.3.4 3.3.4 3.3.4'],
    B: ["Patio de sal", guitar("Guitarra", DROP_D)],
    B2: ["Patio de sal", guitar("Guitarra", DROP_D), guitar("Segunda", DROP_D)],
    C: ["Bruma", '\\track "Acordes" {instrument 25} \\staff{tabs} \\tuning (e4 b3 g3 d3 a2 e2) r.2{ch "Am"} r.2{ch "C"}'],
};
function file(name: keyof typeof scores) {
    const [title, ...tracks] = scores[name];
    const settings = new Settings();
    const score = importer.ScoreLoader.loadAlphaTex(`\\title "${title}" \\artist "Dúo Índigo"\n${tracks.join("\n")}`, settings);
    return { name: name + ".gp", mimeType: "application/octet-stream", buffer: Buffer.from(new exporter.Gp7Exporter().export(score, settings)) };
}

const list = (page: Page) => page.locator(".home-col-tablist");
const names = (page: Page) => list(page).locator(".song-row .info");
const row = (page: Page, name: string) => list(page).locator(".song-row", { hasText: name });
const nav = (page: Page, name: string | RegExp) => page.getByRole("navigation", { name: "Library" }).getByRole("link", { name }).click();

const choose = (page: Page, name: string, action: string) => chooseAction(row(page, name), action);

/** Import a score, name the arrangement and set the level of its tracks. */
async function add(page: Page, name: "A" | "B" | "C", arrangement: string, levels: string[] = []) {
    await page.goto("/new-tab");
    await page.locator('input[type="file"]').setInputFiles(file(name));
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await page.getByRole("button", { name: "Add to library", exact: true }).click();
    await page.waitForURL(/\/tab\/[\w-]+$/);
    await page.goto(`/tab/${new URL(page.url()).pathname.split("/")[2]}/edit/info`);
    await page.getByLabel("Arrangement name").fill(arrangement);
    for (const [i, level] of levels.entries()) await page.getByRole("group", { name: "Level of each track" }).getByRole("combobox").nth(i).selectOption(level);
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Tab info updated successfully")).toBeVisible();
}

test("CA-R01 CA-R02 CA-R03 search, filters, artist and custom tuning", async ({ page }) => {
    await browserLibrary(page);
    await add(page, "A", "Conjunto", ["intermediate", "beginner"]);
    await add(page, "B", "Estudio", ["beginner"]);
    await add(page, "C", "");
    await page.goto("/");
    const search = page.getByLabel("Search tabs");
    await search.fill("duo indigo");
    await expect(names(page)).toHaveCount(3);
    await expect(row(page, "Bruma")).toContainText("Chords");
    await search.fill("PATIO");
    await expect(names(page)).toHaveText([/Conjunto/, /Estudio/]);

    // The guitar of A is intermediate, but the filters ask for the bass
    await page.getByRole("group", { name: "Instrument" }).getByRole("button", { name: "Bass" }).click();
    await page.getByLabel("Tuning").selectOption("43,38,33,28");
    await page.getByLabel("Level").selectOption("beginner");
    await expect(names(page)).toHaveText([/Conjunto/]);
    await page.getByLabel("Level").selectOption("intermediate");
    await expect(names(page)).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Create or import a tab" })).toBeVisible();
    await page.getByRole("button", { name: "Clear filters" }).click();
    await expect(names(page)).toHaveCount(3);

    // Coming back recovers the search and the position
    await search.fill("patio");
    await page.setViewportSize({ width: 1280, height: 260 });
    await page.evaluate(() => window.scrollTo(0, 150));
    await names(page).filter({ hasText: "Estudio" }).click();
    await page.waitForURL(/\/tab\//);
    await expect(page.getByText("Estudio")).toBeVisible();
    await page.goBack();
    await expect(search).toHaveValue("patio");
    await expect(names(page)).toHaveCount(2);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
    await page.setViewportSize({ width: 1280, height: 720 });

    // B gets a second guitar
    await choose(page, "Estudio", "Details");
    await page.getByRole("link", { name: "Tab file" }).click();
    await page.locator('input[type="file"]').setInputFiles(file("B2"));
    await page.getByRole("button", { name: "Upload" }).click();
    await page.getByRole("button", { name: "Replace score" }).click();
    await page.waitForURL(/\/tab\/[\w-]+$/);
    await page.getByRole("link", { name: "Dúo Índigo" }).click();
    await expect(page.getByRole("heading", { name: "Dúo Índigo" })).toBeVisible();
    await expect(names(page)).toHaveCount(3);
    await page.getByLabel("Tuning").selectOption("custom");
    await expect(page.getByText("from the lowest string to the highest")).toBeVisible();
    await page.getByLabel("String 6 (lowest)").selectOption("38");
    await expect(names(page)).toHaveText([/Estudio/]);
    const matches = row(page, "Estudio").getByRole("list", { name: "Matching tracks" });
    await expect(matches.getByRole("link")).toHaveText(["Guitarra", "Segunda"]);
    // The replaced file keeps the level of the track that was already there
    await expect(matches.getByRole("listitem")).toHaveText([/beginner/, /level unknown/]);
    await matches.getByRole("link", { name: "Segunda" }).click();
    await page.waitForFunction(() => window.api?.tracks?.[0]?.index === 1);
    await page.goBack();
    await expect(names(page)).toHaveText([/Estudio/]);
});

test("the whole row opens the song, and a long band takes one line", async ({ page }) => {
    await browserLibrary(page);
    await add(page, "A", "Conjunto");
    await page.goto("/");
    await expect(row(page, "Conjunto").locator(".wide").nth(1)).toHaveText("Standard");
    await expect(row(page, "Conjunto").locator(".wide").first()).toHaveText("Guitar, bass");
    // The star and the menu do their own thing
    await row(page, "Conjunto").getByLabel(/Favorite/).click();
    await row(page, "Conjunto").getByRole("button", { name: /^More actions/ }).click();
    await expect(row(page, "Conjunto").locator(".menu")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page).toHaveURL("/");
    await row(page, "Conjunto").locator(".wide").last().click();
    await page.waitForURL(/\/tab\/[\w-]+$/);
});

test("the band of the library follows the pointer without moving the list", async ({ page }) => {
    await browserLibrary(page);
    await add(page, "A", "Conjunto");
    await add(page, "C", "");
    await page.goto("/");
    await names(page).filter({ hasText: "Patio" }).click();
    await page.waitForFunction(() => window.api?.player?.isReadyForPlayback);
    await page.getByRole("link", { name: "Library", exact: true }).click();
    const band = page.getByRole("region", { name: "Keep practicing" });
    await expect(band.getByRole("heading")).toHaveText("Patio de sal");
    const top = (await list(page).boundingBox())!.y;
    await row(page, "Bruma").hover();
    await expect(band.getByRole("heading")).toHaveText("Bruma");
    expect((await list(page).boundingBox())!.y).toBe(top);
    await page.mouse.move(5, 5);
    await expect(band.getByRole("heading")).toHaveText("Patio de sal");
});

test("the song opens on the chosen track", async ({ page }) => {
    await browserLibrary(page);
    await add(page, "A", "Conjunto");
    await page.goto("/");
    await names(page).click();
    const shown = (index: number) => page.waitForFunction((index) => window.api?.tracks?.[0]?.index === index, index);
    await shown(0);
    await page.locator(".track-selector .button").click();
    await page.getByRole("button", { name: "Open the song on Bajo" }).click();
    // Looking at another one does not change it
    await page.locator(".track-list").getByRole("button", { name: "Guitarra", exact: true }).click();
    await shown(0);
    await page.goto("/");
    await names(page).click();
    await shown(1);
    // Without it, the last one that was seen
    await page.locator(".track-selector .button").click();
    await page.getByRole("button", { name: "Open the song on Bajo" }).click();
    await page.locator(".track-list").getByRole("button", { name: "Guitarra", exact: true }).click();
    await shown(0);
    await page.reload();
    await shown(0);
});

test("CA-R04 favorites and order", async ({ page }) => {
    await browserLibrary(page);
    await add(page, "A", "Conjunto");
    await add(page, "B", "Estudio");
    await page.goto("/");
    for (const name of ["Conjunto", "Estudio"]) {
        await row(page, name).getByLabel(/Favorite/).click();
        await expect(row(page, name).locator(".fav-active")).toBeVisible();
    }
    await names(page).filter({ hasText: "Conjunto" }).click();
    await page.waitForFunction(() => window.api?.score);
    await page.goto("/favorites");
    await page.getByLabel("Sort by").selectOption("added");
    await expect(names(page)).toHaveText([/Estudio/, /Conjunto/]);
    await page.getByLabel("Sort by").selectOption("opened");
    await expect(names(page)).toHaveText([/Conjunto/, /Estudio/]);
    await page.getByLabel("Search tabs").fill("Estudio");
    await expect(names(page)).toHaveText([/Estudio/]);
    await row(page, "Estudio").getByLabel(/Favorite/).click();
    await expect(names(page)).toHaveCount(0);
    await nav(page, /All tabs/);
    await expect(names(page)).toHaveCount(2);
});

test("CA-R05 lists keep references, and a failure changes nothing", async ({ page }) => {
    await browserLibrary(page);
    await add(page, "A", "Conjunto");
    await add(page, "B", "Estudio");
    await page.goto("/");
    for (const name of ["Primera", "Segunda"]) {
        await page.getByLabel("New list name").fill(name);
        await page.getByRole("navigation", { name: "Library" }).getByRole("button", { name: "Create" }).click();
        await expect(page.getByRole("link", { name: name + " 0" })).toBeVisible();
    }
    const dialog = page.getByRole("dialog", { name: /Lists with/ });
    for (const [name, targets] of [["Conjunto", ["Primera", "Segunda"]], ["Estudio", ["Primera"]]] as const) {
        await choose(page, name, "Lists…");
        for (const target of targets) await dialog.getByLabel(target).check();
        await dialog.getByRole("button", { name: "Done" }).click();
    }
    // It is already there, so it cannot be added again
    await choose(page, "Conjunto", "Lists…");
    await expect(dialog.getByLabel("Primera")).toBeChecked();
    await dialog.getByRole("button", { name: "Done" }).click();

    await nav(page, /Primera 2/);
    await expect(names(page)).toHaveText([/Conjunto/, /Estudio/]);
    await row(page, "Estudio").getByLabel("Move up").click();
    await expect(names(page)).toHaveText([/Estudio/, /Conjunto/]);
    await page.getByRole("button", { name: "Rename list" }).click();
    await page.getByLabel("List name", { exact: true }).fill("Concierto");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("heading", { name: "Concierto" })).toBeVisible();

    await page.evaluate(() => {
        const put = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function (...args) {
            IDBObjectStore.prototype.put = put;
            throw new DOMException("Simulated failure", "QuotaExceededError");
        };
    });
    await choose(page, "Estudio", "Remove from this list");
    await expect(page.getByText(/Could not remove “Patio de sal · Estudio” from “Concierto”/)).toBeVisible();
    await expect(names(page)).toHaveText([/Estudio/, /Conjunto/]);
    await page.reload();
    await expect(names(page)).toHaveText([/Estudio/, /Conjunto/]);

    await page.getByRole("button", { name: "Move list down" }).click();
    await expect(page.locator(".list-link")).toHaveText([/Segunda/, /Concierto/]);
    await page.getByRole("button", { name: "Delete list" }).click();
    await page.waitForURL("/");
    await expect(page.locator(".list-link")).toHaveText([/Segunda 1/]);
    await expect(names(page)).toHaveCount(2);
});

test("CA-R06 create, duplicate, delete and restore", async ({ page }) => {
    let accept = true;
    const questions: string[] = [];
    await browserLibrary(page, false, (dialog) => {
        questions.push(dialog.message());
        return accept ? dialog.accept() : dialog.dismiss();
    });
    await page.goto("/new-tab");
    await page.getByLabel("Title").fill("Descartada");
    await page.getByRole("link", { name: "Cancel" }).click();
    await expect(page.getByText("Nothing here yet")).toBeVisible();

    await page.goto("/new-tab");
    await page.getByLabel("Title").fill("Taller");
    await page.getByLabel("Beats per bar").fill("3");
    await page.getByLabel("Tempo (BPM)").fill("90");
    await page.getByRole("button", { name: "Create", exact: true }).click();
    await page.waitForFunction(() => window.api?.player?.isReadyForPlayback);
    const bar = await page.evaluate(() => {
        const { score } = window.api;
        const beats = score!.tracks[0].staves[0].bars[0].voices[0].beats;
        const [master] = score!.masterBars;
        return [
            score!.masterBars.length,
            master.timeSignatureNumerator,
            master.timeSignatureDenominator,
            master.tempoAutomations[0].value,
            beats.every((beat) => beat.isRest),
            beats.reduce((sum, beat) => sum + beat.playbackDuration, 0),
        ];
    });
    expect(bar).toEqual([1, 3, 4, 90, true, 3 * 960]);
    const original = page.url();
    await page.goto(original.replace(/(\/tab\/[^/]+).*$/, "$1/edit/info"));
    await page.getByLabel("Name", { exact: true }).fill("Taller nuevo");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Tab info updated successfully")).toBeVisible();

    await page.goto("/created");
    await choose(page, "Taller nuevo", "Duplicate");
    await expect(names(page)).toHaveCount(2);
    await choose(page, "Copy", "Details");
    await page.getByLabel("Name", { exact: true }).fill("Taller copia");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Tab info updated successfully")).toBeVisible();
    await page.goto("/");
    await expect(names(page)).toHaveText([/Taller copia/, /Taller nuevo/]);

    await page.getByLabel("New list name").fill("Repaso");
    await page.getByRole("button", { name: "Create" }).first().click();
    await choose(page, "Taller nuevo", "Lists…");
    await page.getByRole("dialog", { name: /Lists with/ }).getByLabel("Repaso").check();
    await page.getByRole("button", { name: "Done" }).click();
    accept = false;
    await choose(page, "Taller nuevo", "Move to trash");
    expect(questions.at(-1)).toContain("Repaso");
    await expect(names(page)).toHaveCount(2);
    accept = true;
    await choose(page, "Taller nuevo", "Move to trash");
    await expect(names(page)).toHaveText([/Taller copia/]);
    await nav(page, /Trash 1/);
    await row(page, "Taller nuevo").getByRole("button", { name: "Restore" }).click();
    await expect(names(page)).toHaveCount(0);
    // It returns to its list and opens
    await nav(page, /Repaso 1/);
    await names(page).click();
    // The address takes the new name
    await expect(page).toHaveURL(original.replace(/\/[^/]+$/, "/taller-nuevo"));
    await page.waitForFunction(() => window.api?.score?.masterBars.length === 1);

    // Deleting for good leaves no reference behind
    await page.goto("/");
    await choose(page, "Taller nuevo", "Move to trash");
    await nav(page, /Trash 1/);
    await row(page, "Taller nuevo").getByRole("button", { name: "Delete permanently" }).click();
    await expect(names(page)).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Repaso 0" })).toBeVisible();
});

test("moves the library saved before Tabula to its new name, upgrades it and reads its tracks", async ({ page }) => {
    await browserLibrary(page);
    const { buffer } = file("A");
    // Any address of the origin without the app, to create the old database first
    await page.goto("/icons/icon-192.png");
    await page.evaluate(async (bytes) => {
        const blob = new Blob([new Uint8Array(bytes)]);
        const db = await new Promise<IDBDatabase>((resolve) => {
            const request = indexedDB.open("mytabs-library", 1);
            request.onupgradeneeded = () => {
                request.result.createObjectStore("songs", { keyPath: ["owner", "id"] }).createIndex("owner", "owner");
                request.result.createObjectStore("files");
            };
            request.onsuccess = () => resolve(request.result);
        });
        const tx = db.transaction(["songs", "files"], "readwrite");
        const id = crypto.randomUUID();
        const key = crypto.randomUUID();
        const score = { key, filename: "old.gp", size: blob.size };
        const data = { version: 1, title: "Antigua", artist: "", folder: [], fav: true, score, media: [], youtube: [], cues: [], practice: { speed: 80 } };
        tx.objectStore("songs").add({ owner: "guest", id, revision: crypto.randomUUID(), base: null, createdAt: new Date().toISOString(), data });
        tx.objectStore("files").add(new Map([[key, blob]]), ["guest", id]);
        await new Promise((resolve) => tx.oncomplete = resolve);
        db.close();
        // And what else the browser kept under the old names
        localStorage.setItem("mytabs-writer-mode", '"tab"');
        await (await caches.open("mytabs-heard")).put("/heard/1", new Response("old"));
    }, [...buffer]);
    await page.goto("/");
    await expect(row(page, "Antigua").locator(".fav-active")).toBeVisible();
    await page.getByRole("button", { name: "Read tracks" }).click();
    await expect(row(page, "Antigua")).toContainText("Guitar, bass");
    await expect(page.getByRole("button", { name: "Read tracks" })).toHaveCount(0);

    const left = await page.evaluate(async () => ({
        databases: (await indexedDB.databases()).map(({ name }) => name).sort(),
        heard: await (await (await caches.open("tabula-heard")).match("/heard/1"))?.text(),
        oldCache: await caches.has("mytabs-heard"),
        mode: localStorage.getItem("tabula:writer-mode"),
        oldMode: localStorage.getItem("mytabs-writer-mode"),
    }));
    expect(left).toEqual({ databases: ["tabula-library"], heard: "old", oldCache: false, mode: '"tab"', oldMode: null });
});

test("CA-N05 searches 10,000 arrangements in 200 ms", { tag: "@timing" }, async ({ page }) => {
    await browserLibrary(page);
    await page.goto("/");
    await expect(page.getByText("Nothing here yet")).toBeVisible();
    await page.evaluate(async () => {
        const db = await new Promise<IDBDatabase>((resolve) => {
            const request = indexedDB.open("tabula-library");
            request.onsuccess = () => resolve(request.result);
        });
        const songs = db.transaction("songs", "readwrite").objectStore("songs");
        const words = ["Río", "Patio", "Sal", "Bruma", "Índigo", "Faro", "Norte", "Lluvia", "Cobre", "Arena"];
        for (let i = 0; i < 10000; i++) {
            const word = (step: number) => words[Math.floor(i / step) % 10];
            const track = (index: number, program: number, tuning: number[]) => ({ index, name: "Pista " + index, program, isPercussion: false, tuning });
            const data = {
                version: 1,
                title: `${word(1)} ${word(10)} ${i}`,
                artist: `Dúo ${word(100)} ${word(1000)}`,
                arrangement: "Estudio",
                folder: [word(1000)],
                fav: false,
                score: { key: crypto.randomUUID(), filename: "a.gp", size: 1 },
                media: [],
                youtube: [],
                cues: [],
                practice: {},
                tracks: [track(0, 25, [64, 59, 55, 50, 45, 40]), track(1, 33, [43, 38, 33, 28])],
            };
            songs.add({ owner: "guest", id: crypto.randomUUID(), revision: "r", base: null, createdAt: new Date(i).toISOString(), data });
        }
        await new Promise((resolve) => songs.transaction.oncomplete = resolve);
        db.close();
    });
    await page.reload();
    await expect(page.getByText("10000 tabs")).toBeVisible();
    const times = await page.evaluate(async () => {
        const input = document.querySelector<HTMLInputElement>(".search-input")!;
        const queries = ["rio", "patio", "sal bruma", "duo indigo", "INDIGO faro", "norte 12", "lluvia", "cobre arena", "nada", "estudio 999"];
        const times: number[] = [];
        for (let i = 0; i < 100; i++) {
            input.value = i < 50 ? queries[i % 10] : queries[i % 10].slice(0, 1 + i % 4);
            const start = performance.now();
            input.dispatchEvent(new Event("input", { bubbles: true }));
            // The result is visible after the next frame is painted
            await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
            times.push(performance.now() - start);
        }
        return times.sort((a, b) => a - b);
    });
    console.log(`CA-N05: median ${times[50].toFixed(1)} ms, p95 ${times[94].toFixed(1)} ms, max ${times[99].toFixed(1)} ms`);
    expect(times[94]).toBeLessThanOrEqual(200);
});

test.describe("static hosting", () => {
    test.use({ serviceWorkers: "allow" });

    test("CA-N15 the library is light, installable, and opens again without a connection", async ({ page }) => {
        // The connection goes away on purpose
        test.info().annotations.push({ type: "expect-errors" });
        const dist = new URL("../../dist/", import.meta.url);
        const types: Record<string, string> = { js: "text/javascript", css: "text/css", html: "text/html" };
        const server = createServer(async (request, response) => {
            const path = new URL(request.url!, "http://localhost").pathname.slice(1);
            const body = path ? await readFile(new URL(path, dist)).catch(() => null) : null;
            response.setHeader("content-type", types[body ? path.split(".").pop()! : "html"] ?? "application/octet-stream");
            response.end(body ?? await readFile(new URL("index.html", dist)));
        });
        await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
        try {
            const requested = new Set<string>();
            page.on("request", (request) => requested.add(new URL(request.url()).pathname));
            await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
            await expect(page.getByText("Nothing here yet")).toBeVisible();
            await page.waitForLoadState("networkidle");
            expect([...requested].filter((path) => /alphaTab|worker|worklet|soundfont|\/api\/|\/Tab-|zip/.test(path))).toEqual([]);
            let size = 0;
            for (const path of requested) {
                if (/\.(js|css)$/.test(path)) size += brotliCompressSync(await readFile(new URL(path.slice(1), dist))).length;
            }
            console.log(`CA-N15: ${(size / 1024).toFixed(1)} KiB of JS and CSS`);
            expect(size).toBeLessThanOrEqual(200 * 1024);

            await page.getByLabel("New list name").fill("Repaso");
            await page.getByRole("button", { name: "Create" }).first().click();
            await expect(page.getByRole("link", { name: "Repaso 0" })).toBeVisible();
            // The service worker keeps the whole app, the player included, and not the voice runtime
            await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 30000 }).toBe(true);
            const kept = await page.evaluate(async () => {
                const urls: string[] = [];
                for (const name of await caches.keys()) urls.push(...(await (await caches.open(name)).keys()).map(({ url }) => new URL(url).pathname));
                return urls;
            });
            expect(kept).toContain("/index.html");
            expect(kept.some((path) => /\/assets\/PlayerPage-[\w-]+\.js$/.test(path))).toBe(true);
            expect(kept.some((path) => path.includes("ort-wasm"))).toBe(false);
        } finally {
            server.closeAllConnections();
            await new Promise((resolve) => server.close(resolve));
        }
        await page.reload();
        await expect(page.getByRole("link", { name: "Repaso 0" })).toBeVisible();
        await page.getByRole("link", { name: "Repaso 0" }).click();
        await expect(page.getByRole("heading", { name: "Repaso" })).toBeVisible();
        // Any address opens without a connection, not only the one that was visited
        await page.goto(page.url().replace(/\/list\/.*/, "/new-tab"));
        await expect(page.getByRole("heading", { name: "Import tabs" })).toBeVisible();
    });

    test("the app describes itself to be installed", async ({ page }) => {
        await page.goto("/");
        const href = await page.locator('link[rel="manifest"]').getAttribute("href");
        const manifest = await (await page.request.get(href!)).json();
        expect(manifest).toMatchObject({ name: "Tabula", start_url: "/", display: "standalone" });
        expect(manifest.icons.map(({ sizes }: { sizes: string }) => sizes)).toEqual(expect.arrayContaining(["192x192", "512x512"]));
        expect(manifest.icons.some(({ purpose }: { purpose?: string }) => purpose === "maskable")).toBe(true);
        expect(manifest.file_handlers[0].accept["application/x-guitar-pro"]).toContain(".gp");
    });
});

test("song URLs and browser titles carry the name of the app", async ({ page }) => {
    await browserLibrary(page);
    await page.goto("/");
    await expect(page).toHaveTitle("Tabula");
    await page.goto("/new-tab");
    await page.locator('input[type="file"]').setInputFiles(file("A"));
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await page.getByRole("button", { name: "Add to library", exact: true }).click();
    await expect(page).toHaveURL(/\/tab\/[\w-]+\/duo-indigo-patio-de-sal$/);
    await expect(page).toHaveTitle("Patio de sal – Tabula");
    const id = new URL(page.url()).pathname.split("/")[2];
    await page.goto(`/tab/${id}/anything?track=0`);
    await expect(page).toHaveURL(new RegExp(`/tab/${id}/duo-indigo-patio-de-sal\\?track=0$`));
    await expect(page).toHaveTitle("Patio de sal – Tabula");
    await page.reload();
    await expect(page).toHaveTitle("Patio de sal – Tabula");
    await page.goto("/");
    await expect(page).toHaveTitle("Tabula");
});
