// What the browser tests do again and again: open a song, read the player, move the loop, log the clicks.
// The player is window.api, alphaTab's API, which the song page leaves there for the tests.
import type { Dialog, Locator, Page } from "@playwright/test";
import { FIXTURE_TITLES, FIXTURES } from "./fixtures/ids.ts";
import { seedLibrary } from "./fixtures/seed.ts";

export { AUDIO_FILENAME, AUDIO_FILENAME2, FIXTURES, SIMULATED_VIDEO, STEM_EXAMPLE_FILENAME } from "./fixtures/ids.ts";
export { editStoredSong, readStoredScore, readStoredSong, seedLibrary, setStoredMedia, setStoredSync, storeSong } from "./fixtures/seed.ts";

/** The demo song: a bass tab with two recordings and two videos */
export const TAB_ID = FIXTURES.demo;

const isFixture = (id: string) => (Object.values(FIXTURES) as string[]).includes(id);

/**
 * Opens a song and waits until its score is drawn and the player can play it. `audio` chooses a source,
 * such as `synth` or `audio-e2e-silence.ogg`. A song of the fixtures goes into the library first if it is not there.
 */
export async function openTab(page: Page, audio?: string, tabId = TAB_ID as string) {
    if (isFixture(tabId)) await seedLibrary(page);
    await page.goto(audio ? `/tab/${tabId}?audio=${audio}` : `/tab/${tabId}`);
    await page.waitForFunction(() => {
        const player = window.api;
        const isDrawn = !!player?.boundsLookup?.isFinished && (player.score?.masterBars?.length ?? 0) > 0;
        return isDrawn && !!player.player?.isReadyForPlayback;
    });
}

/** The id of a fixture song, by its title */
export function findTabId(title: string): string {
    const id = FIXTURE_TITLES[title];
    if (!id) throw new Error(`No fixture song is called ${title}`);
    return id;
}

// --- Reading the player ---

export const tickPosition = (page: Page): Promise<number> => page.evaluate(() => window.api?.tickPosition ?? 0);

/** alphaTab's PlayerState: 0 paused, 1 playing. -1 without a player. */
export const playerState = (page: Page): Promise<number> => page.evaluate(() => window.api?.playerState ?? -1);

/** Tick where a bar starts, bars from 0 */
export const barStartTick = (page: Page, bar: number): Promise<number> => page.evaluate((index) => window.api.score!.masterBars[index].start, bar);

/** The bar under the cursor, from 0 */
export function currentBarIndex(page: Page): Promise<number> {
    return page.evaluate(() => {
        const at = window.api.tickPosition ?? 0;
        const after = window.api.score!.masterBars.findIndex(({ start }) => start > at);
        return Math.max(0, (after === -1 ? window.api.score!.masterBars.length : after) - 1);
    });
}

/** The loop of the player, or null without one */
export function playbackRange(page: Page): Promise<{ startTick: number; endTick: number } | null> {
    return page.evaluate(() => {
        const range = window.api?.playbackRange;
        return range ? { startTick: range.startTick, endTick: range.endTick } : null;
    });
}

/**
 * Waits until the <audio> of the page can play. The song opens before its recording has loaded, and
 * pressing play on one that has not loaded is a race, above all in Firefox. HAVE_FUTURE_DATA is enough.
 */
export async function waitForAudioReady(page: Page): Promise<void> {
    await page.waitForFunction(() => {
        const audio = document.querySelector("audio");
        return !!audio && audio.duration > 0 && audio.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA;
    });
}

// --- The loop ---

/** Loops whole bars, given from 0: from the first note of one to the end of the last note of the other */
export function selectBars(page: Page, startBar: number, endBar: number): Promise<{ startTick: number; endTick: number }> {
    return page.evaluate(([from, to]) => {
        const bars = window.api.score!.tracks[0].staves[0].bars;
        const first = bars[from].voices[0].beats[0];
        const last = bars[Math.min(to, bars.length - 1)].voices[0].beats.at(-1)!;
        // A loop of whole bars ends a tick before the next one
        const range = { startTick: first.absolutePlaybackStart, endTick: last.absolutePlaybackStart + last.playbackDuration - 1 };
        window.api.playbackRange = range;
        return range;
    }, [startBar, endBar]);
}

/** Takes the end of the loop to the end of a bar, given from 1, a note at a time with the keyboard */
export async function extendLoopTo(page: Page, bar: number): Promise<void> {
    await page.waitForFunction(() => window.api.playbackRange);
    const measure = () =>
        page.evaluate((index) => {
            const { start } = window.api.score!.masterBars[index];
            return { end: window.api.playbackRange!.endTick + 1, goal: start + window.api.score!.masterBars[index].calculateDuration() };
        }, bar - 1);
    // Bars move when the repeats are left out, and the loop follows them a moment later
    await page.waitForFunction((goal) => window.api.playbackRange!.endTick < goal, (await measure()).goal);
    let { end, goal } = await measure();
    while (end < goal) {
        await page.keyboard.press("Shift+ArrowRight");
        await page.waitForFunction((before) => window.api.playbackRange!.endTick + 1 > before, end);
        ({ end, goal } = await measure());
    }
    if (end !== goal) throw new Error(`The loop went past bar ${bar}: it ends at ${end}, not at ${goal}`);
}

/** Where a note of the score is on the screen, for real mouse events. Bars and notes from 0. */
export function beatPosition(page: Page, bar: number, beat: number): Promise<{ x: number; y: number }> {
    return page.evaluate(([barIndex, beatIndex]) => {
        const beats = window.api.score!.tracks[0].staves[0].bars[barIndex].voices[0].beats;
        const { realBounds: box } = window.api.boundsLookup!.findBeat(beats[Math.min(beatIndex, beats.length - 1)])!;
        const canvas = (window.api.canvasElement as unknown as { element: HTMLElement }).element.getBoundingClientRect();
        return { x: canvas.left + box.x + box.w / 2, y: canvas.top + box.y + box.h / 2 };
    }, [bar, beat]);
}

// --- The editor ---

/** The editor keeps a draft: it is saved before leaving, or nothing changes */
export async function saveEditor(page: Page): Promise<void> {
    const save = page.getByRole("button", { name: "Save", exact: true });
    // Some changes are kept at once: then the button turns off by itself
    for (let attempt = 0; attempt < 50 && !await save.isDisabled(); attempt++) {
        await save.click({ timeout: 500 }).catch(() => {});
        await page.waitForTimeout(100);
    }
}

/** Chooses a bar of the score in the editor as the keyboard does, from the first one. Bars from 1. */
export async function chooseBar(page: Page, bar: number): Promise<void> {
    await page.getByRole("group", { name: "Select bars" }).focus();
    await page.keyboard.press("Home");
    for (let step = 1; step < bar; step++) await page.keyboard.press("ArrowRight");
}

// --- Clicks of the count-in and the metronome ---

/** Logs every click of the count-in and of the metronome over recordings. Before the page opens. */
export async function logClicks(page: Page): Promise<void> {
    await page.addInitScript(() => {
        const heard: { at: number; accent: boolean; cancelled: boolean }[] = (window.clicks = []);
        const source = AudioBufferSourceNode.prototype as AudioBufferSourceNode & { click?: (typeof heard)[number] };
        const { start, stop } = source;
        source.start = function (this: typeof source, when = 0, ...rest: number[]) {
            // A click is short; alphaTab plays through a loop, and its voices are longer
            if (!this.loop && (this.buffer?.duration ?? 1) < 0.2) {
                this.click = { at: performance.now() + (when - this.context.currentTime) * 1000, accent: this.playbackRate.value > 1, cancelled: false };
                heard.push(this.click);
            }
            return start.call(this, when, ...rest);
        };
        source.stop = function (this: typeof source, when?: number) {
            // Stopped before it sounded
            if (this.click && when === undefined && performance.now() < this.click.at) this.click.cancelled = true;
            return stop.call(this, when);
        };
    });
}

/** The logged clicks that sounded or are about to */
export const clicks = (page: Page) => page.evaluate(() => window.clicks.filter(({ cancelled }) => !cancelled));

/** Milliseconds from each click to the next */
export const gaps = (list: { at: number }[]) => list.slice(1).map(({ at }, i) => at - list[i].at);

// --- The library ---

/**
 * Serves the app with its configuration: without the sync, or with a sync on this same server when
 * `cloud` is set. Dialogs are accepted unless `onDialog` says otherwise.
 */
export async function browserLibrary(page: Page, cloud = false, onDialog = (dialog: Dialog) => dialog.accept()): Promise<void> {
    const config = (origin: string) => (cloud ? { supabase: { url: origin, publishableKey: "test-key" } } : {});
    await page.route("**/*", async (route) => {
        const request = route.request();
        if (request.resourceType() !== "document") return route.continue();
        const response = await route.fetch();
        const page = (await response.text()).replace(/<script id="app-config"[^>]*>.*?<\/script>/, "");
        const injected = `<script id="app-config" type="application/json">${JSON.stringify(config(new URL(request.url()).origin))}</script>`;
        await route.fulfill({ response, body: page.replace("<head>", `<head>${injected}`) });
    });
    page.on("dialog", onDialog);
}

/** Chooses an action in the menu of a song of the library */
export async function chooseAction(song: Locator, action: string): Promise<void> {
    await song.getByRole("button", { name: /^More actions/ }).click();
    await song.locator(".menu").getByText(action, { exact: true }).click();
}
