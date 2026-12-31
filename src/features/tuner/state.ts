import { reactive } from "vue";
import type { Tuning } from "./tunings.ts";

/** The tuner opens over any page. A song gives it the tuning of the track that is shown. */
export const tuner = reactive<{ isOpen: boolean; song: Tuning | null }>({ isOpen: false, song: null });

export function openTuner(): void {
    tuner.isOpen = true;
}
