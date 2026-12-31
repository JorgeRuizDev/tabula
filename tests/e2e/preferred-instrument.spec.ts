// The preferred instrument of the settings chooses the track that a song opens with, if it has none saved.
import { expect, type Page, test } from "./fixtures.ts";
import { editStoredSong, openTab, readStoredSong, seedLibrary, TAB_ID } from "./helpers.ts";

/** General MIDI programs of each instrument */
const PROGRAMS = { bass: [32, 39], guitar: [24, 31] } as const;

function prefer(page: Page, instrument: keyof typeof PROGRAMS) {
    return page.addInitScript((preferredInstrument) => localStorage.setItem("userSetting", JSON.stringify({ preferredInstrument })), instrument);
}

/** The track that the song keeps, as text, or null */
async function savedTrack(page: Page): Promise<string | null> {
    // The page saves it a moment after it shows it
    await page.waitForTimeout(200);
    const { trackID } = (await readStoredSong(page, TAB_ID)).practice;
    return trackID === undefined ? null : String(trackID);
}

const firstOf = (page: Page, [low, high]: readonly [number, number]) =>
    page.evaluate(([low, high]) => window.api.score!.tracks.findIndex(({ playbackInfo: { program } }) => program >= low && program <= high), [low, high]);

async function expectTrackShown(page: Page) {
    expect((await page.locator(".track-selector .button").innerText()).trim()).not.toBe("");
}

test.describe("preferred instrument", () => {
    for (const instrument of ["bass", "guitar"] as const) {
        test(`${instrument} preference selects the first ${instrument} track when nothing is saved`, async ({ page }) => {
            await prefer(page, instrument);
            await openTab(page, "synth");
            const track = await firstOf(page, PROGRAMS[instrument]);
            expect(track).toBeGreaterThan(-1);
            expect(await savedTrack(page)).toBe(String(track));
            await expectTrackShown(page);
        });
    }

    test("the track the song keeps wins over the preference", async ({ page }) => {
        await prefer(page, "bass");
        await seedLibrary(page);
        await editStoredSong(page, TAB_ID, (data) => (data.practice.trackID = 0));
        await openTab(page, "synth");
        expect(await savedTrack(page)).toBe("0");
        await expectTrackShown(page);
    });

    test("without a preference the song opens on its first track", async ({ page }) => {
        await openTab(page, "synth");
        expect(await savedTrack(page)).toBe("0");
        await expectTrackShown(page);
    });
});
