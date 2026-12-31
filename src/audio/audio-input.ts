/** The input that the Tuner and Listen hear: one choice for both, so what was tuned is also what is judged. */
export interface AudioInput {
    /** Empty for the browser's default one */
    inputId: string;
    /** 0 or 1, for an interface with two inputs */
    channel: number;
}

type Storage = Pick<globalThis.Storage, "getItem" | "setItem">;

const KEY = "audio-input";
const listeners = new Set<(input: AudioInput) => void>();

function parse(text: string | null): { inputId?: unknown; channel?: unknown } | null {
    try {
        const saved = JSON.parse(text ?? "null");
        return saved && typeof saved === "object" ? saved : null;
    } catch {
        return null;
    }
}

/** Before there was one choice, each kept its own: the one of Listen goes first, its delay was measured with it. */
export function readAudioInput(storage: Pick<Storage, "getItem"> = localStorage): AudioInput {
    const saved = [KEY, "listen-settings", "tuner-settings"].map((key) => parse(storage.getItem(key))).find((saved) => typeof saved?.inputId === "string");
    return { inputId: typeof saved?.inputId === "string" ? saved.inputId : "", channel: saved?.channel === 1 ? 1 : 0 };
}

/** Keeps the choice and tells the other side, which follows it at once. */
export function chooseAudioInput(change: Partial<AudioInput>, storage: Storage = localStorage): AudioInput {
    const before = readAudioInput(storage);
    const input = { ...before, ...change };
    input.channel = input.channel === 1 ? 1 : 0;
    storage.setItem(KEY, JSON.stringify(input));
    if (input.inputId !== before.inputId || input.channel !== before.channel) {
        listeners.forEach((listener) => listener(input));
    }
    return input;
}

/** @returns What stops listening */
export function watchAudioInput(listener: (input: AudioInput) => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

// Also a choice made in another tab
globalThis.addEventListener?.("storage", (event) => {
    if ((event as Event & { key?: string }).key === KEY) {
        const input = readAudioInput();
        listeners.forEach((listener) => listener(input));
    }
});
