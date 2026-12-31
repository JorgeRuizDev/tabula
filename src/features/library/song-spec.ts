// What the data layer needs to know of a manifest. It carries the whole schema of a song, so it loads
// the first time a song is written, not to open the library.
import type { DocumentSpec } from "@/data/types.ts";
import { checkScoreFile, extensionOf, filesOf, mediaType } from "./formats.ts";
import { type Manifest, manifest } from "./gpc.ts";
import { scoreHistory } from "./score-history.ts";

export const songSpec: DocumentSpec<Manifest> = {
    parse: (value) => manifest.parse(value),
    filesOf,
    mediaType,
    async checkFiles(data, files) {
        const score = files.get(data.score.key);
        if (!score) throw new Error("The song came without its score");
        checkScoreFile(new Uint8Array(await score.arrayBuffer()), extensionOf(data.score.filename));
    },
    asConflictCopy: (data) => ({ ...data, title: data.title.slice(0, 500) + " (conflict)" }),
    history: scoreHistory,
};
