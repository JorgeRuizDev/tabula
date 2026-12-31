// Exercise the exact binary used in the lab, without a Web Audio device.
const module = await WebAssembly.compile(await Deno.readFile(new URL("../../src/audio/wasm/tabula_audio.wasm", import.meta.url)));

function setup(rate: number, tuning = [64, 59, 55, 50, 45, 40]) {
    const api = new WebAssembly.Instance(module).exports as {
        memory: WebAssembly.Memory;
        init(rate: number, count: number): number;
        set_open(i: number, hz: number): void;
        pluck(index: number, fret: number, position: number, pickup: number, strength: number, palm: number, seed: number): void;
        damp(index: number): void;
        slide(index: number, fret: number, frames: number): void;
        render(frames: number): void;
    };
    const ptr = api.init(rate, tuning.length);
    tuning.forEach((midi, i) => api.set_open(i, 440 * 2 ** ((midi - 69) / 12)));
    const block = new Float32Array(api.memory.buffer, ptr, 128);
    function audio(frames: number) {
        const samples = new Float32Array(frames);
        for (let i = 0; i < frames; i += 128) {
            const n = Math.min(128, frames - i);
            api.render(n);
            samples.set(block.subarray(0, n), i);
        }
        if (!samples.every(Number.isFinite)) {
            throw Error("non-finite output");
        }
        return samples;
    }
    const play = (index: number, fret = 0, palm = 0) => api.pluck(index, fret, 0.145, 0.19, 0.75, palm, 19423);
    return { api, audio, play };
}

function rms(x: Float32Array) {
    return Math.sqrt(x.reduce((s, n) => s + n * n, 0) / x.length);
}

function check(ok: boolean, reason: string) {
    if (!ok) {
        throw Error(reason);
    }
}

function checkPitch(x: Float32Array, rate: number, hz: number) {
    // Look for the largest spectral peak around the fundamental in 1-cent increments.
    let peak = 0, cents = 0;
    for (let d = -15; d <= 15; d++) {
        const step = 2 * Math.PI * hz * 2 ** (d / 1200) / rate;
        let a = 0, b = 0;
        for (let i = 0; i < x.length; i++) {
            const y = x[i] * (1 - Math.cos(2 * Math.PI * i / x.length));
            a += y * Math.cos(i * step);
            b += y * Math.sin(i * step);
        }
        if (a * a + b * b > peak) {
            peak = a * a + b * b;
            cents = d;
        }
    }
    check(peak > 1 && Math.abs(cents) <= 2, `${hz} Hz: ${cents} cents, energy ${peak}`);
}

for (const rate of [44100, 48000]) {
    Deno.test(`G027 • tuning at ${rate} Hz`, () => {
        for (const [index, midi] of [64, 59, 55, 50, 45, 40].entries()) {
            const { play, audio } = setup(rate);
            play(index);
            checkPitch(audio(rate), rate, 440 * 2 ** ((midi - 69) / 12));
        }
    });
}

Deno.test("G027 • two strings at the same pitch are distinct and independently damped", () => {
    const a = setup(48000), b = setup(48000), both = setup(48000);
    a.play(0);
    b.play(1, 5);
    both.play(0);
    both.play(1, 5);
    const x = a.audio(2048), y = b.audio(2048), z = both.audio(2048);
    check(rms(x.map((s, i) => s - y[i])) > 0.01, "same timbre");
    check(z.every((s, i) => Math.abs(s - x[i] - y[i]) < 1e-6), "wrong sum");
    both.api.damp(0);
    both.audio(4096);
    b.audio(4096);
    const tail = b.audio(128);
    check(both.audio(128).every((s, i) => s === tail[i]), "other string interrupted");
});

Deno.test("G027 • legato preserves phase, then reaches target pitch", () => {
    const a = setup(48000), b = setup(48000);
    a.play(4);
    b.play(4);
    a.audio(10377);
    b.audio(10377);
    a.api.slide(4, 12, 4800);
    check(a.audio(1)[0] === b.audio(1)[0], "retriggered");
    a.audio(4799);
    checkPitch(a.audio(48000), 48000, 220);
});

Deno.test("G027 • palm mute decays, release silences, invalid events are ignored", () => {
    const a = setup(48000), b = setup(48000);
    a.play(5);
    b.play(5, 0, 1);
    check(rms(a.audio(12000).slice(-2000)) > 10 * rms(b.audio(12000).slice(-2000)), "palm mute");
    a.api.damp(5);
    a.audio(4096);
    a.play(6);
    a.play(0, NaN);
    check(rms(a.audio(1000)) === 0, "stuck voice");
});

if (import.meta.main) {
    const { api, play } = setup(48000);
    const cost = [];
    for (let k = 0; k < 11; k++) {
        const start = performance.now();
        for (let i = 0; i < 375; i++) {
            if (i % 125 === 0) {
                for (let j = 0; j < 6; j++) {
                    play(j);
                }
            }
            api.render(128);
        }
        if (k > 0) {
            cost.push(performance.now() - start);
        }
    }
    console.log("ms per second, 6 strings @ 48 kHz, 128 frames:", cost.map((n) => n.toFixed(2)).join(", "));
}

Deno.test("String count and tuning are independent of instrument family", () => {
    for (const tuning of [[52], [67, 60, 64, 69], [43, 38, 33, 28, 23], [64, 59, 55, 50, 45, 40, 35, 30], [...Array(12).fill(55), 45]]) {
        const { audio, play } = setup(48000, tuning);
        play(tuning.length - 1);
        checkPitch(audio(48000), 48000, 440 * 2 ** ((tuning[tuning.length - 1] - 69) / 12));
    }
});
