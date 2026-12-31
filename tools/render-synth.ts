/**
 * Renders a score with the synthesizer of the app, as the worker plays it, to a 16-bit stereo .wav.
 * deno run -A tools/render-synth.ts <score.gp> <out.wav> [seconds] [from seconds]
 * SOLO=1,2 plays only those tracks, SAMPLES=1 uses samples, HYBRID=1 enables Rust, DRY=1 disables the room.
 * HYBRID=1 uses each score program's full board. Setting AMP=0..6 or CABINET=0..3
 * uses the neutral manual board with those choices on all string tracks, as before.
 * ENSEMBLE=1 enables the optional Rust models for other instruments, with the recorded
 * drums, piano and strings, which need ffmpeg. RECORDED=0 leaves them out.
 */
import { articulationsMessage, collectArticulations } from "../src/audio/articulations.ts";
import { pickedScore } from "../src/audio/strokes.ts";
import { type Synthesizer, TrackBuses } from "../src/audio/track-bus.ts";
import { readRecording, type RecordingName } from "../src/audio/recordings.ts";
import { neutral } from "../src/audio/hybrid.ts";

// With this class alphaTab takes Deno for a browser and fails while loading.
delete (globalThis as { Window?: unknown }).Window;
const alphaTab = await import("npm:@coderline/alphatab@1.8.4");

const [input, output, secondsArg = "30", fromArg = "0"] = Deno.args;
const RATE = 44100;
const FRAMES = 64;
const font = Deno.env.get("SOUNDFONT") ?? new URL("../tests/fixtures/sonivox.sf2", import.meta.url).pathname.replace(/^\/(\w:)/, "$1");

collectArticulations(alphaTab);
const settings = new alphaTab.Settings();
const score = input.endsWith(".tex")
    ? alphaTab.importer.ScoreLoader.loadAlphaTex(await Deno.readTextFile(input), settings)
    : alphaTab.importer.ScoreLoader.loadScoreFromBytes(await Deno.readFile(input), settings);
const midi = new alphaTab.midi.MidiFile();
new alphaTab.midi.MidiFileGenerator(score, settings, new alphaTab.midi.AlphaSynthMidiFileHandler(midi)).generate();

const event = { on: () => () => {} };
const out = { sampleRate: RATE, ready: { on: (f: () => void) => f() }, sampleRequest: event, samplesPlayed: event };
for (const name of ["open", "activate", "play", "pause", "addSamples", "resetSamples", "destroy"]) {
    Object.assign(out, { [name]: () => {} });
}
// deno-lint-ignore no-explicit-any
const player: any = new alphaTab.synth.AlphaSynth(out as any, 500);
const buses = new TrackBuses({ samples: !!Deno.env.get("SAMPLES"), room: !Deno.env.get("DRY"), route: ({ track, route }) => console.log(track, route) });
buses.attach(player.synthesizer as Synthesizer);
buses.articulations.set(articulationsMessage().notes);
if (Deno.env.get("HYBRID")) {
    const module = await WebAssembly.compile(await Deno.readFile(new URL("../src/audio/wasm/tabula_audio.wasm", import.meta.url)));
    const amp = Number(Deno.env.get("AMP") ?? 0);
    const cabinet = Number(Deno.env.get("CABINET") ?? 0);
    if (!Number.isInteger(amp) || amp < 0 || amp > 6 || !Number.isInteger(cabinet) || cabinet < 0 || cabinet > 3) {
        throw Error("Use AMP=0..6 and CABINET=0..3");
    }
    if (Deno.env.get("ENSEMBLE") === "1" && Deno.env.get("RECORDED") !== "0") {
        const files: Record<RecordingName, string> = { drums: "drum-kit", piano: "piano", strings: "strings" };
        await Promise.all(
            Object.entries(files).map(async ([name, file]) => {
                const path = new URL(`../src/audio/${file}.mp3`, import.meta.url).pathname.replace(/^\/(\w:)/, "$1");
                const { stdout } = await new Deno.Command("ffmpeg", { args: ["-v", "error", "-i", path, "-f", "f32le", "-ac", "2", "-ar", "44100", "-"] }).output();
                const both = new Float32Array(stdout.buffer);
                buses.setRecording(name as RecordingName, readRecording(both.filter((_, i) => i % 2 === 0), both.filter((_, i) => i % 2 === 1)));
            }),
        );
    }
    const strings = pickedScore();
    const tones = Deno.env.has("AMP") || Deno.env.has("CABINET") ? Object.fromEntries([...new Set(strings.tracks)].map((track) => [track, { ...neutral, amp, cabinet }])) : undefined;
    buses.setEngine({ cmd: "tabula.engine", enabled: true, ensemble: Deno.env.get("ENSEMBLE") === "1", forced: [], score: strings, module, tones });
}
const solo = Deno.env.get("SOLO")?.split(",").map(Number);
buses.setMix(score.tracks.map((_, i) => ({ level: !solo || solo.includes(i) ? 1 : 0, pan: 0 })));
player.loadSoundFont(await Deno.readFile(font), false);
player.loadMidiFile(midi);
player.metronomeVolume = 0;
if (Number(fromArg) > 0) player.timePosition = Number(fromArg) * 1000;

const blocks = Math.ceil(Number(secondsArg) * RATE / FRAMES);
const stereo = new Float32Array(blocks * FRAMES * 2);
let [limited, deepest] = [0, 1];
const started = performance.now();
for (let i = 0; i < blocks; i++) {
    player.sequencer.fillMidiEventQueue();
    player.synthesizer.synthesize(stereo, i * FRAMES * 2, FRAMES);
    const { reduction } = (buses as unknown as { limiter: { reduction: number } }).limiter;
    limited += reduction < 0.891 ? 1 : 0;
    deepest = Math.min(deepest, reduction);
}
const took = performance.now() - started;

let peak = 0, sum = 0;
for (const s of stereo) {
    peak = Math.max(peak, Math.abs(s));
    sum += s * s;
}
const clipped = stereo.filter((s) => Math.abs(s) >= 1).length;
console.log(
    `${output}: ${Number(secondsArg)} s in ${took.toFixed(0)} ms (${(took / 10 / Number(secondsArg)).toFixed(2)} % of real time), peak ${peak.toFixed(3)}, rms ${
        (10 * Math.log10(sum / stereo.length)).toFixed(1)
    } dBFS, clipped ${clipped}, limiter over 1 dB in ${(100 * limited / blocks).toFixed(1)} % of blocks, at most ${(20 * Math.log10(deepest)).toFixed(1)} dB`,
);

const bytes = new Uint8Array(44 + stereo.length * 2);
const view = new DataView(bytes.buffer);
const text = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
text(0, "RIFF");
view.setUint32(4, 36 + stereo.length * 2, true);
text(8, "WAVEfmt ");
view.setUint32(16, 16, true);
view.setUint16(20, 1, true);
view.setUint16(22, 2, true);
view.setUint32(24, RATE, true);
view.setUint32(28, RATE * 4, true);
view.setUint16(32, 4, true);
view.setUint16(34, 16, true);
text(36, "data");
view.setUint32(40, stereo.length * 2, true);
stereo.forEach((s, i) => view.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, s)) * 32767), true));
await Deno.writeFile(output, bytes);
