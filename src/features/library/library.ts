// The library of the app: the data layer of src/data, holding the manifests of features/library/gpc.ts.
// Pages import `library` from here; nothing else opens the database.
import { createIndexedDbLibrary } from "@/data/indexeddb.ts";
import type { SongList, StoredSong } from "@/data/types.ts";
import type { Manifest } from "./gpc.ts";

export type Song = StoredSong<Manifest>;
export type { SongList };

/** The schema of a song loads the first time one is written */
export const loadSongSpec = () => import("./song-spec.ts").then(({ songSpec }) => songSpec);

export const library = createIndexedDbLibrary(loadSongSpec);

/** An independent arrangement, with its own files, practice settings and identity */
export async function duplicateSong(id: string): Promise<string> {
    const { data, files } = await library.loadSong(id);
    const arrangement = data.arrangement ? data.arrangement.slice(0, 500) + " (copy)" : "Copy";
    return library.addSong({ ...data, arrangement, created: true, fav: false }, files);
}
