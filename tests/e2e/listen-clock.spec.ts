// The clock of listening (N11): where the app thinks that the music is, next to the real sound of the synthesizer.
import { centsBetween, Detector } from "../../src/features/listen/listen-detect.ts";
import { expect, type Page, test } from "./fixtures.ts";
import { browserLibrary, extendLoopTo } from "./helpers.ts";

// With this class alphaTab takes Deno for a browser and fails while loading.
delete (globalThis as { Window?: unknown }).Window;
const { listenScore, LISTEN_NOTES } = await import("./study.ts");

interface Taped {
    rate: number;
    /** Samples in base 64, by the frame of the first one */
    blocks: { frame: number; data: string }[];
    /** Time of the shared clock minus the one of the sound, in ms */
    offsets: number[];
    /** The clock of the sound at each of them, and how far each one is from real time */
    drift: { at: number; shared: number; sound: number }[];
    /** The same, from what each one says that is coming out */
    outputs: number[];
    places: { now: number; ms: number; speed: number; lap: number }[];
}

/** Keep what alphaTab sends to the speakers, dated by its own clock. */
async function tape(page: Page) {
    await page.addInitScript(() => {
        const code = `registerProcessor("tape", class extends AudioWorkletProcessor {
            process([[left]]) {
                if (left) this.port.postMessage({ frame: currentFrame, samples: left.slice() });
                return true;
            }
        })`;
        const tape = (window as any).tape = { context: null as AudioContext | null, blocks: [] as any[] };
        const connect = AudioNode.prototype.connect as any;
        const loaded = new WeakMap<BaseAudioContext, Promise<void>>();
        // alphaTab makes a new node each time that it plays
        AudioNode.prototype.connect = function (this: AudioNode, target: any, ...more: any[]) {
            if (target instanceof AudioDestinationNode && this instanceof AudioWorkletNode) {
                const context = tape.context = this.context as AudioContext;
                if (!loaded.has(context)) loaded.set(context, context.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: "text/javascript" }))));
                loaded.get(context)!.then(() => {
                    const node = new AudioWorkletNode(context, "tape", { numberOfOutputs: 0 });
                    node.port.onmessage = ({ data }) => tape.blocks.push(data);
                    connect.call(this, node);
                });
            }
            return connect.call(this, target, ...more);
        } as any;
    });
}

async function record(page: Page, seconds: number): Promise<Taped> {
    return page.evaluate(async (seconds) => {
        const tape = (window as any).tape;
        const player = window.cuePlayer as any;
        tape.blocks.length = 0;
        while (!tape.context) await new Promise((resolve) => setTimeout(resolve, 5));
        const [offsets, outputs, places]: [number[], number[], any[]] = [[], [], []];
        const drift: any[] = [];
        const until = performance.now() + seconds * 1000;
        while (performance.now() < until) {
            await new Promise((resolve) => setTimeout(resolve, 10));
            const now = player.clock.now();
            const sound = tape.context.currentTime * 1000;
            offsets.push(now - sound);
            drift.push({ at: sound, shared: now - performance.now(), sound: sound - performance.now() });
            const [a, b] = [player.clock.context, tape.context].map((context: AudioContext) => context.getOutputTimestamp());
            if (a.performanceTime && b.performanceTime) {
                outputs.push(a.contextTime! * 1000 - a.performanceTime - b.contextTime! * 1000 + b.performanceTime);
            }
            const place = player.music.project(now);
            if (place) places.push({ now, ms: place.ms, speed: place.speed, lap: player.lap });
        }
        const blocks: { frame: number; parts: Float32Array[] }[] = [];
        let next = -1;
        for (const { frame, samples } of tape.blocks) {
            if (frame !== next) blocks.push({ frame, parts: [] });
            blocks.at(-1)!.parts.push(samples);
            next = frame + samples.length;
        }
        const encode = async (parts: Float32Array[]) => {
            const url = await new Promise<string>((resolve) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result as string);
                reader.readAsDataURL(new Blob(parts as BlobPart[]));
            });
            return url.slice(url.indexOf(",") + 1);
        };
        return {
            rate: tape.context.sampleRate,
            blocks: await Promise.all(blocks.map(async ({ frame, parts }) => ({ frame, data: await encode(parts) }))),
            offsets,
            drift,
            outputs,
            places,
        };
    }, seconds);
}

const sorted = (values: number[]) => [...values].sort((a, b) => a - b);
const part = (values: number[], share: number) => sorted(values)[Math.min(values.length - 1, Math.floor(values.length * share))] ?? NaN;

/** Real time of each note minus the time at which the app expected it. */
function errorsOf({ rate, blocks, offsets, drift, places }: Taped) {
    // One of them can stall for a moment without the other
    const offsetAt = (ms: number) => part(offsets.filter((_, i) => Math.abs(drift[i].at - ms) < 100), 0.5);
    const attacks: { at: number; hz: number | null }[] = [];
    const byId = new Map<number, { at: number; hz: number | null }>();
    const detector = new Detector(rate, (heard) => {
        if (heard.type === "attack") {
            const attack = { at: heard.frame / rate * 1000 + offsetAt(heard.frame / rate * 1000), hz: null };
            byId.set(heard.id, attack);
            attacks.push(attack);
        } else byId.get(heard.id)!.hz = heard.hz;
    });
    for (const { frame, data } of blocks) {
        const bytes = Uint8Array.from(Buffer.from(data, "base64"));
        const samples = new Float32Array(bytes.buffer);
        for (let i = 0; i < samples.length; i += 512) detector.push(samples.subarray(i, i + 512), frame + i);
    }
    const errors: number[] = [];
    let expected = 0;
    places.slice(1).forEach((place, i) => {
        const before = places[i];
        LISTEN_NOTES.forEach((midi, note) => {
            const ms = note * 500;
            if (place.now - before.now > 100 || !(before.ms < ms && ms <= place.ms) || place.ms - before.ms > 200) return;
            expected++;
            const at = before.now + (ms - before.ms) / place.speed;
            const near = attacks.filter(({ at: heard, hz }) => Math.abs(heard - at) < 150 && hz && Math.abs(centsBetween(hz, 440 * 2 ** ((midi - 69) / 12))) < 60);
            if (near.length) errors.push(near.reduce((a, b) => Math.abs(b.at - at) < Math.abs(a.at - at) ? b : a).at - at);
        });
    });
    return { errors, expected };
}

test("the place of the music is within 15 ms of its sound @timing", async ({ page }) => {
    test.setTimeout(150_000);
    await tape(page);
    await browserLibrary(page);
    await page.goto("/new-tab");
    await page.locator('input[type="file"]').setInputFiles({ name: "listen.gp", buffer: Buffer.from(listenScore()), mimeType: "application/octet-stream" });
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await page.getByRole("button", { name: "Add to library", exact: true }).click();
    await page.waitForURL(/\/tab\/[\w-]+$/);
    await page.waitForFunction(() => window.api?.player?.isReadyForPlayback && window.api.boundsLookup?.isFinished);
    const button = (name: string) => page.getByRole("button", { name, exact: true });

    const all: number[] = [];
    const run = async (what: string, seconds: number) => {
        await button("Play").click();
        const taped = await record(page, seconds);
        await button("Pause").click();
        const { errors, expected } = errorsOf(taped);
        const size = errors.map(Math.abs);
        console.log(
            `${what}: ${errors.length} of ${expected} notes, median ${part(errors, 0.5).toFixed(1)}, from ${Math.min(...errors).toFixed(1)} to ${Math.max(...errors).toFixed(1)}, p95 ${
                part(size, 0.95).toFixed(1)
            } ms; ` +
                `clocks ${part(taped.offsets, 0.05).toFixed(1)} / ${part(taped.offsets, 0.5).toFixed(1)} / ${part(taped.offsets, 0.95).toFixed(1)}, output ${
                    part(taped.outputs, 0.5).toFixed(1)
                }; errors ${errors.map((e) => e.toFixed(0)).join(" ")}`,
        );
        // Without the detector: where the music would have started, seen from its own sound
        const middle = part(taped.offsets, 0.5);
        const origins = taped.places.filter(({ lap }) => lap === 1).map(({ now, ms, speed }) => now - middle - ms / speed);
        console.log(
            `Start of the music: from ${(Math.min(...origins) - part(origins, 0.5)).toFixed(1)} to ${(Math.max(...origins) - part(origins, 0.5)).toFixed(1)} ms, p5 ${
                (part(origins, 0.05) - part(origins, 0.5)).toFixed(1)
            }, p95 ${(part(origins, 0.95) - part(origins, 0.5)).toFixed(1)}`,
        );
        const each = taped.drift.filter((_, i) => i % 60 === 0);
        console.log(`shared ${each.map((d) => (d.shared - each[0].shared).toFixed(0)).join(" ")}\nsound ${each.map((d) => (d.sound - each[0].sound).toFixed(0)).join(" ")}`);
        expect(errors.length).toBeGreaterThan(expected * 0.9);
        all.push(...errors);
        await button("Return to the start").click();
    };
    await run("100 %", 16);
    await page.locator("#speed").fill("75");
    await page.locator("#speed").press("Enter");
    await page.waitForFunction(() => window.api.playbackSpeed === 0.75);
    await run("75 %", 16);
    await page.locator("#speed").fill("100");
    await page.locator("#speed").press("Enter");
    await page.waitForFunction(() => window.api.playbackSpeed === 1);
    await button("Loop").click();
    await extendLoopTo(page, 2);
    await run("Loop of two bars", 16);
    const p95 = part(all.map(Math.abs), 0.95);
    console.log(`All: ${all.length} notes, p95 ${p95.toFixed(1)} ms`);
    expect(p95).toBeLessThanOrEqual(15);
});
