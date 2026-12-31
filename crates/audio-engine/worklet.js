import { loadImpulse } from "../../src/audio/ir.js";

class GuitarOutput extends AudioWorkletProcessor {
    constructor({ processorOptions }) {
        super();
        this.api = new WebAssembly.Instance(processorOptions.module).exports;
        this.ensemblePtr = this.api.ensemble_init(sampleRate, 8);
        this.voices = new Uint32Array(8);
        this.pitches = new Float32Array(8);
        this.next = 0;
        this.configure(processorOptions.strings);
        this.port.onmessage = ({ data }) => {
            const { kind, string, fret, position, pickup, strength, palm } = data;
            if (kind === "layout") {
                this.configure(data.strings);
            } else if (kind === "rack") {
                if (data.impulse && !loadImpulse(this.api, 0, data.impulse)) {
                    this.port.postMessage({ kind: "invalid-ir" });
                    return;
                }
                this.api.set_rack(0, ...data.values);
                this.api.set_board(0, ...data.board);
                this.api.set_order(0, ...data.order);
                this.api.set_fx(0, ...data.fx);
            } else if (kind === "stop") {
                this.api.reset();
                this.voices.fill(0);
            } else if (kind === "stop-ensemble") {
                this.voices.fill(0);
            } else if (kind === "ensemble") {
                const { program, key, velocity, drum } = data;
                const slot = this.next++ % this.voices.length;
                const hz = 440 * 2 ** ((key - 69) / 12);
                if (this.api.ensemble_start(slot, program, key, hz, velocity, 19423 + key, drum, 0)) {
                    this.pitches[slot] = hz;
                    this.voices[slot] = Math.round(sampleRate * 0.8);
                }
            } else if (kind === "slide") {
                this.api.slide(string, fret, Math.round(sampleRate * data.duration));
            } else if (kind === "pick") {
                const seed = 19423 + string * 503;
                // The pick rests on the string before it lets go, as in the player
                this.api.set_wait(string, Math.round(sampleRate * 0.012), Math.round(sampleRate * 0.004));
                if (data.program === null) {
                    this.api.pluck(string, fret, position, pickup, strength, palm, seed);
                } else this.api.attack(string, data.hz, fret, position, pickup, strength, palm, seed, data.program);
            }
        };
    }

    configure(strings) {
        this.count = strings.length;
        const ptr = this.api.init(sampleRate, this.count);
        if (!ptr) {
            throw Error("Afinación no admitida");
        }
        strings.forEach((midi, i) => this.api.set_open(i, 440 * 2 ** ((midi - 69) / 12)));
        if (!this.api.prepare_racks(1)) {
            throw Error("No se pudo preparar la cadena");
        }
        strings.forEach((_, i) => this.api.set_string_rack(i, 0, 0));
        this.samples = new Float32Array(this.api.memory.buffer, ptr, 128);
        this.ensemble = new Float32Array(this.api.memory.buffer, this.ensemblePtr, 128);
    }

    process(_inputs, outputs) {
        const channel = outputs[0][0];
        for (let i = 0; i < channel.length; i += 128) {
            const n = Math.min(128, channel.length - i);
            this.api.render(n);
            this.api.process_rack(0, n);
            for (let j = 0; j < n; j++) {
                channel[i + j] = this.samples[j];
            }
            for (let slot = 0; slot < this.voices.length; slot++) {
                if (!this.voices[slot]) {
                    continue;
                }
                const alive = this.api.ensemble_render(slot, n, this.pitches[slot], Number(this.voices[slot] === 1));
                for (let j = 0; j < n; j++) {
                    channel[i + j] += this.ensemble[j];
                }
                this.voices[slot] = alive ? Math.max(1, this.voices[slot] - n) : 0;
            }
        }
        return true;
    }
}
registerProcessor("tabula-audio", GuitarOutput);
