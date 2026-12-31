/**
 * Speaks with a Piper voice inside the browser (R63). The text never leaves this device.
 * The model is downloaded once, only when the musician asks for it.
 */
import * as ort from "onnxruntime-web/wasm";
import wasm from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import { phonemeIds, phonemize } from "./voice-text.ts";
import { MODEL_CACHE, modelUrl } from "./voice-list.ts";

// More than one thread needs headers that a static server may not send
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = { wasm };

interface Model {
    id: string;
    session: ort.InferenceSession;
    config: { audio: { sample_rate: number }; inference: { noise_scale: number; length_scale: number; noise_w: number }; phoneme_id_map: Record<string, number[]> };
}

let model: Promise<Model> | undefined;
let modelId = "";
let queue: Promise<unknown> = Promise.resolve();

async function install(id: string, onProgress: (part: number) => void): Promise<void> {
    const cache = await caches.open(MODEL_CACHE);
    const config = await fetch(modelUrl(id) + ".json");
    const response = await fetch(modelUrl(id));
    if (!config.ok || !response.ok || !response.body) {
        throw new Error("The voice could not be downloaded");
    }
    const total = Number(response.headers.get("content-length")) || 0;
    let done = 0;
    const counter = new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
        transform(chunk, controller) {
            done += chunk.byteLength;
            onProgress(total ? done / total : 0);
            controller.enqueue(chunk);
        },
        flush(controller) {
            if (total && done < total) {
                controller.error(new Error("The download of the voice was cut"));
            }
        },
    });
    await cache.put(modelUrl(id), new Response(response.body.pipeThrough(counter)));
    // Last, because it is what says that the voice is installed
    await cache.put(modelUrl(id) + ".json", config);
}

async function load(id: string): Promise<Model> {
    const cache = await caches.open(MODEL_CACHE);
    const [config, weights] = await Promise.all([cache.match(modelUrl(id) + ".json"), cache.match(modelUrl(id))]);
    if (!config || !weights) {
        throw new Error("This voice is not downloaded");
    }
    const session = await ort.InferenceSession.create(new Uint8Array(await weights.arrayBuffer()), { executionProviders: ["wasm"] });
    return { id, session, config: await config.json() };
}

async function speak(text: string, id: string): Promise<{ samples: Float32Array<ArrayBuffer>; sampleRate: number }> {
    if (modelId !== id) {
        modelId = id;
        model = load(id);
        model.catch(() => modelId = "");
    }
    const { session, config } = await model!;
    const ids = phonemeIds(phonemize(text, id.slice(0, 5)), config.phoneme_id_map);
    const { noise_scale, length_scale, noise_w } = config.inference;
    const result = await session.run({
        input: new ort.Tensor("int64", BigInt64Array.from(ids.map(BigInt)), [1, ids.length]),
        input_lengths: new ort.Tensor("int64", BigInt64Array.from([BigInt(ids.length)]), [1]),
        // Less variation than the default: these are short orders
        scales: new ort.Tensor("float32", Float32Array.from([Math.min(noise_scale, 0.5), length_scale, Math.min(noise_w, 0.333)]), [3]),
    });
    return { samples: trim(Object.values(result)[0].data as Float32Array, config.audio.sample_rate), sampleRate: config.audio.sample_rate };
}

/** The silence around the voice would make it start late and not fit. */
function trim(samples: Float32Array, sampleRate: number): Float32Array<ArrayBuffer> {
    const margin = Math.round(sampleRate * 0.02);
    const isLoud = (sample: number) => Math.abs(sample) > 0.01;
    const first = Math.max(0, samples.findIndex(isLoud) - margin);
    const last = Math.min(samples.length, samples.findLastIndex(isLoud) + margin);
    return new Float32Array(last > first ? samples.subarray(first, last) : samples);
}

self.onmessage = ({ data }) => {
    queue = queue.then(async () => {
        const { request } = data;
        try {
            if (data.cmd === "install") {
                await install(data.voice, (progress) => self.postMessage({ request, progress }));
                self.postMessage({ request, result: true });
            } else {
                const result = await speak(data.text, data.voice);
                self.postMessage({ request, result }, { transfer: [result.samples.buffer] });
            }
        } catch (error) {
            self.postMessage({ request, error: error instanceof Error ? error.message : String(error) });
        }
    });
};
