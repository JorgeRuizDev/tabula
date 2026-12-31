/** The keys of the writer, in groups, as its help shows them */
import { ACTIONS, keyLabel, keysOf } from "./actions.ts";

const GROUPS: Record<string, string> = {
    view: "Cursor and view",
    selection: "Selection, rhythm and beat techniques",
    note: "Notes and techniques",
    beat: "Beats, chords and texts",
    bar: "Bars and form",
    track: "Tracks",
    edit: "Undo",
};

/** Actions numbered 1 to 4 or 2 to 9 show once, as a range */
const RANGES: Record<string, { label: string; keys: string }> = {
    voice1: { label: "Voice 1 to 4", keys: "Ctrl+Alt+1–4" },
    tuplet3: { label: "Group of 2 to 9", keys: "Ctrl+Alt+Shift+2–9" },
};

const NUMBERED = /^(duration|tuplet\d|voice\d)/;

export interface HelpGroup {
    name: string;
    items: { label: string; keys: string }[];
}

/** @param invertDuration Whether + makes the figure shorter, which swaps two keys */
export function helpGroups(invertDuration: boolean): HelpGroup[] {
    return Object.entries(GROUPS).map(([scope, name]) => ({
        name,
        items: ACTIONS.filter((item) => item.scope === scope && (!NUMBERED.test(item.id) || item.id in RANGES)).map((item) => {
            const range = RANGES[item.id];
            if (range) return { label: range.label, keys: keyLabel(range.keys) };
            const keys = keysOf(item, invertDuration).map((key) => keyLabel(key));
            return { label: item.label, keys: keys.join(" · ") || "No shortcut" };
        }),
    }));
}
