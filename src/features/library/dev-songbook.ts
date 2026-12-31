// Development only: the test songbook of tools/samples/songbook joins the library of this browser.
// main.ts loads it under import.meta.env.DEV, so a build has neither this code nor the files.
import { notify } from "@kyvg/vue3-notification";
import { unpack } from "./gpc.ts";
import { inspectScore } from "./import-tab.ts";
import { library } from "./library.ts";

/** The files already added here. A song that the musician deletes does not come back. */
const SEEDED_KEY = "tabula.devSongbook";
const FOLDERS: Record<string, string> = { "01-automatic": "Automatic", "02-picking-gp": "Picking", "04-other-songs": "Other songs", "06-lab": "Lab" };

const songbook = import.meta.glob<string>("/tools/samples/songbook/*/*.{gp,gpc}", { query: "?url", import: "default" });

/** Path in the songbook, such as 01-automatic/01-windows.gp */
const nameOf = (path: string) => path.split("/").slice(-2).join("/");

async function addFile(path: string, url: string): Promise<void> {
    const [folder, filename] = nameOf(path).split("/");
    const blob = await fetch(url).then((r) => r.ok ? r.blob() : Promise.reject(new Error(r.statusText)));
    if (filename.endsWith(".gpc")) {
        // The project already says where it goes, with its tracks, cues and patterns
        const { data, files } = await unpack(blob);
        await library.addSong(data, files);
        return;
    }
    const file = new File([blob], filename);
    const score = await inspectScore(file);
    const key = crypto.randomUUID();
    await library.addSong({
        version: 1,
        title: score.title.trim() || filename,
        artist: score.artist.trim(),
        folder: ["Songbook", FOLDERS[folder] ?? folder],
        tracks: score.tracks,
        content: score.content,
        score: { key, filename, size: file.size },
        media: [],
        youtube: [],
        cues: [],
        practice: {},
    }, new Map([[key, file]]));
}

/** Add the songbook files that this browser has not had yet. Another tab waits, so nothing is added twice. */
export function seedSongbook(): Promise<void> {
    return navigator.locks.request("tabula.devSongbook", async () => {
        const seeded = new Set<string>(JSON.parse(localStorage.getItem(SEEDED_KEY) ?? "[]"));
        const pending = Object.entries(songbook).filter(([path]) => !seeded.has(nameOf(path))).sort(([a], [b]) => a.localeCompare(b));
        let added = 0;
        for (const [path, load] of pending) {
            try {
                await addFile(path, await load());
                added++;
            } catch (e) {
                console.error("Songbook", nameOf(path), e);
                continue;
            }
            seeded.add(nameOf(path));
            localStorage.setItem(SEEDED_KEY, JSON.stringify([...seeded]));
            // An open library shows each song as it arrives, as it does with what the sync writes
            library.events.dispatchEvent(new Event("refresh"));
        }
        if (added) notify({ text: `Songbook: ${added} ${added === 1 ? "song" : "songs"} added (development)`, type: "success" });
        if (added < pending.length) notify({ text: `Songbook: ${pending.length - added} could not be added. See the console.`, type: "error" });
    });
}
