/// <reference lib="dom" />
/** What was being practiced in each song, for the library to offer it again. It stays in this browser. */
import type { Place } from "../player/bar-map.ts";
import type { Preview } from "./preview.ts";

export interface LastPractice {
    id: string;
    /** One-based bars. `to` is missing without a loop. */
    from: number;
    to?: number;
    bpm: number;
    preview?: Preview;
    /** Where the cursor was. Missing in older ones. */
    place?: Place;
}

const KEY = "library:last";
/** A song takes about 1 KB */
const MAX_SONGS = 200;

const isValid = (last: LastPractice) => typeof last?.id === "string" && last.from > 0 && last.bpm > 0;

/** The most recent first */
function readAll(): LastPractice[] {
    try {
        const saved = JSON.parse(localStorage.getItem(KEY) ?? "[]");
        // It was a single song
        return (Array.isArray(saved) ? saved : [saved]).filter(isValid);
    } catch {
        return [];
    }
}

export function saveLastPractice(last: LastPractice): void {
    const others = readAll().filter(({ id }) => id !== last.id);
    localStorage.setItem(KEY, JSON.stringify([last, ...others].slice(0, MAX_SONGS)));
}

export function readLastPractice(id: string): LastPractice | undefined {
    return readAll().find((last) => last.id === id);
}

/** "yesterday" is said of the day, not of the last 24 hours. */
export function dayLabel(iso: string, now = new Date()): string {
    const date = new Date(iso);
    const start = (day: Date) => new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
    const days = Math.round((start(now) - start(date)) / 86400000);
    if (days <= 0) return "Today";
    if (days === 1) return "Yesterday";
    const year = date.getFullYear() === now.getFullYear() ? undefined : "numeric";
    return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year });
}
