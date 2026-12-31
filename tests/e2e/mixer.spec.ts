// Mixer cases of specs/05 (R18, R57, R58, R64, R65), measured on what the page sends to the audio output.
import { expect, type Page, test } from "./fixtures.ts";
import { AUDIO_FILENAME2, editStoredSong, openTab, playerState, readStoredSong, seedLibrary, storeSong, tickPosition } from "./helpers.ts";

const TRACKS = {
    "Guitar 1": { instrument: 25, tuning: "e4 b3 g3 d3 a2 e2" },
    "Guitar 2": { instrument: 25, tuning: "e4 b3 g3 d3 a2 e2" },
    "Lead": { instrument: 30, tuning: "e4 b3 g3 d3 a2 e2" },
    Bass: { instrument: 33, tuning: "g2 d2 a1 e1" },
    Piano: { instrument: 0, tuning: "" },
    Drums: { instrument: "percussion", tuning: "" },
    "John Frusciante | Gretsch White Falcon | Clean solo and outro": { instrument: 26, tuning: "e4 b3 g3 d3 a2 e2" },
};

/** Four bars of long notes. Two in each bar: a string fades away, and a whole note at 60 BPM would be almost silent by its end. */
async function makeFile(names: (keyof typeof TRACKS)[]): Promise<Uint8Array> {
    // With this class alphaTab takes Deno for a browser and fails while loading.
    delete (globalThis as { Window?: unknown }).Window;
    const { Settings, importer, exporter } = await import("@coderline/alphatab");
    const tracks = names.map((name) => {
        const { instrument, tuning } = TRACKS[name];
        const staff = name === "Drums" ? "\\staff{score} \\articulation (Kick 36)" : name === "Piano" ? "\\staff{score}" : `\\staff{tabs} \\tuning ${tuning}`;
        const notes = name === "Drums" ? "Kick.4 Kick.4 Kick.4 Kick.4" : name === "Piano" ? "c4.2 e4.2" : "3.3.2 3.3.2";
        return `\\track "${name}" { instrument ${instrument} } ${staff} ${Array(4).fill(notes).join(" | ")}`;
    });
    const settings = new Settings();
    return new exporter.Gp7Exporter().export(importer.ScoreLoader.loadAlphaTex(`\\tempo 60\n${tracks.join("\n")}`, settings), settings);
}

/** A song of the library with these tracks */
const BAND = "00000000-0000-4000-8000-000000000010";

/** Open a song whose file has these tracks. Opening it again with other tracks replaces its file. */
async function openBand(page: Page, names: (keyof typeof TRACKS)[] = ["Guitar 1", "Guitar 2", "Bass"]) {
    await seedLibrary(page);
    await storeSong(page, { id: BAND, title: "Band", score: await makeFile(names) });
    await openTab(page, "synth", BAND);
    await openMixer(page);
}

async function openMixer(page: Page) {
    await page.click(".track-selector .button");
    await expect(page.locator(".track-list")).toBeVisible();
    const pan = page.getByRole("switch", { name: "Track pan" });
    if (await pan.getAttribute("aria-checked") === "false") await pan.click();
}

/** The one engine choice, in the Audio list of the bottom bar. The mixer opens again afterwards. */
async function useRust(page: Page, on = true) {
    await page.click(".audio-selector .button");
    await page.locator(".audio-list .audio.item").filter({ has: page.locator(".name", { hasText: on ? /^Synth · Rust$/ : /^Synth$/ }) }).click();
    await openMixer(page);
}

/** Listen to the synthesizer from now on. */
async function record(page: Page) {
    await page.evaluate(() => {
        const output = window.api.player!.output;
        const addSamples = output.addSamples;
        window.heard = [0, 0, 0];
        output.addSamples = function (samples: Float32Array) {
            for (let i = 0; i < samples.length && window.heard[2] < (window.heardLimit ?? Infinity); i += 2) {
                window.heard[0] += samples[i] ** 2;
                window.heard[1] += samples[i + 1] ** 2;
                window.heard[2]++;
            }
            return addSamples.call(this, samples);
        };
    });
}

/** Loudness of each side over the next half second of sound. */
async function listen(page: Page): Promise<[number, number]> {
    // What was on its way when the control moved
    await page.waitForTimeout(150);
    await page.evaluate(() => window.heard.fill(0));
    await page.waitForFunction(() => window.heard[2] > 22000);
    return await page.evaluate(() => [Math.sqrt(window.heard[0] / window.heard[2]), Math.sqrt(window.heard[1] / window.heard[2])]);
}

async function setVolume(page: Page, track: string, value: number) {
    await page.getByLabel(`Volume of ${track}`).fill(String(value));
    await page.getByLabel(`Volume of ${track}`).press("Enter");
}

const row = (page: Page, track: string) => page.getByRole("group", { name: track, exact: true });

test("CA-MA01 / MA02 / MA06 Synth · Rust in the Audio list is the only engine choice", async ({ page }) => {
    let downloads = 0;
    await page.route("**/tabula_audio*.wasm", (route) => {
        downloads++;
        return route.continue();
    });
    await openBand(page, ["Guitar 1", "Bass"]);
    await expect(page.getByRole("switch", { name: /Hybrid audio|Rust ensemble/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Force SoundFont/ })).toHaveCount(0);
    expect(downloads).toBe(0);
    await useRust(page);
    await expect(page.getByText("Hybrid · ready")).toBeVisible();
    await expect(page.locator(".audio-selector")).toContainText("Synth · Rust");
    await record(page);
    await page.evaluate(() => window.api.play());
    await expect(row(page, "Guitar 1")).toContainText("Rust");
    await expect(row(page, "Bass")).toContainText("Rust");
    await row(page, "Guitar 1").locator("summary").click();
    await page.getByLabel("Amplifier, Guitar 1", { exact: true }).selectOption("3");
    await page.getByLabel("chorus, Guitar 1", { exact: true }).fill("28");
    await expect(page.getByLabel("Amplifier, Guitar 1", { exact: true })).toHaveValue("3");
    expect((await listen(page))[0]).toBeGreaterThan(0.0001);
    await useRust(page, false);
    await expect(page.getByText("Hybrid · ready")).toHaveCount(0);
    await expect(row(page, "Guitar 1").locator("summary")).toHaveCount(0);
    expect(downloads).toBe(1);
});

test("Rust uses the imported GM program until the track is customized and Reset tone restores it", async ({ page }) => {
    await seedLibrary(page);
    await storeSong(page, { id: BAND, title: "Band", score: await makeFile(["Lead", "Guitar 1"]) });
    const neutral = { amp: 0, drive: 50, tone: 50, chorus: 0, delay: 0 };
    await editStoredSong(page, BAND, (data, tones) => (data.practice.guitarTones = tones), { 0: neutral, 1: { ...neutral, drive: 77, order: [0, 1, 3, 2, 4, 5] } });
    const lead = row(page, "Lead");
    const other = row(page, "Guitar 1");
    const preset = lead.getByLabel("Preset, Lead", { exact: true });
    const checkAuto = async () => {
        await expect(lead.locator("summary")).toContainText("Auto · Distortion Guitar");
        await lead.locator("summary").click();
        await expect(preset).toHaveValue("auto");
        for (const [label, expected] of Object.entries({ Amplifier: 4, Pickup: 2, "Neck blend": 0, Cabinet: 2, gate: 10, pedal: 24, drive: 60 })) {
            await expect(lead.getByLabel(`${label}, Lead`, { exact: true })).toHaveValue(String(expected));
        }
    };
    const open = () => openBand(page, ["Lead", "Guitar 1"]);
    await open();
    await useRust(page);
    await expect(page.getByText("Hybrid · ready")).toBeVisible();
    await checkAuto();
    await other.locator("summary").click();
    await expect(other.getByLabel("drive, Guitar 1", { exact: true })).toHaveValue("77");
    await expect(other.locator("li strong").nth(4)).toHaveText("Cabinet");
    await preset.selectOption("27");
    await expect(lead.getByLabel("Amplifier, Lead", { exact: true })).toHaveValue("2");
    await open();
    await lead.locator("summary").click();
    await expect(preset).toHaveValue("27");
    await lead.getByLabel("pedal, Lead", { exact: true }).fill("37");
    await expect(preset).toHaveValue("custom");
    await lead.getByRole("button", { name: "Reset tone" }).click();
    await expect(preset).toHaveValue("auto");
    await expect(lead.getByLabel("Pickup, Lead", { exact: true })).toHaveValue("2");
    await expect.poll(() => readStoredSong(page, BAND).then((song) => song.practice.guitarTones?.[0])).toBeUndefined();
    await open();
    await checkAuto();
    await other.locator("summary").click();
    await expect(other.getByLabel("drive, Guitar 1", { exact: true })).toHaveValue("77");
});

test("Synth · Rust also plays piano and drums without a guitar track", async ({ page }) => {
    const kits: number[] = [], pianos: number[] = [], strings: number[] = [];
    page.on("response", (response) => {
        const [, name] = /(drum-kit|piano|strings)[^/]*\.mp3/.exec(response.url()) ?? [];
        if (name) ({ "drum-kit": kits, piano: pianos, strings })[name]!.push(response.status());
    });
    await openBand(page, ["Piano", "Drums"]);
    await useRust(page);
    await expect(page.getByText("Hybrid · ready")).toBeVisible();
    await expect(page.locator(".rig")).toHaveCount(0);
    await record(page);
    await page.evaluate(() => window.api.play());
    await expect(row(page, "Piano")).toContainText("Rust · ensemble");
    await expect(row(page, "Drums")).toContainText("Rust · ensemble");
    expect((await listen(page))[0]).toBeGreaterThan(0.0001);
    expect(kits).toEqual([200]);
    expect(pianos).toEqual([200]);
    await openBand(page, ["Piano"]);
    await expect(page.getByText("Hybrid · ready")).toBeVisible();
    // Only the scores with drums need them
    expect(kits).toHaveLength(1);
    expect(strings).toHaveLength(0);
    await openBand(page, ["Drums"]);
    await expect(page.getByText("Hybrid · ready")).toBeVisible();
    await page.evaluate(() => window.api.play());
    await expect(row(page, "Drums")).toContainText("Rust · ensemble");
});

test("Hybrid pedals, cabinet and resonance follow the track across reloads", async ({ page }) => {
    await openBand(page, ["Guitar 1", "Bass"]);
    await useRust(page);
    await expect(page.getByText("Hybrid · ready")).toBeVisible();
    const guitar = row(page, "Guitar 1");
    const bass = row(page, "Bass");
    const reveal = async () => {
        await guitar.locator("summary").click();
        await bass.locator("summary").click();
    };
    await reveal();
    await guitar.getByRole("button", { name: "Move Cabinet up" }).click();
    await guitar.getByRole("button", { name: "Bypass Compressor" }).click();
    await guitar.getByRole("button", { name: "Bypass Flanger" }).click();
    await guitar.getByLabel("Pickup, Guitar 1", { exact: true }).selectOption("2");
    await guitar.getByLabel("pedal, Guitar 1", { exact: true }).fill("40");
    await guitar.getByLabel("Resonance, Guitar 1").fill("65");
    const cabinet = guitar.getByLabel("Cabinet, Guitar 1", { exact: true });
    await cabinet.selectOption("3");
    const check = async () => {
        await expect(guitar.locator("li strong")).toHaveText(["Noise gate", "Compressor", "Overdrive", "Amplifier", "Cabinet", "Tone", "Flanger", "Chorus", "Delay", "Reverb"]);
        await expect(guitar.getByRole("button", { name: "Bypass Compressor" })).toHaveAttribute("aria-pressed", "true");
        await expect(guitar.getByRole("button", { name: "Bypass Flanger" })).toHaveAttribute("aria-pressed", "true");
        await expect(guitar.getByLabel("Pickup, Guitar 1", { exact: true })).toHaveValue("2");
        await expect(guitar.getByLabel("pedal, Guitar 1", { exact: true })).toHaveValue("40");
        await expect(guitar.getByLabel("Resonance, Guitar 1")).toHaveValue("65");
        await expect(cabinet).toHaveValue("3");
        await expect(bass.getByLabel("Resonance, Bass")).toHaveValue("15");
        await expect(bass.getByLabel("Cabinet, Bass", { exact: true })).toHaveValue("0");
    };
    await check();
    await openBand(page, ["Guitar 1", "Bass"]);
    await reveal();
    await check();
    const file = guitar.getByLabel("Load cabinet IR, Guitar 1");
    await file.setInputFiles({ name: "bad.wav", mimeType: "audio/wav", buffer: Buffer.from("invalid") });
    await expect(guitar.getByRole("alert")).toBeVisible();
    await expect(cabinet).toHaveValue("3");
    // The response begins 100 ms into the file, after the engine's first 4096 taps.
    const wav = Buffer.alloc(10044);
    wav.write("RIFF");
    wav.writeUInt32LE(wav.length - 8, 4);
    wav.write("WAVEfmt ", 8);
    wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20);
    wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(48000, 24);
    wav.writeUInt32LE(96000, 28);
    wav.writeUInt16LE(2, 32);
    wav.writeUInt16LE(16, 34);
    wav.write("data", 36);
    wav.writeUInt32LE(wav.length - 44, 40);
    wav.writeInt16LE(16000, 44 + 4800 * 2);
    await file.setInputFiles({ name: "test.wav", mimeType: "audio/wav", buffer: wav });
    await expect(cabinet).toHaveValue("4");
    const preset = guitar.getByLabel("Preset, Guitar 1", { exact: true });
    await preset.selectOption("30");
    await expect(cabinet).toHaveValue("2");
    await cabinet.selectOption("4");
    await expect(cabinet).toHaveValue("4");
    await guitar.getByLabel("Resonance, Guitar 1").fill("65");
    await expect(page.getByText("Hybrid · ready")).toBeVisible();
    await openBand(page, ["Guitar 1", "Bass"]);
    await reveal();
    await expect(cabinet).toHaveValue("0");
    await expect(guitar.getByLabel("Resonance, Guitar 1")).toHaveValue("65");
});

test("CA-MA06 hybrid mode survives a broken module and retries in the same tab", async ({ page }) => {
    const url = "**/tabula_audio*.wasm";
    await page.route(url, (route) => route.fulfill({ contentType: "application/wasm", body: "invalid" }));
    await openBand(page, ["Guitar 1", "Bass"]);
    await useRust(page);
    await expect(page.getByText("SoundFont · Rust unavailable")).toBeVisible();
    await record(page);
    await page.evaluate(() => window.api.play());
    await expect(row(page, "Guitar 1")).toContainText("SoundFont");
    expect((await listen(page))[0]).toBeGreaterThan(0.0001);
    await page.unroute(url);
    // Choosing Synth · Rust again is the retry
    await useRust(page);
    await expect(page.getByText("Hybrid · ready")).toBeVisible();
    await expect(row(page, "Guitar 1")).toContainText("Rust", { timeout: 10000 });
});

test("CA-R18 focus, solo, mute and mute all while playing", async ({ page }) => {
    await openBand(page, ["Guitar 1", "Bass"]);
    await page.getByLabel("Pan of Guitar 1").press("Home");
    await page.getByLabel("Pan of Bass").press("End");
    await record(page);
    await page.evaluate(() => {
        window.states = [];
        window.api.playerStateChanged.on((e) => window.states.push(e.state));
        window.states.length = 0;
        window.api.isLooping = true;
    });
    // Space plays also with the focus on a slider
    await page.keyboard.press("Space");
    await expect.poll(() => tickPosition(page)).toBeGreaterThan(300);

    const before = await tickPosition(page);
    await row(page, "Bass").getByRole("button", { name: "Bass", exact: true }).click();
    await expect(page.locator(".track-selector .button")).toContainText("Bass");
    expect(await tickPosition(page)).toBeGreaterThanOrEqual(before);
    await openMixer(page);

    const both = await listen(page);
    expect(both[0]).toBeGreaterThan(0.001);
    expect(both[1]).toBeGreaterThan(0.001);

    await row(page, "Bass").getByRole("button", { name: "Solo" }).click();
    await expect(row(page, "Guitar 1")).toContainText("Another track is solo");
    let [guitar, bass] = await listen(page);
    expect(guitar).toBe(0);
    expect(bass).toBeGreaterThan(0.001);

    await row(page, "Bass").getByRole("button", { name: "Mute" }).click();
    await expect(row(page, "Bass").getByRole("button", { name: "Solo" })).toHaveAttribute("aria-pressed", "false");
    [guitar, bass] = await listen(page);
    expect(guitar).toBeGreaterThan(0.001);
    expect(bass).toBe(0);

    await page.getByRole("button", { name: "Mute all" }).click();
    expect(await listen(page)).toEqual([0, 0]);
    await page.getByRole("button", { name: "Mute all" }).click();
    expect((await listen(page))[0]).toBeGreaterThan(0.001);
    await expect(row(page, "Bass").getByRole("button", { name: "Mute" })).toHaveAttribute("aria-pressed", "true");

    await page.getByRole("button", { name: "Reset mix" }).click();
    [guitar, bass] = await listen(page);
    expect(bass).toBeGreaterThan(0.001);
    expect(await page.evaluate(() => window.states)).toEqual([1]);
});

test("CA-R57 CA-R65 the mix survives a reload and the tracks changing order", async ({ page }) => {
    await openBand(page);
    const values = (track: string) => Promise.all([page.getByLabel(`Volume of ${track}`).inputValue(), page.getByLabel(`Pan of ${track}`).getAttribute("aria-valuetext")]);
    await setVolume(page, "Guitar 1", 25);
    await setVolume(page, "Guitar 2", 70);
    await setVolume(page, "Bass", 0);
    await page.getByLabel("Pan of Guitar 1").fill("-60");
    await page.getByLabel("Pan of Guitar 2").fill("60");
    await page.getByLabel("Master volume").fill("80");
    await page.getByLabel("Metronome and lead-in").fill("30");
    await row(page, "Guitar 1").getByRole("button", { name: "Solo" }).click();
    await row(page, "Bass").getByRole("button", { name: "Solo" }).click();
    await expect(row(page, "Bass")).toContainText("Volume is 0");

    for (const order of [["Guitar 1", "Guitar 2", "Bass"], ["Bass", "Guitar 2", "Guitar 1"]] as (keyof typeof TRACKS)[][]) {
        await openBand(page, order);
        await expect(page.locator(".track-list .name")).toHaveText(["All instruments", ...order, "Guide of cues"]);
        expect(await values("Guitar 1")).toEqual(["25", "Left 60"]);
        expect(await values("Guitar 2")).toEqual(["70", "Right 60"]);
        expect(await values("Bass")).toEqual(["0", "Center"]);
        await expect(page.getByLabel("Metronome and lead-in")).toHaveValue("30");
    }

    // Without its slider the value is still there, and it is said
    await page.getByRole("switch", { name: "Track pan" }).click();
    await expect(page.getByLabel("Pan of Guitar 1")).toHaveCount(0);
    await row(page, "Guitar 1").getByRole("button", { name: "Solo" }).click();
    await row(page, "Bass").getByRole("button", { name: "Solo" }).click();
    await expect(row(page, "Guitar 1")).toContainText("Left 60");
    await page.getByRole("switch", { name: "Track pan" }).click();

    await page.getByRole("button", { name: "Back to 50 %, Guitar 1" }).click();
    expect(await values("Guitar 1")).toEqual(["50", "Left 60"]);
    expect(await values("Guitar 2")).toEqual(["70", "Right 60"]);
    await page.getByRole("button", { name: "Reset mix" }).click();
    for (const track of ["Guitar 1", "Guitar 2", "Bass"]) {
        expect(await values(track)).toEqual(["50", "Center"]);
    }
    await expect(page.getByLabel("Metronome and lead-in")).toHaveValue("100");
    await expect(page.getByLabel("Master volume")).toHaveValue("80");
    expect(await page.evaluate(() => window.api.masterVolume)).toBe(0.8);
});

test("CA-R18 a long track name is read whole, also on a phone", async ({ page }) => {
    const name = "John Frusciante | Gretsch White Falcon | Clean solo and outro";
    await openBand(page, ["Guitar 1", name]);
    for (const width of [1280, 375]) {
        await page.setViewportSize({ width, height: 812 });
        const label = row(page, name).locator(".name");
        await expect(label).toBeVisible();
        const [text, box] = await label.evaluate((el) => {
            const range = document.createRange();
            range.selectNodeContents(el);
            return [range.getBoundingClientRect(), el.closest(".who")!.getBoundingClientRect()].map(({ right, bottom }) => ({ right, bottom }));
        });
        expect(text.right).toBeLessThanOrEqual(box.right + 1);
        expect(text.bottom).toBeLessThanOrEqual(box.bottom + 1);
    }
});

test("CA-R64 panning by keyboard in a loop is heard and does not cut the music", async ({ page }) => {
    await openBand(page, ["Guitar 1"]);
    await record(page);
    await page.evaluate(() => {
        window.states = [];
        const bars = window.api.score!.masterBars;
        window.api.playbackRange = { startTick: bars[0].start, endTick: bars[1].start - 1 };
        window.api.playerStateChanged.on((e) => window.states.push(e.state));
        window.states.length = 0;
    });
    if (await page.getByRole("button", { name: "Loop", exact: true }).getAttribute("aria-pressed") === "false") {
        await page.keyboard.press("l");
    }
    await page.keyboard.press("Space");
    await expect.poll(() => playerState(page)).toBe(1);

    const pan = page.getByLabel("Pan of Guitar 1");
    let [left, right] = await listen(page);
    // The room of the track echoes a held note a little differently on each side, under half a decibel
    expect(Math.abs(left / right - 1)).toBeLessThan(0.1);
    await pan.press("Home");
    [left, right] = await listen(page);
    expect(left).toBeGreaterThan(0.001);
    expect(right).toBe(0);
    await pan.press("End");
    [left, right] = await listen(page);
    expect(left).toBe(0);
    expect(right).toBeGreaterThan(0.001);
    await pan.press("ArrowLeft");
    await expect(pan).toHaveAttribute("aria-valuetext", "Right 99");

    await setVolume(page, "Guitar 1", 40);
    await page.getByRole("button", { name: "Back to the center, Guitar 1" }).click();
    await expect(page.getByLabel("Volume of Guitar 1")).toHaveValue("40");
    [left, right] = await listen(page);
    expect(Math.abs(left / right - 1)).toBeLessThan(0.1);
    expect(await page.evaluate(() => window.states)).toEqual([1]);
    expect(await tickPosition(page)).toBeLessThan(3840);
});

test("CA-R58 the volume of all instruments scales the band and leaves the clicks alone", async ({ page }) => {
    await openBand(page, ["Guitar 1"]);
    await record(page);
    await page.evaluate(() => {
        window.api.playbackRange = { startTick: 0, endTick: 3839 };
        window.api.isLooping = true;
    });
    // Exactly a lap of 4 s, wherever it starts, because the note fades away
    const lap = async () => {
        await page.evaluate(() => {
            window.heardLimit = window.api.player!.output.sampleRate * 4;
            window.heard.fill(0);
        });
        await page.waitForFunction(() => window.heard[2] === window.heardLimit);
        return await page.evaluate(() => Math.sqrt(window.heard[0] / window.heard[2]));
    };
    await page.keyboard.press("Space");
    await expect.poll(() => playerState(page)).toBe(1);
    const full = await lap();
    await page.getByLabel("Volume of all instruments").fill("25");
    await page.waitForTimeout(300);
    const half = await lap();
    await page.evaluate(() => window.heardLimit = undefined);
    console.log("All instruments at half of the usual:", (half / full).toFixed(3));
    expect(Math.abs(half / full - 0.5)).toBeLessThan(0.02);
    await expect(page.getByLabel("Metronome and lead-in")).toHaveValue("100");
    await expect(page.getByLabel("Volume of Guitar 1")).toHaveValue("50");
    // One can be raised without lowering the others
    await page.getByLabel("Volume of all instruments").fill("50");
    await setVolume(page, "Guitar 1", 100);
    await page.waitForTimeout(300);
    const raised = await lap();
    await page.evaluate(() => window.heardLimit = undefined);
    console.log("One instrument at 100 %:", (raised / full).toFixed(3));
    expect(Math.abs(raised / full - 2)).toBeLessThan(0.08);
    await setVolume(page, "Guitar 1", 50);
    const all = row(page, "All instruments").getByRole("button", { name: "Mute" });
    await all.click();
    await expect(row(page, "Guitar 1")).toContainText("All instruments are muted");
    expect(await listen(page)).toEqual([0, 0]);
    await all.click();
    expect((await listen(page))[0]).toBeGreaterThan(0.001);
});

test("CA-R58 a recording has a master volume but no track levels", async ({ page }) => {
    await seedLibrary(page);
    await openTab(page, `audio-${AUDIO_FILENAME2}`);
    await openMixer(page);
    await expect(page.locator(".track-list .blocked")).toContainText("a recording");
    await expect(page.locator(".track-list .track:not(.guide) input:enabled, .track-list .track:not(.guide) .toggle:enabled:not(.mute-all)")).toHaveCount(0);

    const volume = () => page.evaluate(() => document.querySelector("audio")!.volume);
    await page.getByLabel("Master volume").fill("50");
    await expect.poll(volume).toBe(0.5);
    await page.getByRole("button", { name: "Mute all" }).click();
    await expect.poll(volume).toBe(0);
    await page.getByRole("button", { name: "Mute all" }).click();
    await expect.poll(volume).toBe(0.5);

    // Also when the source is loaded with the level already set
    await openTab(page, `audio-${AUDIO_FILENAME2}`);
    await expect.poll(volume).toBe(0.5);
});

test("CA-R18 the selected track stands out and the rows say which tracks sound", async ({ page }) => {
    await openBand(page, ["Guitar 1", "Bass"]);
    await page.getByLabel("Pan of Guitar 1").press("Home");
    await page.getByLabel("Pan of Bass").press("End");
    await record(page);
    await page.evaluate(() => {
        window.api.playbackRange = { startTick: 0, endTick: 3839 };
    });
    if (await page.getByRole("button", { name: "Loop", exact: true }).getAttribute("aria-pressed") === "false") {
        await page.keyboard.press("l");
    }
    const sounding = (track: string) => row(page, track).locator(".sounding.on");
    await expect(page.locator(".sounding.on")).toHaveCount(0);
    await page.keyboard.press("Space");
    await expect(sounding("Guitar 1")).toHaveCount(1);
    await expect(sounding("Bass")).toHaveCount(1);
    // Exactly a lap, because the notes fade away
    const lap = async () => {
        await page.waitForTimeout(300);
        await page.evaluate(() => {
            window.heardLimit = window.api.player!.output.sampleRate * 4;
            window.heard.fill(0);
        });
        await page.waitForFunction(() => window.heard[2] === window.heardLimit);
        return await page.evaluate(() => [Math.sqrt(window.heard[0]), Math.sqrt(window.heard[1])]);
    };
    const lower = page.getByRole("switch", { name: "Lower the others" });
    await expect(lower).toHaveAttribute("aria-checked", "true");
    await expect(row(page, "Bass")).toContainText("Lowered");
    const guitarLeads = await lap();
    await lower.click();
    const alike = await lap();
    await lower.click();
    await row(page, "Bass").getByRole("button", { name: "Bass", exact: true }).click();
    await openMixer(page);
    await expect(row(page, "Guitar 1")).toContainText("Lowered");
    const bassLeads = await lap();
    expect(guitarLeads[0] / alike[0]).toBeCloseTo(1, 1);
    expect(guitarLeads[1] / alike[1]).toBeCloseTo(0.4, 1);
    expect(bassLeads[0] / alike[0]).toBeCloseTo(0.4, 1);
    expect(bassLeads[1] / alike[1]).toBeCloseTo(1, 1);
    await expect(page.getByLabel("Volume of Guitar 1")).toHaveValue("50");

    await row(page, "Guitar 1").getByRole("button", { name: "Mute" }).click();
    await expect(sounding("Guitar 1")).toHaveCount(0);
    await expect(sounding("Bass")).toHaveCount(1);
    await page.keyboard.press("Space");
    await expect(page.locator(".sounding.on")).toHaveCount(0);
});
