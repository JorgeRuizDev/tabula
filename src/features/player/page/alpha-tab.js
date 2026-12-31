// alphaTab for the player page. It is loaded with the page, not with the app: the library opens without it.
import { useSynthWorker } from "@/audio/synth.ts";

export const alphaTab = await import("@coderline/alphatab");
export const { ScrollMode, StaveProfile } = alphaTab;
export const { PlayerState } = alphaTab.synth;

// The synthesizer of the worker plays the cues, the clicks and the Rust instruments too
useSynthWorker(alphaTab);
