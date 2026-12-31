import { shallowRef } from "vue";
import type { SongList } from "./library.ts";

/** The lists, for the top bar and the library to show the same ones. */
export const shownLists = shallowRef<SongList[]>([]);
