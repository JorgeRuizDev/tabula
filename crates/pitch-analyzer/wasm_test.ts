import { assertAlmostEquals, assertEquals } from "jsr:@std/assert@^1.0.17";
import { analyze, type Note } from "../../src/features/pitch/pitch.ts";

const file = new URL(Deno.env.get("PITCH_WASM") ?? "./target/wasm32-unknown-unknown/release/pitch_analyzer.wasm", import.meta.url);
const built = await Deno.stat(file).then(() => true, () => false);

// Needs `cargo wasm` first
Deno.test({ name: "WASM: four minutes with 480 bent notes", ignore: !built }, async () => {
    const sampleRate = 44100;
    const pcm = new Float32Array(240 * sampleRate);
    const notes: Note[] = [];
    let phase = 0;
    for (let i = 0; i < 480; i++) {
        const start = i * 0.5;
        const bent = i % 2 === 1;
        const midi = 52 + (i * 7) % 30;
        for (let k = 0; k < 0.45 * sampleRate; k++) {
            const t = k / sampleRate;
            const cents = 15 + (bent ? 200 * Math.min(1, Math.max(0, (t - 0.1) / 0.1)) : 0);
            phase = (phase + 440 * 2 ** ((midi - 69 + cents / 100) / 12) / sampleRate) % 1;
            const wave = Math.sin(2 * Math.PI * phase) + 0.5 * Math.sin(4 * Math.PI * phase) + 0.3 * Math.sin(6 * Math.PI * phase);
            pcm[Math.round(start * sampleRate) + k] = 0.3 * wave * Math.min(1, t / 0.003);
        }
        // Every bend is written half a tone too low
        notes.push({ start, end: start + 0.45, midi, bend: bent ? [0, 100, 100] : undefined });
    }

    const module = await WebAssembly.compile(await Deno.readFile(file));
    const begin = performance.now();
    const result = await analyze(module, pcm, sampleRate, notes);
    console.log(`${(await Deno.stat(file)).size} bytes, ${Math.round(performance.now() - begin)} ms`);

    assertAlmostEquals(result.tuning, 15, 1);
    result.notes.forEach((n, i) => {
        assertEquals(n.flags.filter((f) => f !== "noAttack"), i % 2 ? ["bendHeight", "bendShape"] : [], `note ${i}`);
        assertAlmostEquals(n.peakCents, i % 2 ? 200 : 0, 3);
        assertAlmostEquals(n.curve.length * 0.005, n.end - n.start, 0.001);
    });
});
