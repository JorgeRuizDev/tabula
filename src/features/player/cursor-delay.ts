/**
 * Output latency compensation (R22). With wireless headphones the sound arrives
 * late, so the cursor waits for it. Music, tempo and position stay untouched.
 *
 * The value belongs to this device: it is kept out of the user settings, which
 * can be copied to the server and loaded on another one.
 */
import { clamp } from "@/shared/math.ts";
const STORAGE_KEY = "audioLatencyMs";
export const MAX_LATENCY_MS = 500;

export function clampLatency(value: unknown): number {
    const latency = Number(value);
    return Number.isFinite(latency) ? clamp(Math.round(latency), 0, MAX_LATENCY_MS) : 0;
}

export function getAudioLatency(): number {
    return clampLatency(localStorage.getItem(STORAGE_KEY) ?? 0);
}

export function setAudioLatency(value: unknown): number {
    const latency = clampLatency(value);
    localStorage.setItem(STORAGE_KEY, String(latency));
    return latency;
}

interface CursorHost {
    /** Internal alphaTab method that moves the cursor to a tick */
    // deno-lint-ignore no-explicit-any
    _cursorUpdateTick(...args: any[]): void;
}

/** Returns a function that undoes it. */
export function delayCursor(host: CursorHost, isPlaying: () => boolean, latencyMs: number): () => void {
    if (latencyMs <= 0 || typeof host._cursorUpdateTick !== "function") {
        return () => {};
    }
    const original = host._cursorUpdateTick;
    const pending = new Set<ReturnType<typeof setTimeout>>();
    const clear = () => {
        pending.forEach(clearTimeout);
        pending.clear();
    };

    host._cursorUpdateTick = function (...args) {
        if (!isPlaying()) {
            // Paused: show the position as it is, and forget late updates
            clear();
            original.apply(host, args);
            return;
        }
        const timer = setTimeout(() => {
            pending.delete(timer);
            original.apply(host, args);
        }, latencyMs);
        pending.add(timer);
    };

    return () => {
        clear();
        host._cursorUpdateTick = original;
    };
}
