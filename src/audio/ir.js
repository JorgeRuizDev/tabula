/** Decode a local cabinet response. The engine resamples to the playback rate. */
export async function readImpulse(file) {
    if (!file.size || file.size > 1024 * 1024) throw Error("Invalid IR size");
    const bytes = await file.arrayBuffer();
    const header = new DataView(bytes);
    if (header.getUint32(0) !== 0x52494646 || header.getUint32(8) !== 0x57415645) throw Error("Expected WAV");
    const context = new OfflineAudioContext(1, 1, 48000);
    const decoded = await context.decodeAudioData(bytes);
    const mono = new Float32Array(decoded.length);
    for (let channel = 0; channel < decoded.numberOfChannels; channel++) {
        const data = decoded.getChannelData(channel);
        for (let i = 0; i < mono.length; i++) {
            if (!Number.isFinite(data[i]) || Math.abs(data[i]) > 16) throw Error("Invalid IR peak");
            mono[i] += data[i] / decoded.numberOfChannels;
        }
    }
    const peak = mono.reduce((max, x) => Math.max(max, Math.abs(x)), 0);
    if (peak < 1e-6) throw Error("Empty IR");
    // Keep the onset inside the FIR even when the file has a long silent lead-in.
    const start = mono.findIndex((x) => Math.abs(x) >= peak * 0.001);
    const samples = mono.slice(start, start + 8192);
    for (let i = 0; i < samples.length; i++) samples[i] /= peak;
    return { name: file.name, samples, rate: decoded.sampleRate };
}

export function loadImpulse(api, rack, impulse) {
    const { samples, rate } = impulse;
    if (!samples.length || samples.length > 8192) return false;
    new Float32Array(api.memory.buffer, api.ir_buffer(), samples.length).set(samples);
    return !!api.load_ir(rack, samples.length, rate);
}

export function packOrder(order) {
    return order.reduce((bits, id, index) => bits | id << (index * 4), 0);
}
