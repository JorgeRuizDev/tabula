// Listening to the musician (F22), with a microphone made here: what it hears and when is known.
import { expect, test } from "./fixtures.ts";
import { extendLoopTo } from "./helpers.ts";
import { button, type FakeMicrophone, listen, marks, mic, open, panel, play, value } from "./microphone.ts";
import { simulatedApi } from "./simulated-youtube.ts";

test("R44 a part of the app that does not load is said, and tried again without a reload", { annotation: { type: "expect-errors" } }, async ({ page }) => {
    await open(page);
    // page.route does not see the files of a worklet
    await page.evaluate(() => {
        const { addModule } = AudioWorklet.prototype;
        const asked: string[] = (window as any).asked = [];
        AudioWorklet.prototype.addModule = function (url) {
            if (!String(url).includes("listen-worklet")) return addModule.call(this, url);
            asked.push(String(url));
            return addModule.call(this, asked.length === 1 ? "http://127.0.0.1:1/listen-worklet.js" : url);
        };
    });
    await button(page, "Listen").click();
    await expect(panel(page).getByRole("alert")).toContainText("could not be loaded");
    expect(await page.evaluate(() => (window as any).mic.tracks.every((track: MediaStreamTrack) => track.readyState === "ended"))).toBe(true);
    await panel(page).getByRole("button", { name: /^Listen to my instrument/ }).click();
    await expect(panel(page)).toContainText("No signal");
    await expect(panel(page).getByRole("alert")).toHaveCount(0);
    // The browser would not ask again for the same address
    const asked: string[] = await page.evaluate(() => (window as any).asked);
    expect(new Set(asked).size).toBe(2);
});

test("CA-R44 without permission, then the levels, another input, and a cable that comes out", async ({ page }) => {
    test.setTimeout(60_000);
    await open(page);
    // Opening a song never opens the microphone
    expect(await page.evaluate(() => (window as any).mic.tracks.length)).toBe(0);
    await mic(page, { isDenied: true });
    await button(page, "Listen").click();
    await expect(panel(page).getByRole("alert")).toContainText("did not give access to the microphone");
    await button(page, "Play").click();
    await page.waitForFunction(() => window.api.tickPosition > 960);
    await button(page, "Pause").click();

    await mic(page, { isDenied: false });
    await panel(page).getByRole("button", { name: /^Listen to my instrument/ }).click();
    await expect(panel(page)).toContainText("the delay of this input and output has to be known");
    await expect(panel(page)).toContainText("No signal");
    const tone = (level: number) =>
        page.evaluate((level) => {
            const { input } = (window as any).mic;
            const tone = input.context.createOscillator();
            const gain = input.context.createGain();
            gain.gain.value = level;
            tone.connect(gain).connect(input);
            tone.start();
            tone.stop(input.context.currentTime + 1);
        }, level);
    await tone(0.3);
    await expect(panel(page)).toContainText("The signal is good");
    await tone(1.4);
    await expect(panel(page)).toContainText("Too loud");

    await panel(page).getByRole("button", { name: "Measure the delay" }).click();
    await expect(panel(page)).toContainText(/Heard [678] of 8 clicks/, { timeout: 8000 });
    const delay = Number(await panel(page).getByLabel("Delay (ms)").inputValue());
    console.log(`Delay of the simulated equipment: ${delay} ms`);
    expect(delay).toBeGreaterThan(0);

    // Each input has its own, and it is still there on the way back
    await panel(page).getByLabel("Input", { exact: true }).selectOption({ label: "Interface" });
    await expect(panel(page)).toContainText("the delay of this input and output has to be known");
    // The Tuner hears the same one, and a choice there is followed here: what is tuned is what is judged
    await button(page, "Tuner").click();
    const tuner = page.getByRole("dialog", { name: "Tuner" });
    await tuner.getByText("Advanced", { exact: true }).click();
    await expect(tuner.getByLabel("Input", { exact: true }).locator("option:checked")).toHaveText("Interface");
    await tuner.getByLabel("Input", { exact: true }).selectOption({ label: "Microphone" });
    await tuner.getByRole("button", { name: "Close the tuner" }).click();
    await expect(panel(page).getByLabel("Input", { exact: true }).locator("option:checked")).toHaveText("Microphone");
    await expect(panel(page).getByLabel("Delay (ms)")).toHaveValue(String(delay));
    // Another output too
    await page.evaluate(() => {
        (window as any).mic.output = "Headphones";
        navigator.mediaDevices.dispatchEvent(new Event("devicechange"));
    });
    await expect(panel(page)).toContainText("the delay of this input and output has to be known");
    await panel(page).getByLabel("Delay (ms)").fill(String(delay));
    await panel(page).getByLabel("Delay (ms)").press("Enter");
    await panel(page).getByRole("button", { name: /^The input hears the app/ }).click();

    await button(page, "Play").click();
    await play(page, [2, 3, 4].map((note) => ({ note })));
    await page.waitForFunction(() => window.api.tickPosition > 5 * 960 + 400);
    await page.evaluate(() => (window as any).mic.tracks.findLast((track: MediaStreamTrack) => track.readyState === "live").dispatchEvent(new Event("ended")));
    await expect(panel(page).getByRole("alert")).toContainText("disconnected");
    await page.waitForFunction(() => window.api.tickPosition > 9 * 960);
    // What was missed before it came out is, and nothing after
    expect(Number(await value(page, "Missed").textContent())).toBeLessThanOrEqual(3);
    expect(await page.evaluate(() => (window as any).mic.tracks.every((track: MediaStreamTrack) => track.readyState === "ended"))).toBe(true);
});

test("R44 a guitar on a cable, which hears no clicks, is measured by playing with them @timing", async ({ page }) => {
    test.setTimeout(90_000);
    await open(page);
    await mic(page, { hearsApp: false });
    await button(page, "Listen").click();
    // A note 45 ms after each click, more or less, once the count is over
    await page.evaluate(() => {
        const { mic, cuePlayer: { clock } } = window as any;
        const knock = clock.knock;
        let count = 0;
        (window as any).knocks = { stopped: 0, plays: true };
        clock.knock = (at: number) => {
            const i = count++ % 16;
            if ((window as any).knocks.plays && i >= 4) {
                const { context } = clock;
                const string = context.createOscillator();
                const gain = context.createGain();
                const start = (at + 45 + [0, 12, -9, 5, -14, 8][i % 6]) / 1000;
                string.type = "sawtooth";
                string.frequency.value = 110;
                gain.gain.setValueAtTime(0, start);
                gain.gain.linearRampToValueAtTime(0.3, start + 0.001);
                gain.gain.exponentialRampToValueAtTime(0.001, start + 0.6);
                string.connect(gain).connect(mic.input);
                string.start(start);
                string.stop(start + 0.62);
            }
            const stop = knock.call(clock, at);
            return () => ((window as any).knocks.stopped++, stop());
        };
    });
    const playing = panel(page).getByRole("button", { name: "Measure it playing" });
    await playing.click();
    await expect(panel(page)).toContainText("Wait… 2 of 4");
    await expect(panel(page)).toContainText("Play! 3 of 12");
    await expect(panel(page)).toContainText(/Measured with 1[012] of 12 notes/, { timeout: 16_000 });
    const delay = Number(await panel(page).getByLabel("Delay (ms)").inputValue());
    console.log(`Played 45 ms after the clicks: ${delay} ms`);
    // The simulated input adds its own, some 13 to 21 ms
    expect(delay).toBeGreaterThan(45);
    expect(delay).toBeLessThan(80);
    // It does not hear the app, so everything can be judged
    await expect(panel(page).getByRole("button", { name: /^The input hears the app/ })).toContainText("No");

    // Stopping silences the clicks that were left, and keeps what was known
    await page.evaluate(() => Object.assign((window as any).knocks, { stopped: 0, plays: false }));
    await playing.click();
    await expect(panel(page)).toContainText("Wait… 1 of 4");
    await panel(page).getByRole("button", { name: "Stop", exact: true }).click();
    expect(await page.evaluate(() => (window as any).knocks.stopped)).toBe(16);
    await expect(panel(page).getByLabel("Delay (ms)")).toHaveValue(String(delay));
    // Nobody plays
    await playing.click();
    await expect(panel(page)).toContainText("Too few notes were heard", { timeout: 18_000 });
    await expect(panel(page).getByLabel("Delay (ms)")).toHaveValue(String(delay));
});

test("CA-R48 CA-R50 CA-N10 a lap with everything, after a count that is not judged @timing", async ({ page }) => {
    test.setTimeout(60_000);
    await open(page);
    await listen(page);
    const sent: string[] = [];
    page.on("request", (request) => sent.push(`${request.method()} ${request.url()} ${request.postDataBuffer()?.length ?? 0}`));
    page.on("websocket", (socket) => sent.push(socket.url()));

    await button(page, "Count in").click();
    await button(page, "Play").click();
    // Trying notes in the count, and then: 70 ms late, 50 cents high, none, and one more between two
    await play(page, [{ note: -3 }, { note: -2 }, { note: 0 }, { note: 1 }], 1, true);
    await play(page, [
        ...[2, 3].map((note) => ({ note })),
        { note: 4, late: 70 },
        { note: 5 },
        { note: 6, cents: 50 },
        { note: 7 },
        { note: 9 },
        { note: 9, late: 250 },
        ...Array.from({ length: 10 }, (_, i) => ({ note: 10 + i })),
    ]);
    await page.waitForFunction(() => window.api.tickPosition > 19.8 * 960, null, { timeout: 20_000 });
    await button(page, "Pause").click();
    const texts = await marks(page);
    console.log(texts.join(" | "));
    await expect(value(page, "Extra")).toHaveText("1");
    expect(texts[4]).toMatch(/^(6\d|7\d|80) ms late$/);
    expect(texts[6]).toMatch(/^(4[5-9]|5[0-5]) cents high$/);
    expect(texts[8]).toBe("missed");
    expect(texts.filter((text) => text === "✓").length).toBeGreaterThanOrEqual(16);
    await expect(value(page, "Missed")).toHaveText("1");
    // Each bar is told over the tab, and not again in a list
    await expect(panel(page).getByRole("button", { name: /^Loop bar/ })).toHaveCount(0);

    // Nothing goes out, nothing stays, and the microphone is let go
    expect(sent.filter((request) => /^(POST|PUT|PATCH)|^wss?:/.test(request))).toEqual([]);
    const kept = await page.evaluate(async () => {
        const sizes = Object.entries(localStorage).filter(([key]) => key.startsWith("listen")).map(([key, text]) => [key, text.length]);
        const db = await new Promise<IDBDatabase>((resolve) => {
            const opening = indexedDB.open("tabula-library");
            opening.onsuccess = () => resolve(opening.result);
        });
        const songs = await new Promise<any[]>((resolve) => db.transaction("songs").objectStore("songs").getAll().onsuccess = (event: any) => resolve(event.target.result));
        db.close();
        return { sizes, song: JSON.stringify(songs).includes("listen-") };
    });
    console.log("Kept in this browser:", JSON.stringify(kept.sizes));
    expect(kept.sizes.map(([key]) => key)).toEqual(["listen-equipment"]);
    expect(kept.sizes.every(([, size]) => (size as number) < 500)).toBe(true);
    expect(kept.song).toBe(false);
    await panel(page).getByRole("button", { name: /^Listen to my instrument/ }).click();
    expect(await page.evaluate(() => (window as any).mic.tracks.every((track: MediaStreamTrack) => track.readyState === "ended"))).toBe(true);
    // Also when leaving
    await panel(page).getByRole("button", { name: /^Listen to my instrument/ }).click();
    await expect(panel(page)).toContainText("Delay (ms)");
    await page.evaluate(() => window.history.back());
    await expect.poll(() => page.evaluate(() => (window as any).mic.tracks.every((track: MediaStreamTrack) => track.readyState === "ended"))).toBe(true);
});

test("CA-R48 bends and vibratos are judged once they ring @timing", async ({ page }) => {
    test.setTimeout(60_000);
    // The second bar: a half tone bend reached and one short, and a vibrato. In the third one, held still.
    await open(page, { 4: "b (0 2)", 5: "b (0 2)", 6: "v:2", 8: "v:2" });
    await listen(page);
    await button(page, "Play").click();
    await play(page, [
        ...[2, 3].map((note) => ({ note })),
        { note: 4, bend: 100 },
        { note: 5, bend: 60 },
        { note: 6, vibrato: 30, length: 0.95 },
        { note: 8, length: 0.95 },
        ...[10, 11].map((note) => ({ note })),
    ]);
    await page.waitForFunction(() => window.api.tickPosition > 12.5 * 960, null, { timeout: 20_000 });
    await button(page, "Pause").click();
    await page.waitForTimeout(1500);
    console.log((await marks(page)).join(" | "));
    await expect.poll(async () => (await marks(page)).slice(4, 8)).toEqual([
        "✓ · bend ½ tone ✓",
        expect.stringMatching(/^bend short: 0\.\d+ tones of ½ tone$/),
        expect.stringMatching(/vibrato ✓$/),
        "no vibrato",
    ]);
    await expect(value(page, "Bends and vibratos")).toHaveText("2 of 4");
    // Over the short bend, its picture: the attack in its margin and the bend under the written one
    const short = page.locator(".listen-mark", { hasText: "bend short" });
    await short.hover();
    const card = page.locator(".listen-card");
    await expect(card).toBeVisible();
    await expect(card).toContainText("Rhythm");
    await expect(card).toContainText(/in time up to ±\d+ ms/);
    await expect(card).toContainText("bend short");
    await expect(card.locator("polyline.played")).not.toHaveCount(0);
    await expect(card.locator("polyline.written")).toHaveCount(1);
    await card.screenshot({ path: "test-results/listen-card.png" });
    await page.mouse.move(5, 5);
    await expect(card).toBeHidden();
    // One in each bar
    await expect(panel(page)).toContainText("1 bend or vibrato off");
});

test("N09 from each attack to its mark on the score @timing", async ({ page }) => {
    test.setTimeout(80_000);
    await open(page);
    await listen(page);
    await button(page, "Play").click();
    await play(page, Array.from({ length: 60 }, (_, i) => ({ note: 2 + i })));
    await page.waitForFunction(() => window.api.tickPosition > 62.5 * 960, null, { timeout: 40_000 });
    // All inside the browser: with a real input, its delay goes on top
    const { played, drawn } = await page.evaluate(() => (window as any).mic as FakeMicrophone);
    const delays = (match: (text: string) => boolean) =>
        played.flatMap(({ at }) => {
            const first = drawn.find((one) => one.at > at && one.at < at + 400 && match(one.text));
            return first ? [first.at - at] : [];
        }).sort((a, b) => a - b);
    for (const [what, list, most] of [["attack", delays(() => true), 80], ["pitch", delays((text) => text === "✓"), 150]] as const) {
        const p95 = list[Math.floor(list.length * 0.95)];
        console.log(`N09 ${what}: ${list.length} of 60, median ${list[list.length >> 1].toFixed(0)}, p95 ${p95.toFixed(0)}, worst ${list.at(-1)!.toFixed(0)} ms`);
        expect(list.length).toBeGreaterThanOrEqual(57);
        expect(p95).toBeLessThanOrEqual(most);
    }
});

test("CA-R56 each lap on its own, and a pause blames nobody @timing", async ({ page }) => {
    test.setTimeout(60_000);
    await open(page);
    await listen(page);
    await button(page, "Return to the start").click();
    await button(page, "Loop").click();
    await extendLoopTo(page, 2);
    await button(page, "Play").click();
    await play(page, [2, 3, 4, 5, 6, 7].map((note) => ({ note })));
    await play(page, [1, 2, 3, 4, 5, 6].map((note) => ({ note, late: 60 })), 2);
    await page.waitForFunction(() => (window as any).cuePlayer.lap === 3);
    await page.waitForTimeout(100);
    await button(page, "Pause").click();
    console.log((await marks(page)).join(" | "));
    const laps = panel(page).getByRole("group", { name: "Lap" });
    await laps.getByRole("button", { name: /^Lap 1/ }).click();
    const first = await value(page, "In time").textContent();
    console.log(await panel(page).locator(".lap-summary").innerText());
    const missed = await value(page, "Missed").textContent();
    await laps.getByRole("button", { name: /^Lap 2/ }).click();
    console.log(`Lap 1: ${first}, missed ${missed}. Lap 2: ${await value(page, "In time").textContent()}, ${await value(page, "Timing").textContent()}`);
    expect(first).toMatch(/^6 of [78]$/);
    await expect(value(page, "Timing")).toHaveText(/^(5\d|6\d|70) ms late$/);
    // The first notes of the third one were not played, but the music stopped
    expect(await laps.getByRole("button").count()).toBeLessThanOrEqual(3);
    if (await laps.getByRole("button", { name: /^Lap 3/ }).count()) {
        await laps.getByRole("button", { name: /^Lap 3/ }).click();
        expect(Number(await value(page, "Missed").textContent())).toBeLessThanOrEqual(1);
    }
});

test("CA-R49 with speakers, what the app plays is never a hit @timing", async ({ page }) => {
    test.setTimeout(60_000);
    await open(page);
    await listen(page);
    await panel(page).getByRole("button", { name: /^The input hears the app/ }).click();
    await button(page, "Play").click();
    // The microphone only hears the same notes that the app plays
    await play(page, [2, 3, 4, 5, 6, 7].map((note) => ({ note })));
    await page.waitForFunction(() => window.api.tickPosition > 8.5 * 960);
    await button(page, "Pause").click();
    expect((await marks(page)).filter((text) => text === "✓" || text === "in time")).toEqual([]);
    // Muting that track, they are of the musician
    await panel(page).getByRole("button", { name: /^Mute/ }).click();
    await button(page, "Return to the start").click();
    await button(page, "Play").click();
    await play(page, [2, 3, 4, 5, 6, 7].map((note) => ({ note })));
    await page.waitForFunction(() => window.api.tickPosition > 8.5 * 960);
    await button(page, "Pause").click();
    const texts = await marks(page);
    console.log(texts.join(" | "));
    expect(texts.filter((text) => text === "✓").length).toBeGreaterThanOrEqual(5);
});

test("CA-R56 with a late video, its delay is of nobody @timing", async ({ page }) => {
    test.setTimeout(60_000);
    await open(page);
    // The last route is the first one to be asked
    await page.route("https://www.youtube.com/player_api", (route) => route.fulfill({ contentType: "text/javascript", body: `(${simulatedApi})();` }));
    // Bar 1 is at 10 s of the video, and all of them last 2 s
    await page.evaluate(async () => {
        const db = await new Promise<IDBDatabase>((resolve) => {
            const opening = indexedDB.open("tabula-library");
            opening.onsuccess = () => resolve(opening.result);
        });
        const store = db.transaction("songs", "readwrite").objectStore("songs");
        await new Promise<void>((resolve) =>
            store.getAll().onsuccess = (event: any) => {
                const [song] = event.target.result;
                const advancedSync = Array.from({ length: 16 }, (_, bar) => `\\sync ${bar} 0 ${10000 + bar * 2000}`).join("\n");
                song.data.youtube = [{ videoID: "M7lc1UVf-VE", syncMethod: "advanced", simpleSync: 0, advancedSync, route: "0-15:3840:4/4" }];
                store.put(song).onsuccess = () => resolve();
            }
        );
        db.close();
    });
    await page.reload();
    await page.waitForFunction(() => window.api?.player?.isReadyForPlayback);
    await button(page, "Audio").click();
    await page.locator(".audio-list .audio.item", { hasText: "M7lc1UVf-VE" }).click();
    await page.waitForFunction(() => window.video?.state === 5 && window.api.settings.player.playerMode === 4 && window.api.boundsLookup?.isFinished);
    await listen(page);
    await page.evaluate(() => window.video.startDelay = 600);
    await button(page, "Count in").click();
    await button(page, "Play").click();
    await play(page, [2, 3, 4, 5].map((note) => ({ note })), 1, false, 10_000);
    // It waits in the middle too
    await page.waitForFunction(() => window.video.ms > 13_050);
    await page.evaluate(() => window.video.buffer(900));
    await page.waitForFunction(() => window.video.state === 3);
    await page.waitForFunction(() => window.video.state === 1 && window.video.ms > 13_600);
    await play(page, [9, 10, 11, 12].map((note) => ({ note })), 1, false, 10_000);
    await page.waitForFunction(() => window.video.ms > 16_800);
    await button(page, "Pause").click();
    const texts = await marks(page);
    console.log(texts.join(" | "), await value(page, "Timing").textContent(), await page.evaluate(() => (window as any).cuePlayer.clock.latency()));
    expect(texts.filter((text) => text === "✓").length).toBeGreaterThanOrEqual(7);
    expect(texts.filter((text) => /late|early/.test(text))).toEqual([]);
});
