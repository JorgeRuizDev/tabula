// The preferences of this browser and their defaults. Their names are those that browsers have saved.
import { z } from "zod";

/** Values of alphaTab's ScrollMode. Importing it from there would load the whole engine with the library (N15). */
export const ScrollMode = { Off: 0, Continuous: 1, OffScreen: 2, Smooth: 3 } as const;

const flag = (byDefault: boolean) => z.boolean().default(byDefault);
const oneOf = <const T extends readonly [string, ...string[]]>(values: T, byDefault: T[number]) => z.enum(values).default(byDefault);

/** Each preference falls back to its default when it is missing or no longer valid */
const PREFERENCES = {
    // Notation, paper and size of the score
    scoreStyle: oneOf(["tab", "score-tab", "score", "auto", "horizontal-tab"], "tab"),
    scoreColor: oneOf(["light", "dark"], "light"),
    /** Saved as "louis-bass-v" by versions before Tabula */
    noteColor: z.preprocess((saved) => (saved === "louis-bass-v" ? "five-string" : saved), z.enum(["rocksmith", "five-string", "none"])).default("none"),
    scale: z.number().min(0.1).default(1),
    /** Bars per line, 0 for as many as fit */
    barsPerRow: z.number().int().min(0).max(8).default(0),
    scrollMode: z.enum(ScrollMode).default(ScrollMode.Continuous),
    // What the score shows over it
    showKeySignature: flag(false),
    showSyncOffset: flag(true),
    showLyrics: flag(true),
    showCueMarks: flag(true),
    // The rest of the screen
    /** Rehearsal bar with only icons and values */
    toolbarAutoHide: flag(false),
    /** Corner of the video and the strumming guide */
    cornerSide: oneOf(["right", "left"], "right"),
    groupByArtist: flag(true),
    preferredInstrument: oneOf(["none", "bass", "guitar"], "none"),
    /** Clicks per beat and whether a new bar stands out (R58) */
    metronome: z.object({
        subdivision: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).catch(1),
        accent: z.boolean().catch(true),
    }).catch({ subdivision: 1, accent: true }),
};

export const SettingSchema = z.object(PREFERENCES);
export type Setting = z.output<typeof SettingSchema>;
