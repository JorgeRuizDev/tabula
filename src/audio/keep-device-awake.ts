// Firefox lets the output device sleep while a recording is paused, and waking it takes up to a second:
// the start of the music would be lost. An inaudible tone keeps it awake while the player is open.
// Its own context, because it is closed with the page and the shared one is not (see context.ts).

let tone: AudioContext | null = null;

/** Needs a gesture of the musician the first time */
export function keepDeviceAwake(): void {
    if (!navigator.userAgent.includes("Firefox")) return;
    try {
        if (!tone) {
            tone = new AudioContext();
            const level = new GainNode(tone, { gain: 1e-5 });
            const source = new OscillatorNode(tone);
            source.connect(level);
            level.connect(tone.destination);
            source.start();
        }
        tone.resume().catch(() => {});
    } catch (error) {
        console.warn("The output device may sleep between plays", error);
    }
}

export function letDeviceSleep(): void {
    tone?.close().catch(() => {});
    tone = null;
}
