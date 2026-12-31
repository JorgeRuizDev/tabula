// Small helpers shared by the pages: notices, preferences, the screen lock and the order of quick changes.
import { notify } from "@kyvg/vue3-notification";
import { parseMarks } from "../features/sync/sync-map.ts";
import { type Setting, SettingSchema } from "./settings.ts";

/** General MIDI programs of each instrument that can be preferred */
const preferredPrograms = { bass: [32, 39], guitar: [24, 31] } as const;

/**
 * The first track of the preferred instrument, found by its name or by its MIDI program.
 * @returns null without a preference or without such a track
 */
export function findPreferredTrack<T extends { name?: string; playbackInfo: { program: number } }>(tracks: T[], preferred: Setting["preferredInstrument"]): T | null {
    if (preferred === "none") return null;
    const [low, high] = preferredPrograms[preferred];
    return tracks.find(({ name, playbackInfo }) => (name ?? "").toLowerCase().includes(preferred) || (playbackInfo?.program >= low && playbackInfo?.program <= high)) ?? null;
}

export function successMessage(text: string): void {
    notify({ text, type: "success" });
}

/** Shows what went wrong. Anything that is not an Error is logged as it is. */
export function generalError(error: unknown): void {
    if (error instanceof Error) {
        notify({ text: error.message, type: "error" });
    } else {
        console.error("Unknown error", error);
        notify({ text: "Unknown error", type: "error" });
    }
}

/** Sync marks written as alphaTex, in the shape alphaTab expects */
export function convertAlphaTexSyncPoint(text: string) {
    return parseMarks(text).marks.map(({ bar, pass, ms, position }) => ({
        barIndex: bar,
        barOccurence: pass,
        millisecondOffset: ms,
        barPosition: position,
    }));
}

/** Preferences of this browser, with the defaults for what is missing or not valid */
export function getSetting(): Setting {
    const saved = localStorage.getItem("userSetting");
    let value: unknown = {};
    try {
        value = saved ? JSON.parse(saved) : {};
    } catch {
        // Not JSON: every preference takes its default
    }
    return SettingSchema.safeParse(value).data ?? SettingSchema.parse({});
}

/** The pages have the same paper as the score. The screen of a song chooses its own, over black panels. */
export function applyTheme(isSong: boolean): void {
    document.documentElement.dataset.bsTheme = isSong ? "dark" : getSetting().scoreColor;
}

/**
 * Runs the first action at once and then at most one in each period: the last one asked for while waiting.
 * For changes that arrive faster than they can be applied, like a held arrow key.
 */
export class Throttle {
    #waiting: ReturnType<typeof setTimeout> | null = null;
    #last: (() => void) | null = null;

    constructor(private readonly delay: number) {}

    run(action: () => void): void {
        if (this.#waiting !== null) {
            this.#last = action;
            return;
        }
        action();
        this.#waiting = setTimeout(() => {
            const next = this.#last;
            this.#waiting = this.#last = null;
            next?.();
        }, this.delay);
    }
}

let screenLock: WakeLockSentinel | null = null;

// The browser lets the lock go when the page is hidden: it is asked for again when the page comes back
document.addEventListener("visibilitychange", () => {
    if (screenLock && document.visibilityState === "visible") requestWakeLock();
});

/** Keeps the screen on while practising, where the browser allows it */
export async function requestWakeLock(): Promise<void> {
    if (!("wakeLock" in navigator)) return;
    try {
        screenLock = await navigator.wakeLock.request("screen");
    } catch (error) {
        console.warn("The screen may turn off", error);
    }
}

/** The screen may turn off again */
export async function releaseWakeLock(): Promise<void> {
    const lock = screenLock;
    screenLock = null;
    await lock?.release().catch(() => {});
}
