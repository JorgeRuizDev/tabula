/** Piper voices offered for the cues. Their licenses allow any use. */
export const MODEL_CACHE = "tabula-voice-models";

export const voices = [
    { id: "es_ES-davefx-medium", name: "Spanish (Spain) · davefx", megabytes: 63 },
    { id: "es_MX-ald-medium", name: "Spanish (Mexico) · ald", megabytes: 63 },
];
export const DEFAULT_VOICE = voices[0].id;

export function modelUrl(id: string): string {
    const [language, name, quality] = id.split("-");
    return `https://huggingface.co/rhasspy/piper-voices/resolve/main/${language.slice(0, 2)}/${language}/${name}/${quality}/${id}.onnx`;
}
