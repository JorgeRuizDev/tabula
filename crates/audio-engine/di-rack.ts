// Diagnosis: a real DI recording through the same Rust rack as the modelled strings.
// deno run --allow-read --allow-write audio-engine/di-rack.ts <di.wav> <out-prefix> [seconds] [offset]
// If a real DI sounds credible here and the modelled strings do not, the strings are the problem.
import { scoreTone } from "../../src/audio/hybrid.ts";
import { packOrder } from "../../src/audio/ir.js";

const [input, prefix, seconds = "25", offset = "0"] = Deno.args;
const wasm = await WebAssembly.compile(await Deno.readFile(new URL("../../src/audio/wasm/tabula_audio.wasm", import.meta.url)));

/** What this script calls of the engine (wasm.rs) */
type Engine =
    & { memory: WebAssembly.Memory }
    & Record<
        "attack" | "damp" | "init" | "prepare_racks" | "process_rack" | "render" | "set_board" | "set_fx" | "set_open" | "set_order" | "set_rack" | "set_string_rack" | "set_wait",
        (...args: number[]) => number
    >;
const engine = () => new WebAssembly.Instance(wasm).exports as unknown as Engine;

function readWav(bytes: Uint8Array): { rate: number; samples: Float32Array } {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let pos = 12, rate = 0, channels = 1, bits = 16, format = 1;
    while (pos + 8 <= bytes.length) {
        const id = String.fromCharCode(...bytes.subarray(pos, pos + 4));
        const size = view.getUint32(pos + 4, true);
        if (id === "fmt ") {
            format = view.getUint16(pos + 8, true);
            channels = view.getUint16(pos + 10, true);
            rate = view.getUint32(pos + 12, true);
            bits = view.getUint16(pos + 22, true);
        } else if (id === "data") {
            const width = bits / 8, frames = Math.floor(size / (width * channels));
            const out = new Float32Array(frames);
            for (let i = 0; i < frames; i++) {
                let sum = 0;
                for (let c = 0; c < channels; c++) {
                    const at = pos + 8 + (i * channels + c) * width;
                    sum += format === 3 ? view.getFloat32(at, true) : bits === 24 ? (((bytes[at] | bytes[at + 1] << 8 | bytes[at + 2] << 16) << 8) >> 8) / 8388608 : view.getInt16(at, true) / 32768;
                }
                out[i] = sum / channels;
            }
            return { rate, samples: out };
        }
        pos += 8 + size + (size & 1);
    }
    throw Error("No data chunk");
}

function writeWav(path: string, rate: number, x: Float32Array) {
    const data = new Int16Array(x.length);
    for (let i = 0; i < x.length; i++) {
        data[i] = Math.max(-1, Math.min(1, x[i])) * 32767;
    }
    const head = new DataView(new ArrayBuffer(44));
    const text = (at: number, s: string) => [...s].forEach((c, i) => head.setUint8(at + i, c.charCodeAt(0)));
    text(0, "RIFF");
    head.setUint32(4, 36 + data.byteLength, true);
    text(8, "WAVEfmt ");
    head.setUint32(16, 16, true);
    head.setUint16(20, 1, true);
    head.setUint16(22, 1, true);
    head.setUint32(24, rate, true);
    head.setUint32(28, rate * 2, true);
    head.setUint16(32, 2, true);
    head.setUint16(34, 16, true);
    text(36, "data");
    head.setUint32(40, data.byteLength, true);
    const file = new Uint8Array(44 + data.byteLength);
    file.set(new Uint8Array(head.buffer));
    file.set(new Uint8Array(data.buffer), 44);
    Deno.writeFileSync(path, file);
}

const peakOf = (x: Float32Array) => x.reduce((p, v) => Math.max(p, Math.abs(v)), 0);
const rmsOf = (x: Float32Array) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);

const { rate, samples } = readWav(await Deno.readFile(input));
const di = samples.subarray(Math.round(Number(offset) * rate), Math.round((Number(offset) + Number(seconds)) * rate));

// The level of a modelled string, struck as the player does (strength 0.75), before the rack.
function modelledPeak(): number {
    const api = engine();
    const ptr = api.init(rate, 6);
    [64, 59, 55, 50, 45, 40].forEach((m, i) => api.set_open(i, 440 * 2 ** ((m - 69) / 12)));
    const buf = new Float32Array(api.memory.buffer, ptr, 128);
    let peak = 0;
    for (let b = 0; b < rate / 128; b++) {
        if (b === 0) {
            for (let s = 0; s < 6; s++) {
                api.attack(s, 440 * 2 ** (([64, 59, 55, 50, 45, 40][s] + 2 - 69) / 12), 2, 0.145, 0.19, 0.75, 0, 7 + s, 30);
            }
        }
        api.render(128);
        for (const v of buf) {
            peak = Math.max(peak, Math.abs(v));
        }
    }
    return peak;
}

const target = modelledPeak();
const gain = target / peakOf(di);
console.log(`DI ${input}: ${(di.length / rate).toFixed(1)} s at ${rate} Hz, scaled ${(20 * Math.log10(gain)).toFixed(1)} dB to the modelled chord peak ${target.toFixed(3)}`);

// The modelled strings play a riff: power chords and single notes in eighths at 100 BPM, each let go before the next.
const OPEN = [64, 59, 55, 50, 45, 40];
const RIFF: [string: number, fret: number][][] = [
    [[5, 0], [4, 2], [3, 2]],
    [[5, 0], [4, 2], [3, 2]],
    [[5, 3], [4, 5], [3, 5]],
    [[5, 3], [4, 5], [3, 5]],
    [[4, 0], [3, 2], [2, 2]],
    [[4, 0], [3, 2], [2, 2]],
    [[3, 2]],
    [[3, 4]],
    [[2, 2]],
    [[2, 4]],
    [[1, 3]],
    [[2, 4]],
    [[2, 2]],
    [[3, 4]],
    [[3, 2]],
    [[4, 0]],
];

/** The strings of `api`, already initialised with six, play the riff; `chain` processes each block in place. */
function play(api: Engine, ptr: number, frames: number, chain: (n: number) => void): Float32Array {
    const buf = new Float32Array(api.memory.buffer, ptr, 128);
    const out = new Float32Array(frames);
    const eighth = Math.round(rate * 0.3);
    let held: number[] = [];
    for (let i = 0; i < frames; i += 128) {
        const step = Math.floor(i / eighth);
        if (i % eighth < 128) {
            const notes = RIFF[step % RIFF.length];
            for (const s of held) {
                if (!notes.some(([next]) => next === s)) {
                    api.damp(s, 0);
                }
            }
            // The pick rests on the string, and then crosses the others from the lowest, as in the player
            notes.forEach(([s, fret], k) => {
                api.set_wait(s, Math.round(rate * (0.012 + 0.003 * k)), Math.round(rate * (notes.length > 1 ? 0.002 : 0.007)));
                api.attack(s, 440 * 2 ** ((OPEN[s] + fret - 69) / 12), fret, 0.145, 0.19, 0.72, 0, 101 + step * 7 + k, 30);
            });
            held = notes.map(([s]) => s);
        }
        const n = Math.min(128, frames - i);
        api.render(n);
        chain(n);
        out.set(buf.subarray(0, n), i);
    }
    return out;
}

const normalized = (x: Float32Array) => {
    const level = 0.1 / Math.max(rmsOf(x), 1e-9);
    return x.map((v) => v * level);
};

for (const [name, program] of [["limpio", 27], ["crunch", 29], ["distorsion", 30], ["rust-limpio", 27], ["rust-distorsion", 30], ["rust-di", -1]] as const) {
    const api = engine();
    const modelled = name.startsWith("rust");
    const ptr = api.init(rate, modelled ? 6 : 1);
    if (modelled) {
        OPEN.forEach((m, i) => api.set_open(i, 440 * 2 ** ((m - 69) / 12)));
    } else api.set_open(0, 82.4);
    api.prepare_racks(1);
    if (modelled) {
        for (let s = 0; s < 6; s++) {
            api.set_string_rack(s, 0, 0);
        }
    }
    if (program >= 0) {
        const t = scoreTone(program);
        api.set_rack(0, t.amp, t.drive / 100, t.tone / 100, t.chorus / 100, t.delay / 100);
        api.set_board(0, packOrder(t.order.filter((id) => id < 6)), t.bypass, t.cabinet, t.resonance / 100);
        api.set_order(0, packOrder(t.order.slice(0, 8)), packOrder(t.order.slice(8)));
        api.set_fx(0, t.gate / 100, t.pedal / 100, t.bass / 100, t.mid / 100, t.treble / 100, t.flanger / 100, t.reverb / 100, t.pickup, t.blend / 100);
    }
    let out: Float32Array;
    if (modelled) {
        out = play(api, ptr, rate * 12, (n) => program >= 0 && api.process_rack(0, n));
    } else {
        const buf = new Float32Array(api.memory.buffer, ptr, 128);
        out = new Float32Array(di.length);
        for (let i = 0; i < di.length; i += 128) {
            const n = Math.min(128, di.length - i);
            for (let j = 0; j < n; j++) {
                buf[j] = di[i + j] * gain;
            }
            api.process_rack(0, n);
            for (let j = 0; j < n; j++) {
                out[i + j] = buf[j];
            }
        }
    }
    // The same loudness for every file, so only the tone is compared
    writeWav(`${prefix}-${name}.wav`, rate, normalized(out));
    console.log(`${prefix}-${name}.wav`);
}
writeWav(`${prefix}-di.wav`, rate, normalized(di));
