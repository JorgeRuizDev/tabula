export type Panel = "track" | "audio" | "speed" | "countIn" | "metronome" | "volume" | "transpose" | "sync" | "cues" | "strum" | "listen" | "settings" | "more" | "sections";

/** A section of the song, in written bars. Without a name, what comes before the first one. */
export interface Part {
    name: string;
    index: number;
    bars: number;
}

export type Command =
    | "start"
    | "play"
    | "loop"
    | "countIn"
    | "metronome"
    | "solo"
    | "mute"
    | "cues"
    | "strumming"
    | "listen"
    | "pitch"
    | "resize"
    | "stepBpm"
    | "bpm"
    | "speed"
    | "stepVolume"
    | "volume"
    | "stepTranspose"
    | "transpose";

export interface ToolbarState {
    track: string;
    instrument: string;
    /** Name of what sounds */
    source: string;
    playing: boolean;
    counting: boolean;
    speed: string;
    bpm: string;
    /** Range of the BPM, which depends on the written tempo */
    minBpm: number;
    maxBpm: number;
    transpose: number;
    volume: number;
    loop: boolean;
    /** Where the loop starts and ends, empty without one */
    loopLabel: string;
    countIn: boolean;
    countInBars: number;
    /** When the count-in is heard again, empty if it does not apply */
    countInLaps: string;
    metronome: boolean;
    metronomeLevel: number;
    metronomeReason: string;
    solo: boolean;
    mute: boolean;
    /** Why the synthesizer-only controls are off, empty when they work */
    mixReason: string;
    compact: boolean;
    video: boolean;
    /** Cues and strumming, only for songs of this browser */
    hasCues: boolean;
    cues: boolean;
    cueCount: number;
    strumming: boolean;
    /** Listening to the musician, with the songs of this browser */
    listening: boolean;
    /** Notes in time of the last lap, empty without any */
    listenResult: string;
    pitch: boolean;
}

/** In semitones */
export const MAX_TRANSPOSE = 12;

interface BaseControl {
    key: string;
    label: string;
    panel?: Panel;
    reason?: string;
    shortcut?: string;
    settingsKey?: string;
}

export interface ButtonControl extends BaseControl {
    kind: "button";
    icon: string;
    /** Text under the icon, when it is not the label */
    caption?: string;
    value?: string;
    /** Only in the help */
    detail?: string;
    command?: Command;
    /** Only in the ones that can be turned on and off */
    pressed?: boolean;
}

export interface ValueField {
    command: Command;
    label: string;
    value: string;
    unit: string;
    min: number;
    max: number;
}

/** A number that is typed on the bar, or moved in steps */
export interface ValueControl extends BaseControl {
    kind: "value";
    step: Command;
    less: string;
    more: string;
    fields: ValueField[];
}

export type Control = ButtonControl | ValueControl;

export const panelNames: Record<Panel, string> = {
    sections: "Sections",
    track: "Tracks and mix",
    audio: "Sound",
    speed: "Speed",
    countIn: "Count in",
    metronome: "Metronome",
    volume: "Volume",
    transpose: "Transpose",
    sync: "Sync marks",
    cues: "Cues",
    strum: "Strumming patterns",
    listen: "Listen",
    settings: "Settings",
    more: "All controls",
};
