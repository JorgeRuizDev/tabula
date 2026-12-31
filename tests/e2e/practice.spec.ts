// Practice cases of specs/05 with score A ("Patio de sal"). Bars are one-based in the names.
import { expect, type Page, test } from "./fixtures.ts";
import {
    AUDIO_FILENAME,
    barStartTick,
    beatPosition,
    clicks,
    currentBarIndex,
    extendLoopTo,
    findTabId,
    logClicks,
    openTab,
    playerState,
    readStoredSong,
    seedLibrary,
    TAB_ID,
    tickPosition,
    waitForAudioReady,
} from "./helpers.ts";

/** Measures time, so `deno task verify` runs it with less load. */
const TIMING = { tag: "@timing" };

/** Log the count-in clicks and what the player does, on one clock. */
async function openA(page: Page) {
    await logClicks(page);
    await seedLibrary(page);
    const id = findTabId("Patio de sal");
    await openTab(page, "synth", id);
    await page.evaluate(() => {
        window.events = [];
        window.api.playerStateChanged.on((e) => window.events.push({ at: performance.now(), state: e.state, stopped: e.stopped }));
        window.api.playerFinished.on(() => window.events.push({ at: performance.now(), finished: true }));
    });
    return id;
}

const range = (page: Page) =>
    page.evaluate(() => {
        const r = window.api.playbackRange;
        const bars = window.api.score!.masterBars;
        return r && [bars.findIndex((b) => b.start === r.startTick) + 1, bars.findIndex((b) => b.start + b.calculateDuration() === r.endTick + 1) + 1];
    });
const goToBar = async (page: Page, bar: number) => {
    const pos = await beatPosition(page, bar - 1, 0);
    await page.mouse.click(pos.x, pos.y);
    await expect.poll(() => currentBarIndex(page)).toBe(bar - 1);
};
async function selectLoop(page: Page, from: number, to: number) {
    await goToBar(page, from);
    await page.getByRole("button", { name: "Loop", exact: true }).click();
    await extendLoopTo(page, to);
    await expect.poll(() => range(page)).toEqual([from, to]);
}
async function setLeadIn(page: Page, bars: number, lapMode?: string) {
    await page.keyboard.press("Shift+c");
    await page.locator("#countInBars").fill(String(bars));
    await page.locator("#countInBars").press("Enter");
    if (lapMode) await page.getByRole("button", { name: lapMode, exact: true }).click();
}

test("CA-R11 click, double click, pause, resume, return and end", TIMING, async ({ page }) => {
    test.setTimeout(60_000);
    await openA(page);

    await goToBar(page, 2);
    await page.waitForTimeout(600);
    expect(await playerState(page)).toBe(0);

    const pos = await beatPosition(page, 1, 0);
    await page.mouse.dblclick(pos.x, pos.y);
    await expect.poll(() => playerState(page)).toBe(1);
    await expect.poll(() => currentBarIndex(page)).toBe(2);
    await page.keyboard.press("Space");
    await expect.poll(() => playerState(page)).toBe(0);
    await page.waitForTimeout(300);
    const paused = await tickPosition(page);
    await page.waitForTimeout(700);
    expect(await tickPosition(page)).toBe(paused);
    expect(await currentBarIndex(page)).toBe(2);

    await page.keyboard.press("Space");
    await expect.poll(() => tickPosition(page)).toBeGreaterThan(paused + 300);
    expect(await currentBarIndex(page)).toBe(2);

    await page.keyboard.press("Backspace");
    await expect.poll(() => playerState(page)).toBe(0);
    await expect.poll(() => currentBarIndex(page)).toBe(0);

    await page.getByRole("button", { name: "Salida", exact: true }).click();
    await expect.poll(() => currentBarIndex(page)).toBe(4);
    await page.evaluate(() => (window.events.length = 0));
    await page.keyboard.press("Space");
    await page.waitForFunction(() => window.events.some((e) => e.finished));
    const ms = await page.evaluate(() => window.events.find((e) => e.finished)!.at - window.events.find((e) => e.state === 1)!.at);
    console.log("Salida to the end:", Math.round(ms), "ms");
    expect(Math.abs(ms - 4000)).toBeLessThan(400);
    await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible();
    await expect.poll(() => currentBarIndex(page)).toBe(0);
});

test("CA-R12 scrolling away keeps the music and the page until asked to follow", async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 420 });
    await page.addInitScript(() => localStorage.setItem("userSetting", JSON.stringify({ barsPerRow: 1 })));
    await openA(page);
    await page.keyboard.press("Space");
    await expect.poll(() => playerState(page)).toBe(1);

    await page.mouse.move(500, 150);
    await page.mouse.wheel(0, 5000);
    const follow = page.getByRole("button", { name: "Follow the cursor" });
    await expect(follow).toBeVisible();
    await page.waitForTimeout(500);
    const scrolled = await page.evaluate(() => scrollY);
    expect(scrolled).toBeGreaterThan(100);
    // Two systems go by
    await expect.poll(() => currentBarIndex(page)).toBe(2);
    expect(await page.evaluate(() => scrollY)).toBe(scrolled);
    expect(await playerState(page)).toBe(1);

    await follow.click();
    await expect(follow).toBeHidden();
    const isCursorVisible = () =>
        page.evaluate(() => {
            const r = document.querySelector(".at-cursor-bar")!.getBoundingClientRect();
            return r.top >= 0 && r.bottom <= document.querySelector(".toolbar")!.getBoundingClientRect().top;
        });
    await expect.poll(isCursorVisible).toBe(true);
    const bar = await currentBarIndex(page);
    await expect.poll(() => currentBarIndex(page)).toBeGreaterThan(bar);
    await expect.poll(isCursorVisible).toBe(true);
    expect(await page.evaluate(() => window.events.slice(window.events.findIndex((e) => e.state === 1)).map((e) => e.state))).toEqual([1]);
});

test("CA-R13 loop of one bar, edges by keyboard and pointer, and leaving it", async ({ page }) => {
    await openA(page);
    await goToBar(page, 2);
    await page.keyboard.press("l");
    await expect.poll(() => range(page)).toEqual([2, 2]);

    await page.keyboard.press("Space");
    await page.waitForFunction(() => window.events.filter((e) => e.finished).length >= 2);
    expect(await currentBarIndex(page)).toBe(1);

    await extendLoopTo(page, 4);
    await expect.poll(() => range(page)).toEqual([2, 4]);
    await expect(page.getByRole("button", { name: "Loop", exact: true })).toContainText("2.1–4.4");
    // It has no settings to open
    await expect(page.getByRole("button", { name: "Configure Loop" })).toHaveCount(0);
    await expect.poll(() => currentBarIndex(page)).toBe(3);
    await expect.poll(() => currentBarIndex(page)).toBe(1);

    // The bar of rests has a single beat
    const handle = await page.locator(".loop-edge-from").boundingBox();
    const target = await beatPosition(page, 2, 0);
    await page.mouse.move(handle!.x + 2, handle!.y + 10);
    await page.mouse.down();
    await page.mouse.move(target.x + 10, target.y, { steps: 8 });
    await page.mouse.up();
    await expect.poll(() => range(page)).toEqual([3, 4]);

    // Crossing the edges is not accepted
    for (let i = 0; i < 10; i++) await page.keyboard.press("Shift+ArrowLeft");
    await expect.poll(() => range(page)).toEqual([3, 3]);
    await expect(page.locator(".loop-edge-to")).toBeVisible();
    await expect(page.locator(".loop-single")).toBeVisible();
    await extendLoopTo(page, 4);

    await page.keyboard.press("Space");
    await expect.poll(() => playerState(page)).toBe(0);
    await page.keyboard.press("Backspace");
    await expect.poll(() => currentBarIndex(page)).toBe(2);

    await page.keyboard.press("Space");
    await expect.poll(() => tickPosition(page)).toBeGreaterThan((await barStartTick(page, 2)) + 500);
    const before = await tickPosition(page);
    await page.keyboard.press("l");
    expect(await tickPosition(page)).toBeGreaterThanOrEqual(before);
    await expect.poll(() => currentBarIndex(page)).toBe(4);
    expect(await range(page)).toBeNull();
});

/** Where a note of the displayed track starts and ends, in ticks. */
const noteTicks = (page: Page, bar: number, beat: number) =>
    page.evaluate(([bar, beat]) => {
        const found = window.api.tracks[0].staves[0].bars[bar].voices[0].beats[beat];
        return [found.absolutePlaybackStart, found.absolutePlaybackStart + found.playbackDuration];
    }, [bar, beat]);
const loopTicks = (page: Page) => page.evaluate(() => window.api.playbackRange && [window.api.playbackRange!.startTick, window.api.playbackRange!.endTick + 1]);
async function dragTo(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 8 });
    await page.mouse.up();
}

test("CA-R13 loop between two notes, by pointer and keyboard", async ({ page }) => {
    await openA(page);
    const [from] = await noteTicks(page, 0, 2);
    const [, to] = await noteTicks(page, 1, 1);
    expect(from % 3840).toBeGreaterThan(0);
    await dragTo(page, await beatPosition(page, 0, 2), await beatPosition(page, 1, 1));
    await expect.poll(() => loopTicks(page)).toEqual([from, to]);
    // Dragging is enough to loop
    const loop = page.getByRole("button", { name: "Loop", exact: true });
    await expect(loop).toHaveAttribute("aria-pressed", "true");
    await expect(loop).toContainText("1.3–2.2");

    // It repeats from the note, without the start of its bar
    await page.keyboard.press("Space");
    let lowest = Infinity;
    const until = Date.now() + 6000;
    while (Date.now() < until && (await page.evaluate(() => window.events.filter((e) => e.finished).length)) < 2) {
        lowest = Math.min(lowest, await tickPosition(page));
    }
    expect(await page.evaluate(() => window.events.filter((e) => e.finished).length)).toBeGreaterThanOrEqual(2);
    expect(lowest).toBeGreaterThanOrEqual(from - 1);
    await page.keyboard.press("Space");

    // One note at a time, and never empty
    await page.keyboard.press("Shift+ArrowLeft");
    await expect.poll(() => loopTicks(page)).toEqual([from, (await noteTicks(page, 1, 0))[1]]);
    await page.keyboard.press("Control+Shift+ArrowLeft");
    await expect.poll(() => loopTicks(page)).toEqual([(await noteTicks(page, 0, 1))[0], (await noteTicks(page, 1, 0))[1]]);
    for (let i = 0; i < 8; i++) await page.keyboard.press("Shift+ArrowLeft");
    await expect.poll(() => loopTicks(page)).toEqual(await noteTicks(page, 0, 1));
    await expect(page.locator(".loop-single")).toBeVisible();

    // The handles go to notes, and holding one still does not move it
    const handle = async (name: string) => {
        const box = (await page.locator(".loop-edge-" + name).boundingBox())!;
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    };
    const end = await handle("to");
    await dragTo(page, end, { x: end.x + 3, y: end.y });
    expect(await loopTicks(page)).toEqual(await noteTicks(page, 0, 1));
    await dragTo(page, await handle("to"), await beatPosition(page, 1, 2));
    await expect.poll(() => loopTicks(page)).toEqual([(await noteTicks(page, 0, 1))[0], (await noteTicks(page, 1, 2))[1]]);

    // Shift and a click take the end to that note, without moving the music
    const place = await tickPosition(page);
    const last = await beatPosition(page, 3, 1);
    await page.keyboard.down("Shift");
    await page.mouse.click(last.x, last.y);
    await page.keyboard.up("Shift");
    await expect.poll(() => loopTicks(page)).toEqual([(await noteTicks(page, 0, 1))[0], (await noteTicks(page, 3, 1))[1]]);
    // alphaTab rounds the time after stopping
    expect(Math.abs(await tickPosition(page) - place)).toBeLessThan(5);

    // Off and on again it is the same one, with the cursor inside
    const kept = await loopTicks(page);
    await page.keyboard.press("l");
    await expect.poll(() => loopTicks(page)).toBeNull();
    await page.keyboard.press("l");
    await expect.poll(() => loopTicks(page)).toEqual(kept);
});

test("R14 returning to the start while playing counts and plays again", async ({ page }) => {
    await openA(page);
    await goToBar(page, 2);
    await page.keyboard.press("l");
    await page.getByRole("button", { name: "Count in", exact: true }).click();
    await expect(page.locator(".help").getByText("every lap", { exact: true })).toBeVisible();
    await page.keyboard.press("Shift+c");
    await expect(page.locator(".count-in-preview")).toContainText("4 clicks · 2 s");
    // Escape would give the focus to the button, and Space would press it
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await page.keyboard.press("Space");
    await expect.poll(() => tickPosition(page)).toBeGreaterThan(3840 + 700);
    await page.keyboard.press("Backspace");
    await page.waitForFunction(() => window.clicks.length === 8);
    const all = await clicks(page);
    expect(Math.abs(all[7].at - all[6].at - 500)).toBeLessThan(15);
    expect(all.map((c) => c.accent)).toEqual([0, 1].flatMap(() => [true, false, false, false]));
    await expect.poll(() => playerState(page)).toBe(1);
    expect(await currentBarIndex(page)).toBe(1);
    // And the next lap counts too
    await expect.poll(async () => (await clicks(page)).length).toBe(12);

    // Stopped, it only goes back
    await page.keyboard.press("Space");
    await expect.poll(() => playerState(page)).toBe(0);
    const before = (await clicks(page)).length;
    await page.keyboard.press("Backspace");
    await page.waitForTimeout(500);
    expect((await clicks(page)).length).toBe(before);
});

for (
    const { name, lapMode, expected } of [
        { name: "same", lapMode: "Count again", expected: 6 },
        { name: "none", lapMode: "Don't count", expected: 0 },
    ]
) {
    test(`CA-R14 two bars of lead-in, laps: ${name}`, TIMING, async ({ page }) => {
        test.setTimeout(60_000);
        await openA(page);
        await selectLoop(page, 5, 6);
        await setLeadIn(page, 2, lapMode);
        await expect(page.locator(".count-in-preview")).toContainText("6 clicks · 4 s · accent on 1, 4");
        await page.keyboard.press("Escape");
        await page.evaluate(() => (document.activeElement as HTMLElement).blur());
        await page.keyboard.press("Space");
        await expect(page.locator(".count-in-display")).toContainText("Bar 2 of 2");
        await page.waitForFunction(() => window.events.some((e) => e.state === 1));

        const first = await clicks(page);
        expect(first.map((c) => c.accent)).toEqual([true, false, false, true, false, false]);
        expect(Math.abs(first[5].at - first[0].at - 5 * 666.67)).toBeLessThan(15);
        const startedAt = await page.evaluate(() => window.events.find((e) => e.state === 1)!.at);
        console.log(name, "- first click to playing:", Math.round(startedAt - first[0].at), "ms");
        expect(Math.abs(startedAt - first[0].at - 4000)).toBeLessThan(150);

        await page.waitForFunction(() => window.events.some((e) => e.finished), undefined, { timeout: 15000 });
        await page.waitForTimeout(expected * 667 + 700);
        expect((await clicks(page)).length - 6).toBe(expected);
        expect(await playerState(page)).toBe(1);
        expect(await currentBarIndex(page)).toBe(4);
    });
}

test("CA-R14 zero turns both off, cancel leaves nothing and resume does not count", async ({ page }) => {
    await openA(page);
    await selectLoop(page, 5, 6);
    await setLeadIn(page, 2);
    await page.keyboard.press("Escape");
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());

    // Cancel on the second click
    await page.keyboard.press("Space");
    await page.waitForFunction(() => window.clicks.length === 6 && performance.now() > window.clicks[1].at + 100);
    await page.getByRole("button", { name: "Cancel" }).click();
    expect((await clicks(page)).length).toBe(2);
    await page.waitForTimeout(3500);
    expect(await playerState(page)).toBe(0);
    expect(await currentBarIndex(page)).toBe(4);

    await setLeadIn(page, 0);
    await expect(page.getByRole("button", { name: "Count again" })).toBeDisabled();
    await page.keyboard.press("Escape");
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await page.evaluate(() => (window.clicks.length = 0));
    await page.keyboard.press("Space");
    await expect.poll(() => playerState(page)).toBe(1);

    // The quick toggle brings the two bars back
    await page.keyboard.press("Space");
    await expect.poll(() => playerState(page)).toBe(0);
    await page.keyboard.press("c");
    await page.waitForTimeout(300);
    const paused = await tickPosition(page);
    await page.keyboard.press("Space");
    await expect.poll(() => tickPosition(page)).toBeGreaterThan(paused + 200);
    expect(await clicks(page)).toEqual([]);
    await expect.poll(() => readStoredSong(page, findTabId("Patio de sal")).then((song) => song.practice.countIn?.bars)).toBe(2);
});

test("CA-R16 tempo through the change, one BPM step, reset and reload", TIMING, async ({ page }) => {
    test.setTimeout(60_000);
    const id = await openA(page);
    const tempo = page.locator(".tempo-value");
    await page.keyboard.press("v");
    await page.locator("#speed").fill("75");
    await page.locator("#speed").press("Enter");
    await expect(tempo).toContainText("90 BPM");
    await expect(tempo).toContainText("written 120");
    await expect.poll(() => page.evaluate(() => window.api.playbackSpeed)).toBe(0.75);

    await page.keyboard.press("Space");
    await expect(tempo).toContainText("67.5 BPM", { timeout: 15000 });
    await expect(tempo).toContainText("written 90");
    await page.waitForFunction(() => window.events.some((e) => e.finished));
    const ms = await page.evaluate(() => window.events.find((e) => e.finished)!.at - window.events.find((e) => e.state === 1)!.at);
    console.log("Score at 75 %:", Math.round(ms), "ms");
    expect(Math.abs(ms - 16000)).toBeLessThan(400);

    await expect(tempo).toContainText("written 120");
    await page.getByRole("button", { name: "One BPM faster" }).click();
    await expect(page.locator("#bpm")).toHaveValue("91");
    await expect(tempo).toContainText("91 BPM");
    await expect.poll(() => page.evaluate(() => window.api.playbackSpeed)).toBeCloseTo(91 / 120, 5);

    await openTab(page, undefined, id);
    await page.keyboard.press("v");
    await expect(tempo).toContainText("91 BPM");
    await page.getByRole("button", { name: "Reset the tempo" }).click();
    await expect(tempo).toContainText("120 BPM");
    // Typed on the bar: the percentage follows, and what is out of range is not taken
    await page.locator("#bpm").fill("60");
    await page.locator("#bpm").press("Enter");
    await expect(page.locator("#speed")).toHaveValue("50");
    await page.locator("#bpm").fill("5");
    await page.locator("#bpm").press("Enter");
    await expect(page.locator("#bpm")).toHaveValue("60");
    expect(await page.evaluate(() => [0, 4].map((i) => window.api.score!.masterBars[i].tempoAutomations[0].value))).toEqual([120, 90]);
});

test("Integrated: bars 5 and 6 at 75 % with a bar of count each lap take 8 s per lap", TIMING, async ({ page }) => {
    test.setTimeout(60_000);
    await openA(page);
    await selectLoop(page, 5, 6);
    await setLeadIn(page, 1);
    await page.keyboard.press("Escape");
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await page.keyboard.press("v");
    await page.locator("#speed").fill("75");
    await page.locator("#speed").press("Enter");
    await page.keyboard.press("Space");
    await page.waitForFunction(() => window.clicks.length === 9, undefined, { timeout: 30000 });
    const at = (await clicks(page)).map((c) => c.at);
    console.log("Laps:", Math.round(at[3] - at[0]), "and", Math.round(at[6] - at[3]), "ms");
    expect(Math.abs(at[2] - at[0] - 2 * 888.9)).toBeLessThan(15);
    expect(Math.abs(at[6] - at[0] - 16000)).toBeLessThan(500);
});

test("R15 R17 say why they are not available with a recording", async ({ page }) => {
    await seedLibrary(page);
    await openTab(page, `audio-${AUDIO_FILENAME}`);
    const metronome = page.getByRole("button", { name: "Metronome", exact: true });
    await expect(metronome).toHaveAttribute("aria-disabled", "true");
    await metronome.click({ force: true });
    await expect(page.locator(".vue-notification")).toContainText("confirm them to use the metronome");
    await expect(metronome).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByLabel("One semitone up")).toBeDisabled();
});

test("R17 transposes the sound only, and is kept", async ({ page }) => {
    const id = await openA(page);
    await page.evaluate(() => {
        window.pitches = [];
        const original = window.api.changeTrackTranspositionPitch.bind(window.api);
        window.api.changeTrackTranspositionPitch = (tracks, n) => (window.pitches.push([tracks.length, n]), original(tracks, n));
    });
    await page.getByLabel("One semitone up").click();
    await page.getByLabel("One semitone up").click();
    await expect(page.locator("#transpose")).toHaveValue("+2");
    expect(await page.evaluate(() => window.pitches.at(-1))).toEqual([2, 2]);
    expect(await page.evaluate(() => window.api.score!.tracks[0].staves[0].bars[0].voices[0].beats[0].notes[0].fret)).toBe(5);
    await openTab(page, undefined, id);
    await expect(page.locator("#transpose")).toHaveValue("+2");
});

test("R22 bars per line and audio delay are remembered, the delay outside the shared settings", async ({ page }) => {
    await page.goto("/settings");
    await page.locator("#barsPerRow").selectOption("3");
    await openA(page);
    expect(await page.evaluate(() => window.api.boundsLookup!.staffSystems.map((s) => s.bars.length))).toEqual([3, 3]);
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.locator("#audioLatency").fill("40");
    await page.locator("#audioLatency").press("Enter");
    expect(await page.evaluate(() => [localStorage.getItem("audioLatencyMs"), localStorage.getItem("userSetting")!.includes("atency")])).toEqual(["40", false]);
    await page.keyboard.press("Space");
    await expect.poll(() => currentBarIndex(page)).toBe(1);
    await expect.poll(() => playerState(page)).toBe(1);
});

test("B4 N04 fields keep their keys, controls work with the keyboard and a click does not steal Space", async ({ page }) => {
    await openA(page);
    await page.keyboard.press("v");
    await page.locator("#speed").focus();
    await page.keyboard.press("Space");
    await page.keyboard.press("l");
    await page.keyboard.press("Backspace");
    await page.waitForTimeout(300);
    expect(await playerState(page)).toBe(0);
    expect(await range(page)).toBeNull();
    await page.keyboard.press("Escape");

    const countIn = page.getByRole("button", { name: "Count in", exact: true });
    await countIn.focus();
    await page.keyboard.press("Space");
    await expect(countIn).toHaveAttribute("aria-pressed", "true");
    expect(await page.evaluate(() => window.clicks.length)).toBe(0);
    await countIn.press("Space");
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());

    await page.getByRole("button", { name: "Metronome", exact: true }).click();
    await page.keyboard.press("Space");
    await expect.poll(() => playerState(page)).toBe(1);
    await expect(page.getByRole("button", { name: "Metronome", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("B3 the track list shows the applied volume when opened again", async ({ page }) => {
    await openA(page);
    // While playing, the page is drawn again and must not wipe out what is typed
    await page.keyboard.press("Space");
    await expect.poll(() => playerState(page)).toBe(1);
    await page.click(".track-selector .button");
    await page.getByLabel("Volume of Bajo").fill("25");
    await page.waitForTimeout(2500);
    await page.getByLabel("Volume of Bajo").press("Enter");
    await page.keyboard.press("Escape");
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await expect(page.locator(".track-list")).toBeHidden();
    await page.click(".track-selector .button");
    await expect(page.getByLabel("Volume of Bajo")).toHaveValue("25");
});

test("R14 a lap counts with a recording too", async ({ page }) => {
    await openA(page);
    await openTab(page, `audio-${AUDIO_FILENAME}`);
    await page.evaluate(() => {
        const bars = window.api.score!.masterBars;
        window.api.playbackRange = { startTick: bars[1].start, endTick: bars[2].start - 1 };
    });
    await page.getByRole("button", { name: "Count in", exact: true }).click();
    await page.evaluate(() => (window.clicks.length = 0));
    if (!(await readStoredSong(page, TAB_ID)).practice.isLooping) {
        await page.getByRole("button", { name: "Loop", exact: true }).click();
    }
    await page.keyboard.press("Space");
    const beats = await page.evaluate(() => window.api.score!.masterBars[1].timeSignatureNumerator);
    await expect.poll(() => page.evaluate(() => !document.querySelector("audio")!.paused), { timeout: 15000 }).toBe(true);
    expect((await clicks(page)).length).toBe(beats);
    await expect.poll(async () => (await clicks(page)).length, { timeout: 20000 }).toBe(beats * 2);
    await expect.poll(() => page.evaluate(() => !document.querySelector("audio")!.paused), { timeout: 15000 }).toBe(true);
    expect(await currentBarIndex(page)).toBe(1);
});

for (const audio of ["synth", `audio-${AUDIO_FILENAME}`]) {
    test(`R11 a song opens where it was left, in sight: ${audio.split("-")[0]}`, async ({ page }) => {
        await seedLibrary(page);
        await openTab(page, audio);
        if (audio !== "synth") await waitForAudioReady(page);
        // The keys answer a moment after the score is there
        await expect.poll(async () => {
            await page.keyboard.press("ArrowRight");
            return await tickPosition(page);
        }, { intervals: [50] }).toBeGreaterThan(20 * 1920);
        await page.waitForTimeout(300);
        const left = await tickPosition(page);
        // By leaving to another page, and by reloading
        for (const back of [() => page.goto("/").then(() => openTab(page, audio)), () => page.reload()]) {
            await back();
            await expect.poll(async () => Math.abs(await tickPosition(page) - left)).toBeLessThan(20);
            await expect(page.locator(".at-cursor-bar")).toBeInViewport();
            await page.waitForTimeout(500);
            expect(Math.abs(await tickPosition(page) - left)).toBeLessThan(20);
        }
        // Playing goes on from there, and the start is still one key away
        await page.keyboard.press("Space");
        await expect.poll(() => tickPosition(page)).toBeGreaterThan(left + 200);
        await page.keyboard.press("Space");
        await page.keyboard.press("Backspace");
        await expect.poll(() => tickPosition(page)).toBeLessThan(10);
    });
}

test("R58 the metronome divides the beat and can leave the new bar unaccented, and it is kept", async ({ page }) => {
    await openA(page);
    await page.evaluate(() => {
        window.ticks = [];
        // alphaTab's type of metronome events
        window.api.midiEventsPlayedFilter = [242];
        window.api.midiEventsPlayed.on((e) => window.ticks.push(...e.events.map((event) => event.tick)));
    });
    await page.keyboard.press("Shift+N");
    await page.getByRole("button", { name: "Triplets", exact: true }).click();
    const accent = page.getByRole("button", { name: /^Accent each new bar/ });
    await expect(accent).toHaveAttribute("aria-pressed", "true");
    await accent.click();
    await expect(accent).toHaveAttribute("aria-pressed", "false");
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem("userSetting")!).metronome)).toEqual({ subdivision: 3, accent: false });

    await page.keyboard.press("Escape");
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await page.keyboard.press("n");
    await expect(page.getByRole("button", { name: "Metronome", exact: true })).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Space");
    await expect.poll(() => page.evaluate(() => window.ticks.length), { timeout: 10_000 }).toBeGreaterThan(8);
    await page.keyboard.press("Space");
    const { ticks, beat } = await page.evaluate(() => ({ ticks: window.ticks, beat: 3840 / window.api.score!.masterBars[0].timeSignatureDenominator }));
    const steps = new Set(ticks.slice(1, 9).map((tick, i) => tick - ticks[i]));
    expect([...steps]).toEqual([Math.round(beat / 3)]);

    await openTab(page, "synth", findTabId("Patio de sal"));
    await page.keyboard.press("Shift+N");
    await expect(page.getByRole("button", { name: "Triplets", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: /^Accent each new bar/ })).toHaveAttribute("aria-pressed", "false");
});
