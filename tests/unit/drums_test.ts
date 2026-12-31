import { assert, assertEquals, assertThrows } from "jsr:@std/assert@^1.0.17";
import { KIT_TAKES } from "../../src/audio/drum-kit.ts";
import { DrumKit } from "../../src/audio/drums.ts";
import { readRecording, RECORDING_RATE as KIT_RATE } from "../../src/audio/recordings.ts";

const size = Math.max(...Object.values(KIT_TAKES).flat(2).map(([at, length]) => at + length)) + 100;
/** Each sample says which take it belongs to */
const recording = () => {
    const side = new Int16Array(size);
    Object.values(KIT_TAKES).flat(2).forEach(([at, length], i) => side.fill(1000 + 100 * i, at, at + length));
    return { left: side, right: side };
};
const first = (kit: DrumKit, key: number, velocity: number, tick: number) => {
    const out = new Float32Array(200);
    kit.start(0, key, velocity, tick, 0).render(out, 100, 1);
    return out[100] / Math.min(1.25, (velocity / 0.75) ** 1.4);
};

Deno.test("The recording starts at its click, whatever silence the decoder adds", () => {
    const side = new Float32Array(KIT_RATE);
    side[1234] = 0.8;
    side[1244] = 0.5;
    const { left } = readRecording(side, side);
    assert(Math.abs(left[0] / 32767 - 0.8) < 1e-3);
    assert(Math.abs(left[10] / 32767 - 0.5) < 1e-3);
    assertThrows(() => readRecording(new Float32Array(100), new Float32Array(100)));
});

Deno.test("Stronger blows use other takes, and equal ones alternate but repeat with the score", () => {
    const kit = new DrumKit(recording(), KIT_RATE);
    assert(new Set([0.3, 0.6, 0.8].map((v) => first(kit, 38, v, 0).toFixed(5))).size === 3);
    for (const step of [240, 480, 960]) {
        const bar = Array.from({ length: 8 }, (_, i) => first(kit, 38, 0.75, i * step));
        assert(new Set(bar).size > 1, `step ${step}`);
        assertEquals(bar, Array.from({ length: 8 }, (_, i) => first(kit, 38, 0.75, i * step)));
    }
});

Deno.test("Closing the hi-hat stops the open one of the same track only, and no blow lasts for ever", () => {
    const kit = new DrumKit(recording(), 48000);
    const rms = (voice: ReturnType<DrumKit["start"]>) => {
        const out = new Float32Array(2 * 9600);
        voice.render(out, 9600, 1);
        return Math.abs(out.at(-1)!);
    };
    const [open, other] = [kit.start(0, 46, 0.75, 0, 0), kit.start(1, 46, 0.75, 0, 0)];
    kit.start(0, 42, 0.75, 480, 0);
    assert(rms(open) < rms(other) / 100);
    const crash = kit.start(0, 49, 0.75, 0, 0.01);
    const out = new Float32Array(2 * 4800);
    let blocks = 0;
    while (crash.render(out, 4800, 1)) {
        assert(++blocks < 100);
    }
    assert(blocks > 20 && out.every(Number.isFinite));
});

Deno.test("Brushes, machines and small percussion stay with the models", () => {
    const kit = new DrumKit(recording(), KIT_RATE);
    assertEquals([kit.plays(0, 38), kit.plays(16, 36), kit.plays(40, 38), kit.plays(25, 36), kit.plays(0, 54)], [true, true, false, false, false]);
});
