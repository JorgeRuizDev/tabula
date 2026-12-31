// One audio context for the short sounds that the app makes itself: the count-in and the preview of a
// pitch shape. Each context has its own clock and its own output stream, and a phone pays for each one.
// alphaTab has its own, and so does the tuner, which closes it when it stops listening.

let shared: AudioContext | undefined;

export function audioContext(): AudioContext {
    return shared ??= new AudioContext({ latencyHint: "interactive" });
}
