// A microphone made in the page: what it hears, and when, is known.
import { Buffer } from "node:buffer";
import { expect, type Page } from "./fixtures.ts";
import { browserLibrary } from "./helpers.ts";

// With this class alphaTab takes Deno for a browser and fails while loading.
delete (globalThis as { Window?: unknown }).Window;
const { listenScore, LISTEN_NOTES } = await import("./study.ts");

export interface Note {
    /** Place in the score, a quarter note each */
    note: number;
    /** Real time from its place */
    late?: number;
    cents?: number;
    /** Cents it goes up, from 80 ms after the attack */
    bend?: number;
    /** Cents of a vibrato around it, from 200 ms */
    vibrato?: number;
    /** Seconds it rings */
    length?: number;
}

export interface FakeMicrophone {
    isDenied: boolean;
    /** The speakers reach it */
    hearsApp: boolean;
    tracks: MediaStreamTrack[];
    input: GainNode | null;
    inputs: { deviceId: string; label: string }[];
    output: string;
    /** When each attack sounded, on the shared clock */
    played: { note: number; at: number }[];
    /** When each text was drawn on the score */
    drawn: { left: string; text: string; at: number }[];
}

export const mic = (page: Page, change: Partial<FakeMicrophone>) => page.evaluate((change) => void Object.assign((window as any).mic, change), change);

export async function fakeMicrophone(page: Page) {
    await page.addInitScript(() => {
        const mic: any = (window as any).mic = {
            isDenied: false,
            hearsApp: true,
            tracks: [],
            input: null,
            inputs: [{ deviceId: "one", label: "Microphone" }, { deviceId: "two", label: "Interface" }],
            output: "Speakers",
            played: [],
            drawn: [],
        };
        const shared = () => (window as any).cuePlayer.clock;
        navigator.mediaDevices.getUserMedia = async (constraints: any) => {
            if (mic.isDenied) throw new DOMException("Permission denied", "NotAllowedError");
            await shared().ready();
            const context: AudioContext = shared().context;
            const target = context.createMediaStreamDestination();
            // Like a real one, what it hears reaches every page part that opened it: Listen and the Tuner
            mic.input ??= context.createGain();
            mic.input.connect(target);
            // A room is never silent
            const noise = context.createBufferSource();
            noise.buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
            noise.buffer.getChannelData(0).forEach((_, i, all) => all[i] = (Math.random() - 0.5) * 0.001);
            noise.loop = true;
            noise.connect(mic.input);
            noise.start();
            const [track] = target.stream.getAudioTracks();
            const deviceId = constraints.audio.deviceId?.exact ?? "one";
            track.getSettings = () => ({ deviceId, channelCount: 1 });
            Object.defineProperty(track, "label", { value: mic.inputs.find((one: any) => one.deviceId === deviceId).label });
            mic.tracks.push(track);
            return target.stream;
        };
        navigator.mediaDevices.enumerateDevices = async () =>
            [
                ...mic.inputs.map((one: any) => ({ ...one, kind: "audioinput" })),
                { kind: "audiooutput", deviceId: "default", label: mic.output },
            ] as any;
        const connect = AudioNode.prototype.connect as any;
        AudioNode.prototype.connect = function (this: AudioNode, target: any, ...more: any[]) {
            if (target instanceof AudioDestinationNode && mic.hearsApp && mic.input && this.context === mic.input.context) connect.call(this, mic.input);
            return connect.call(this, target, ...more);
        } as any;
        new MutationObserver((changes) => {
            for (const { target } of changes) {
                const mark = target as HTMLElement;
                if (mark.classList?.contains("listen-mark")) mic.drawn.push({ left: mark.style.left, text: [...mark.children].map((row) => row.textContent).join(" · "), at: shared().now() });
            }
        }).observe(document, { subtree: true, childList: true });
    });
}

/**
 * Play some notes along with the music, once it is known where it is.
 * @param firstMs Where the first bar is in the recording
 */
export async function play(page: Page, notes: Note[], lap = 1, inCount = false, firstMs = 0) {
    await page.evaluate(async ({ notes, pitches, lap, inCount, firstMs }) => {
        const { mic, cuePlayer } = window as any;
        const { clock, music } = cuePlayer;
        let place = null;
        // The first answer of the player can correct the start
        const steady = () => music.lap === lap && (inCount ? music.isCounting(clock.now()) : !music.start && (place = music.project(clock.now())) && (lap > 1 || place.ms > firstMs + 700));
        while (!steady()) await new Promise((resolve) => setTimeout(resolve, 5));
        const context: AudioContext = clock.context;
        // A recording does not go through the clock, so it is heard this much before what the clock plays
        const latency = firstMs ? clock.latency() : 0;
        for (const { note, late = 0, cents = 0, bend = 0, vibrato = 0, length = 0.42 } of notes) {
            // Like somebody who hears the music: each one from where it is by then
            let at = Infinity;
            while (true) {
                const now = clock.now();
                place = music.project(now);
                if (place) at = now + (firstMs + note * 500 - place.ms) / place.speed + late - latency;
                if (at - now < 120) break;
                await new Promise((resolve) => setTimeout(resolve, 10));
            }
            const hz = 440 * 2 ** ((pitches[note % pitches.length] - 69) / 12 + cents / 1200);
            // A bent or shaken note rings longer
            const isShaped = bend || vibrato;
            const buffer = context.createBuffer(1, length * context.sampleRate, context.sampleRate);
            const samples = buffer.getChannelData(0);
            let phase = 0;
            for (let i = 0; i < samples.length; i++) {
                const time = i / context.sampleRate;
                const moved = bend * Math.min(1, Math.max(0, (time - 0.08) / 0.1)) + (time > 0.2 ? vibrato * Math.sin(2 * Math.PI * 6 * (time - 0.2)) : 0);
                phase += hz * 2 ** (moved / 1200) / context.sampleRate;
                let value = 0;
                for (let part = 1; part <= 8; part++) value += Math.sin(2 * Math.PI * part * phase) / part * Math.exp(-time * (isShaped ? 1 + part * 0.3 : 3 + part));
                samples[i] = value * 0.25 * Math.min(1, time / 0.001) * Math.min(1, (length - time) / 0.02);
            }
            const source = context.createBufferSource();
            source.buffer = buffer;
            source.connect(mic.input);
            source.start(at / 1000);
            mic.played.push({ note, at });
        }
    }, { notes, pitches: LISTEN_NOTES, lap, inCount, firstMs });
}

export const panel = (page: Page) => page.getByRole("dialog", { name: "Listen" });
export const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
export const marks = (page: Page) =>
    page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>(".listen-mark:not([hidden])")].sort((a, b) =>
            parseFloat(a.style.top) - parseFloat(b.style.top) || parseFloat(a.style.left) - parseFloat(b.style.left)
        )
            .map((mark) => [...mark.children].map((row) => row.textContent).join(" · "))
    );
export const value = (page: Page, name: string) => panel(page).locator("dl div").filter({ hasText: name }).locator("dd");

export async function open(page: Page, techniques: Record<number, string> = {}) {
    await fakeMicrophone(page);
    await browserLibrary(page);
    await page.goto("/new-tab");
    await page.locator('input[type="file"]').setInputFiles({ name: "listen.gp", buffer: Buffer.from(listenScore(techniques)), mimeType: "application/octet-stream" });
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await page.getByRole("button", { name: "Add to library", exact: true }).click();
    await page.waitForURL(/\/tab\/[\w-]+$/);
    await page.waitForFunction(() => window.api?.player?.isReadyForPlayback && window.api.boundsLookup?.isFinished);
}

/** Turn it on, and measure the delay and the headphones. */
export async function listen(page: Page) {
    await button(page, "Listen").click();
    await panel(page).getByRole("button", { name: "Measure the delay" }).click();
    await expect(panel(page)).toContainText(/Heard [678] of 8 clicks/, { timeout: 8000 });
    await mic(page, { hearsApp: false });
    await panel(page).getByRole("button", { name: "Check with headphones on" }).click();
    await expect(panel(page)).toContainText("The input does not hear the app.", { timeout: 8000 });
}
