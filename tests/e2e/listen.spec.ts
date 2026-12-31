// Listening to a video to sync it and to measure its bends (R76, R77). The video is a simulated player that plays
// a recording made here, so its beats and bends are known. The sound is really captured from the tab.
import { readFileSync } from "node:fs";
import { expect, type Page, test } from "./fixtures.ts";
import { browserLibrary } from "./helpers.ts";
import type { TrackExpression } from "../../src/features/pitch/expression.ts";
import type { FileEntry } from "@zip.js/zip.js";

// With this class alphaTab takes Deno for a browser and fails while loading.
delete (globalThis as { Window?: unknown }).Window;
const { exporter, importer, Settings } = await import("@coderline/alphatab");
const { BlobReader, TextWriter, ZipReader } = await import("@zip.js/zip.js");

const TIMING = { tag: "@timing" };
const VIDEO = "M7lc1UVf-VE";
/** Where the first bar is in the video, in seconds */
const START = 3.2;
const BARS = 24;
const RATE = 22050;
/** Bars, zero-based, whose third beat is a bend. The tab writes a tone in all of them. */
const BENDS = [5, 17];
/** The second one is really played a tone and a half high */
const PLAYED = [200, 300];

// The headless shell cannot capture a tab, and a muted browser captures silence. Without the last one,
// the media keys of the computer stop the video.
test.use({
    channel: "chromium",
    launchOptions: {
        ignoreDefaultArgs: ["--mute-audio"],
        args: ["--autoplay-policy=no-user-gesture-required", "--auto-accept-this-tab-capture", "--disable-features=HardwareMediaKeyHandling,MediaSessionService"],
    },
});
// The recording has to be played, and the rest is quick
test.setTimeout(150_000);
test.use({ actionTimeout: 15_000 });

/** An eighth-note line that does not repeat: string and fret of each one */
const line = (() => {
    let seed = 11;
    const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    return Array.from({ length: BARS * 8 }, () => [1 + next(3), 5 + [0, 2, 3, 5][next(4)]]);
})();
const TUNING = [64, 59, 55];

function song(): Buffer {
    const bars = Array.from({ length: BARS }, (_, bar) => {
        const notes = line.slice(bar * 8, bar * 8 + 8).map(([string, fret]) => `${fret}.${string}.8`);
        // Half a bar for the bend, with its release
        return BENDS.includes(bar) ? [...notes.slice(0, 4), "7.3{be (0 0 15 4 40 4 60 0)}.2"].join(" ") : notes.join(" ");
    });
    const settings = new Settings();
    const tex = `\\title "Escucha" \\track "Solista" {instrument 27} \\staff{tabs} \\tuning (e4 b3 g3 d3 a2 e2) \\ts (4 4) \\tempo 120 ${bars.join(" | ")}`;
    return Buffer.from(new exporter.Gp7Exporter().export(importer.ScoreLoader.loadAlphaTex(tex, settings), settings));
}

/** The same song as a WAV file, as another musician played it */
function recording(): Buffer {
    const pcm = new Float32Array((START + BARS * 2 + 3) * RATE);
    const add = (at: number, seconds: number, midi: number, cents = (_t: number) => 0) => {
        let phase = 0;
        for (let i = 0; i < seconds * RATE; i++) {
            const t = i / RATE;
            phase += (2 * Math.PI * 440 * 2 ** ((midi - 69 + cents(t) / 100) / 12)) / RATE;
            const level = Math.min(1, t / 0.004, (seconds - t) / 0.01) * Math.exp(-0.8 * t);
            pcm[Math.round(at * RATE) + i] += 0.2 * level * (Math.sin(phase) + 0.5 * Math.sin(2 * phase) + 0.3 * Math.sin(3 * phase) + 0.2 * Math.sin(4 * phase));
        }
    };
    for (let bar = 0; bar < BARS; bar++) {
        const at = START + bar * 2;
        const bend = BENDS.indexOf(bar);
        line.slice(bar * 8, bar * 8 + (bend < 0 ? 8 : 4)).forEach(([string, fret], i) => add(at + i * 0.25, 0.25, TUNING[string - 1] + fret));
        // Up in 200 ms, a vibrato of 6 Hz at the top, and down in 160 ms
        if (bend >= 0) {
            const top = PLAYED[bend];
            const move = (t: number, from: number, length: number) => Math.min(1, Math.max(0, (t - from) / length));
            add(at + 1, 1, 62, (t) => top * (move(t, 0.1, 0.2) - move(t, 0.8, 0.16)) + (t > 0.35 && t < 0.8 ? 25 * Math.sin(2 * Math.PI * 6 * (t - 0.35)) : 0));
        }
    }
    const wav = Buffer.alloc(44 + pcm.length * 2);
    wav.write("RIFF", 0);
    wav.writeUInt32LE(36 + pcm.length * 2, 4);
    wav.write("WAVEfmt ", 8);
    [[16, 4], [1, 2], [1, 2], [RATE, 4], [RATE * 2, 4], [2, 2], [16, 2]].reduce((at, [value, size]) => wav.writeUIntLE(value, at, size), 16);
    wav.write("data", 36);
    wav.writeUInt32LE(pcm.length * 2, 40);
    pcm.forEach((x, i) => wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x)) * 32767), 44 + i * 2));
    return wav;
}

/** YouTube's player over an audio element. It tells its position in steps of a tenth of a second. */
function audioApi() {
    const plays: number[][] = (window as unknown as { plays: number[][] }).plays = [];
    window.YT = {
        Player: class {
            constructor(element: HTMLElement, options: Record<string, unknown>) {
                const { events, width, height } = options as unknown as YouTubeOptions;
                const frame = document.createElement("iframe");
                frame.width = String(width);
                frame.height = String(height);
                element.replaceWith(frame);
                const audio = new Audio();
                // It sounds in the computer that runs the test
                audio.volume = 0.05;
                fetch("/e2e-recording.wav").then((r) => r.blob()).then((blob) => audio.src = URL.createObjectURL(blob));
                let state = 5;
                let url = "https://www.youtube.com/watch";
                const set = (next: number) => {
                    if (state === next) return;
                    state = next;
                    events.onStateChange({ data: next });
                };
                audio.onplaying = () => {
                    // Jumps also tell it, without a pause before
                    if (plays.at(-1)?.length !== 1) plays.push([performance.now()]);
                    set(1);
                };
                audio.onpause = () => {
                    if (plays.at(-1)?.length === 1) plays.at(-1)!.push(performance.now());
                    set(2);
                };
                audio.onended = () => set(0);
                Object.assign(this, {
                    getCurrentTime: () => Math.floor(audio.currentTime * 10) / 10,
                    getDuration: () => audio.duration || 0,
                    getPlayerState: () => state,
                    getVideoUrl: () => url,
                    getPlaybackRate: () => audio.playbackRate,
                    getAvailablePlaybackRates: () => [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2],
                    setPlaybackRate(rate: number) {
                        audio.playbackRate = rate;
                        setTimeout(() => events.onPlaybackRateChange({ data: rate }), 0);
                    },
                    getVolume: () => 100,
                    mute: () => audio.muted = true,
                    unMute: () => audio.muted = false,
                    playVideo: () => void audio.play(),
                    pauseVideo: () => audio.pause(),
                    stopVideo: () => (audio.pause(), set(5)),
                    seekTo: (seconds: number) => audio.currentTime = seconds,
                    cueVideoById(id: string) {
                        setTimeout(() => {
                            url += `?v=${id}`;
                            state = 5;
                            events.onStateChange({ data: 5 });
                        }, 100);
                    },
                });
                setTimeout(() => events.onReady({}), 0);
            }
        } as unknown as YouTubePlayer,
    };
    window.onYouTubePlayerAPIReady!();
}

/** Adds the song to the library, and returns its address */
async function addSong(page: Page) {
    await browserLibrary(page);
    await page.route("https://www.youtube.com/player_api", (route) => route.fulfill({ contentType: "text/javascript", body: `(${audioApi})();` }));
    await page.route("**/e2e-recording.wav", (route) => route.fulfill({ contentType: "audio/wav", body: recording() }));
    await page.goto("/new-tab");
    await page.locator('input[type="file"]').setInputFiles({ name: "escucha.gp", mimeType: "application/octet-stream", buffer: song() });
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await page.getByRole("button", { name: "Add to library", exact: true }).click();
    await page.waitForURL(/\/tab\/[\w-]+$/);
    await page.waitForFunction(() => window.api?.player?.isReadyForPlayback);
    const url = page.url().match(/.*\/tab\/[\w-]+/)![0];
    return url;
}

async function openEditor(page: Page) {
    const url = await addSong(page);
    await page.goto(`${url}/edit?section=youtube`);
    await page.getByLabel("YouTube URL").fill(`https://youtu.be/${VIDEO}`);
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByRole("region", { name: "Listen to the recording" })).toBeVisible();
    return url;
}

test("CA-R76 CA-R77 a video is synced and its bends measured by listening to parts of it", TIMING, async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "Only Chromium can listen to a tab");
    const url = await openEditor(page);
    const panel = page.getByRole("region", { name: "Listen to the recording" });
    await expect(panel).toContainText("in Solista");
    await panel.getByRole("button", { name: "Listen", exact: true }).click();
    // It says what it does, what comes next, and how far it is
    const steps = panel.getByRole("list", { name: "Steps" });
    await expect(steps.getByRole("listitem")).toHaveText([/Find the beats/, /Choose what to measure\s*Next/, /Listen to the chosen parts/, /Measure notes/]);
    await expect(steps.getByText("Next", { exact: true })).toHaveCount(1);
    await expect(panel.getByRole("status")).toContainText(/Part 1: \d+ s of 20 s/);
    const clock = await panel.getByRole("status").innerText();
    await expect(panel.getByRole("status")).not.toHaveText(clock);
    // The video cannot be touched meanwhile
    const lock = page.getByRole("status", { name: "The video is being listened to" });
    await expect(lock).toBeVisible();
    // The player is in sight, and does not take clicks
    expect(await page.locator(".video-frame iframe").evaluate((frame) => getComputedStyle(frame).pointerEvents)).toBe("none");
    expect((await lock.boundingBox())!.y).toBeGreaterThanOrEqual((await page.locator(".video-frame iframe").boundingBox())!.y + 199);
    await page.locator('.dock-tile[data-tile="video"]').screenshot({ path: "test-results/listen-locked.png" });
    await panel.screenshot({ path: "test-results/listen-steps.png" });
    await page.keyboard.press("Space");
    expect(await page.evaluate(() => window.api.playerState)).toBe(0);

    // Once the marks are found, the musician chooses what to measure
    await expect(panel.getByText("The marks are placed. Choose what to measure:")).toBeVisible({ timeout: 120_000 });
    await expect(lock).toBeHidden();
    await expect(panel.getByRole("checkbox", { name: /Bar 6/ })).toBeChecked();
    await expect(panel.getByRole("checkbox", { name: /Bar 18/ })).toBeChecked();
    await panel.screenshot({ path: "test-results/listen-choose.png" });
    await panel.getByRole("button", { name: /^Measure 2 parts/ }).click();
    await expect(panel.getByRole("button", { name: "Listen", exact: true })).toBeVisible({ timeout: 120_000 });
    console.log(await panel.innerText());
    await expect(panel).toContainText("10 of 10 notes measured");
    // One is higher, and no vibrato is written
    await expect(panel).toContainText("2 are not played as the tab says");

    // It did not play the whole video
    const playedNow = async () => (await page.evaluate(() => (window as unknown as { plays: number[][] }).plays)).reduce((sum, [from, to]) => sum + (to ?? from) - from, 0) / 1000;
    const played = await playedNow();
    console.log("played", played);
    expect(played).toBeLessThan(START + BARS * 2);

    // What was heard is kept: listening again does not play the video
    await panel.getByRole("button", { name: "Listen", exact: true }).click();
    await expect(panel.getByText("The marks are placed. Choose what to measure:")).toBeVisible({ timeout: 30_000 });
    await expect(panel.getByRole("checkbox", { name: /Bar 6/ })).toBeChecked();
    await expect(panel.getByRole("button", { name: /^Measure 2 parts \(already heard\)/ })).toBeVisible();
    await panel.getByRole("button", { name: /^Measure 2 parts/ }).click();
    await expect(panel).toContainText("10 of 10 notes measured", { timeout: 30_000 });
    expect(await playedNow()).toBe(played);

    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
    await page.goto(url);
    await page.waitForFunction(() => window.api?.player?.isReadyForPlayback && window.api.boundsLookup?.isFinished);

    // Everything goes in the project
    await page.getByRole("button", { name: "Export", exact: true }).click();
    await page.getByText("Project (.gpc)").click();
    const download = page.waitForEvent("download");
    await page.getByRole("dialog", { name: /Export/ }).getByRole("button", { name: "Save project", exact: true }).click();
    const entries = await new ZipReader(new BlobReader(new Blob([readFileSync(await (await download).path())]))).getEntries();
    const data = JSON.parse(await (entries.find(({ filename }) => filename === "manifest.json") as FileEntry).getData(new TextWriter()));
    const marks = data.youtube[0].advancedSync.split("\n").map((mark: string) => mark.split(" ").slice(1).map(Number));
    console.log("marks", marks, "errors in ms", marks.map(([bar, , ms]: number[]) => Math.round(ms - (START + bar * 2) * 1000)));
    expect(data.youtube[0].route).toBeTruthy();
    for (const [bar, , ms] of marks) expect(Math.abs(ms - (START + bar * 2) * 1000)).toBeLessThan(100);
    const [{ notes: allNotes, source }]: TrackExpression[] = data.practice.expression;
    const notes = allNotes.filter((note) => note.bend);
    expect(allNotes.some((note) => !note.bend && note.durationMs)).toBe(true);
    console.log(notes.map(({ curve: _, ...note }) => JSON.stringify(note)).join("\n"));
    expect(source).toBe(`youtube-${VIDEO}`);
    expect(notes.map(({ bar }) => bar)).toEqual(BENDS);
    notes.forEach((note, i) => {
        expect(Math.abs(note.peak - PLAYED[i])).toBeLessThan(20);
        // From 10 % to 90 % of a line of 200 ms, and of one of 160
        expect(Math.abs(note.bend![1] - note.bend![0] - 160)).toBeLessThan(50);
        expect(Math.abs(note.release![1] - note.release![0] - 128)).toBeLessThan(50);
        expect(Math.abs(note.vibrato!.hz - 6)).toBeLessThan(0.6);
        expect(note.flags.includes("bendHeight")).toBe(i === 1);
    });

    // And the line follows the music
    if (await page.getByRole("dialog", { name: /Export/ }).isVisible()) await page.keyboard.press("Escape");
    await page.evaluate((bar) => window.api.tickPosition = bar * 3840 + 2160, BENDS[1]);
    const button = page.getByRole("button", { name: "Pitch", exact: true });
    if (!await button.isVisible()) await page.getByRole("button", { name: "All controls", exact: true }).click();
    await button.click();
    await page.keyboard.press("Escape");
    const guide = page.getByRole("region", { name: "Pitch line" });
    await expect(guide).toContainText(`Bar ${BENDS[1] + 1} · Solista`);
    await expect(guide).toContainText(/Bend\s*\+1\.\d+ tones in \d+ ms/);
    await expect(guide).toContainText(/Release/);
    await expect(guide.locator(".duration")).toContainText(/1000 → \d+ ms/);
    await expect(guide).toContainText(/Vibrato/);
    await expect(guide).toContainText("the tab says 1 tone");
    await page.waitForTimeout(500);
    await guide.screenshot({ path: "test-results/pitch-guide.png" });
    await page.screenshot({ path: "test-results/pitch-page.png" });
});

test("CA-R76 CA-R77 a file is read without playing it, and its marks have to be confirmed", async ({ page }) => {
    const url = await addSong(page);
    await page.goto(`${url}/edit/audio`);
    // WAV files are not taken, but the browser looks at what is inside and not at the name
    await page.locator('input[type="file"]').setInputFiles({ name: "escucha.flac", mimeType: "audio/wav", buffer: recording() });
    await page.getByRole("button", { name: "Upload", exact: true }).click();
    await expect(page.locator(".audio-item", { hasText: "escucha.flac" })).toBeVisible();
    await page.goto(url);
    await page.waitForFunction(() => window.api?.player?.isReadyForPlayback);
    const audio = page.getByRole("button", { name: "Audio", exact: true });
    await audio.click();
    await page.locator(".audio-list .audio.item", { hasText: "escucha.flac" }).click();
    await audio.click();
    await page.getByRole("button", { name: "Sync marks…" }).click();
    const panel = page.getByRole("region", { name: "Listen to the recording" });
    await panel.getByRole("button", { name: "Listen", exact: true }).click();
    await panel.getByRole("button", { name: /^Measure 2 parts/ }).click();
    await expect(panel).toContainText("10 of 10 notes measured");
    expect(await page.evaluate(() => document.querySelector("audio")!.currentTime)).toBeLessThan(0.1);
    // The bends are seen at once, but the marks are only proposed
    await expect(page.getByRole("region", { name: "Pitch line" })).toBeVisible();
    await expect(page.getByRole("dialog", { name: "Sync marks" }).getByRole("button", { name: "Confirm", exact: true })).toBeDisabled();
    const times = await page.locator(".sync-editor tbody tr").allInnerTexts();
    expect(times.length).toBeGreaterThanOrEqual(2);

    // The parts are marked over the tab, and the one pointed at in the list stands out
    await expect(panel).toContainText("In Solista, the track you see");
    await expect(page.locator(".bar-mark").first()).toBeVisible();
    await expect(page.locator(".bar-mark.chosen")).toHaveCount(2);
    await panel.getByRole("checkbox", { name: /Bar 18/ }).hover();
    await expect(page.locator(".bar-mark.focus")).toHaveCount(1);
    await expect(page.locator(".bar-mark.focus span")).toHaveText(/Part \d+/);
    await page.screenshot({ path: "test-results/listen-parts.png" });

    // What was measured can be deleted, a part or all of it
    await expect(panel.getByText("Measured before")).toHaveCount(2);
    await panel.getByRole("button", { name: "Delete what was measured in Bar 18" }).click();
    await expect(panel.getByText("Measured before")).toHaveCount(1);
    // The question is accepted by browserLibrary
    await panel.getByRole("button", { name: "Delete all measured" }).click();
    await expect(panel.getByText("Measured before")).toHaveCount(0);
    await expect(panel.getByRole("button", { name: "Delete all measured" })).toBeHidden();
    await panel.getByRole("button", { name: "Whole song" }).click();
    await panel.getByRole("button", { name: "Listen", exact: true }).click();
    await panel.getByRole("button", { name: /^Measure 9 parts/ }).click();
    await expect(panel).toContainText(/\d+ of 186 notes measured/, { timeout: 90000 });
    await expect(panel.getByRole("button", { name: "Delete all measured" })).toBeVisible();
});

test("CA-R76 a tab shared without its sound is explained, and nothing changes", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "Only Chromium can listen to a tab");
    await openEditor(page);
    await page.evaluate(() => navigator.mediaDevices.getDisplayMedia = () => Promise.resolve(document.createElement("canvas").captureStream()));
    const panel = page.getByRole("region", { name: "Listen to the recording" });
    await panel.getByRole("button", { name: "Listen", exact: true }).click();
    await expect(panel.getByRole("alert")).toContainText("without its sound");
    await expect(panel.getByRole("button", { name: "Listen", exact: true })).toBeEnabled();
    await expect(page.getByRole("button", { name: "Save", exact: true })).toBeEnabled();
});
