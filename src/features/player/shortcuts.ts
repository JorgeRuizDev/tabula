/**
 * Keyboard shortcuts of the player (N04). A focused field gets the keys first,
 * then a focused control, then the player.
 */
export type ShortcutAction =
    | "playPause"
    | "returnToStart"
    | "previousBar"
    | "nextBar"
    | "playSelection"
    | "playFirstNotes"
    | "toggleLoop"
    | "nextLoopNote"
    | "previousLoopNote"
    | "nextLoopStartNote"
    | "previousLoopStartNote"
    | "toggleCountIn"
    | "toggleMetronome"
    | "faster"
    | "slower"
    | "follow"
    | "beginner"
    | "configureSpeed"
    | "configureCountIn"
    | "configureMetronome"
    | "escape"
    | "leaveField";

/** Shared by the toolbar, the shortcut reference and the key handler. */
export const settingsKeys = {
    speed: "V",
    countIn: "Shift + C",
    metronome: "Shift + N",
};

export const actionKeys = {
    play: "Space",
    start: "Backspace",
    loop: "L",
    countIn: "C",
    metronome: "N",
    speed: "+ −",
};

const settingsActions = {
    speed: "configureSpeed",
    countIn: "configureCountIn",
    metronome: "configureMetronome",
} as const;

/** Shown in the practice panel. */
export const SHORTCUT_HELP: { keys: string; label: string }[] = [
    { keys: actionKeys.play, label: "Play, pause or cancel the count" },
    { keys: actionKeys.start, label: "Return to the start. While playing with a count-in, count and play again" },
    { keys: "← →", label: "Previous or next bar" },
    { keys: "↑", label: "Play the selection" },
    { keys: "S", label: "Play from the first notes" },
    { keys: actionKeys.loop, label: "Loop" },
    { keys: "Shift + ← →", label: "Move the end of the loop, note by note" },
    { keys: "Ctrl + Shift + ← →", label: "Move the start of the loop, note by note" },
    { keys: "Shift + click", label: "Take the loop to that note" },
    { keys: actionKeys.countIn, label: "Count-in" },
    { keys: actionKeys.metronome, label: "Metronome" },
    { keys: actionKeys.speed, label: "One BPM faster or slower" },
    { keys: settingsKeys.speed, label: "Speed settings" },
    { keys: settingsKeys.countIn, label: "Count-in settings" },
    { keys: settingsKeys.metronome, label: "Metronome settings" },
    { keys: "Right-click", label: "Settings of a control" },
    { keys: "F", label: "Go to the cursor and follow it" },
    { keys: "B", label: "Beginner mode: the neck instead of the tab" },
    { keys: "Esc", label: "Cancel the count or close the panel" },
];

interface TargetLike {
    tagName?: string;
    type?: string;
    isContentEditable?: boolean;
    getAttribute?(name: string): string | null;
}

export interface KeyLike {
    code: string;
    key: string;
    ctrlKey?: boolean;
    metaKey?: boolean;
    altKey?: boolean;
    shiftKey?: boolean;
    repeat?: boolean;
    target?: unknown;
}

const NON_TEXT_INPUTS = ["button", "checkbox", "radio", "submit", "reset", "file", "color", "image", "range"];
const SLIDER_KEYS = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"];

export function isTextField(target: unknown): boolean {
    const el = target as TargetLike | null;
    const tag = el?.tagName?.toUpperCase();
    return !!el?.isContentEditable || tag === "TEXTAREA" || tag === "SELECT" || (tag === "INPUT" && !NON_TEXT_INPUTS.includes(el?.type ?? "text"));
}

function isSlider(target: unknown): boolean {
    const el = target as TargetLike | null;
    return el?.tagName?.toUpperCase() === "INPUT" && el.type === "range";
}

function isControl(target: unknown): boolean {
    const el = target as TargetLike | null;
    const tag = el?.tagName?.toUpperCase() ?? "";
    return ["BUTTON", "A", "SUMMARY", "INPUT", "AUDIO", "VIDEO"].includes(tag) || el?.getAttribute?.("role") === "button";
}

export function resolveShortcut(e: KeyLike): ShortcutAction | null {
    if (isTextField(e.target)) {
        const isSelect = (e.target as TargetLike).tagName?.toUpperCase() === "SELECT";
        return !isSelect && (e.key === "Enter" || e.key === "Escape") ? "leaveField" : null;
    }
    // A slider moves with the arrows and leaves the other keys, Space too
    if (isSlider(e.target)) {
        if (SLIDER_KEYS.includes(e.code)) {
            return null;
        }
    } else if ((e.key === " " || e.key === "Enter") && isControl(e.target)) {
        return null;
    }
    if (e.metaKey || e.altKey) {
        return null;
    }
    if (e.shiftKey && e.code === "ArrowRight") {
        return e.ctrlKey ? "nextLoopStartNote" : "nextLoopNote";
    }
    if (e.shiftKey && e.code === "ArrowLeft") {
        return e.ctrlKey ? "previousLoopStartNote" : "previousLoopNote";
    }
    if (e.ctrlKey) {
        return null;
    }

    // Keys that may be held down
    switch (e.code) {
        case "ArrowLeft":
            return "previousBar";
        case "ArrowRight":
            return "nextBar";
    }
    switch (e.key) {
        case "+":
            return "faster";
        case "-":
            return "slower";
    }

    if (e.repeat) {
        return null;
    }
    for (const [name, keys] of Object.entries(settingsKeys)) {
        const letter = keys.slice(-1);
        if (e.code === "Key" + letter && !!e.shiftKey === keys.startsWith("Shift")) {
            return settingsActions[name as keyof typeof settingsActions];
        }
    }
    switch (e.code) {
        case "Space":
            return "playPause";
        case "Backspace":
            return "returnToStart";
        case "ArrowUp":
            return "playSelection";
        case "Escape":
            return "escape";
        case "KeyS":
            return "playFirstNotes";
        case "KeyL":
            return "toggleLoop";
        case "KeyC":
            return "toggleCountIn";
        case "KeyN":
            return "toggleMetronome";
        case "KeyF":
            return "follow";
        case "KeyB":
            return "beginner";
        default:
            return null;
    }
}
