// The microphone or the interface, for the parts that listen to the musician: the tuner and Listen.

export interface Input {
    id: string;
    name: string;
}

/** Why there can be no microphone here, empty when there can. */
export function missingSupport(): string {
    if (!window.isSecureContext) {
        return "The browser only gives the microphone to pages with HTTPS, or opened as localhost.";
    }
    return !navigator.mediaDevices?.getUserMedia || !("AudioWorkletNode" in window) ? "This browser cannot listen to a microphone." : "";
}

/** The names are empty until the microphone was allowed once. */
export async function listInputs(): Promise<Input[]> {
    const devices = await navigator.mediaDevices?.enumerateDevices() ?? [];
    return devices.filter(({ kind, deviceId }) => kind === "audioinput" && deviceId).map(({ deviceId, label }, i) => ({ id: deviceId, name: label || `Input ${i + 1}` }));
}

/**
 * Opens an input as an instrument needs it, or throws a `Failure` that says what to do.
 * @param retry How to try again, at the end of the sentence: "try again"
 */
export async function openInput(inputId: string, retry: string, Failure: new (message: string) => Error): Promise<MediaStream> {
    const missing = missingSupport();
    if (missing) throw new Failure(missing);
    try {
        return await navigator.mediaDevices.getUserMedia({
            // Made for speech: they erase notes and change their level
            audio: { deviceId: inputId ? { exact: inputId } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: 2 } },
        });
    } catch (error) {
        const reasons: Record<string, string> = {
            NotAllowedError: `The browser did not give access to the microphone. Allow it in the settings of this site and ${retry}.`,
            NotFoundError: "No microphone or interface was found. Connect one and try again.",
            OverconstrainedError: "The input that was chosen is not connected. Choose another one.",
            NotReadableError: "Another program is using the input. Close it and try again.",
        };
        const name = error instanceof DOMException ? error.name : "";
        throw new Failure(reasons[name] ?? `The input does not open: ${error instanceof Error ? error.message : error}`);
    }
}
