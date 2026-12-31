// alphaTab once for the whole app. Bundled, each worker that uses it (alphaTab's own worker and worklet,
// the synthesizer and the importer) would carry its own copy of more than 1 MiB. Instead the build
// leaves it out of every bundle and serves its minified files once, under a folder named by version,
// so that the page and all the workers share one download and one cache entry.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { type Plugin, transformWithEsbuild } from "vite";

const PACKAGE = "@coderline/alphatab";
const require = createRequire(import.meta.url);
const dist = dirname(require.resolve(PACKAGE));
const { version } = JSON.parse(readFileSync(join(dist, "..", "package.json"), "utf8"));

/** Where the files are served. The name changes with the version, so they can be cached for good. */
export const ALPHATAB_DIR = `vendor/alphatab-${version}`;

/**
 * Not alphaTab's own .min files: they rename the private members that audio/synth-worker.ts reaches
 * (`_midiEventQueue`, `_voices`…). esbuild minifies them as Vite would have, keeping every property name.
 */
const FILES = ["alphaTab.mjs", "alphaTab.core.mjs", "alphaTab.worker.mjs", "alphaTab.worklet.mjs"];

/** For the bundles of the page and of the workers: import alphaTab from where it is served */
export const alphaTabExternal = {
    external: [PACKAGE],
    output: { paths: { [PACKAGE]: `/${ALPHATAB_DIR}/alphaTab.mjs` } },
};

/** Writes the files of alphaTab into the build. In development Vite serves them from node_modules. */
export function serveAlphaTab(): Plugin {
    return {
        name: "tabula:alphatab",
        apply: "build",
        async generateBundle() {
            for (const name of FILES) {
                const { code } = await transformWithEsbuild(readFileSync(join(dist, name), "utf8"), name, { minify: true, legalComments: "eof", target: "es2022" });
                this.emitFile({ type: "asset", fileName: `${ALPHATAB_DIR}/${name}`, source: code });
            }
        },
    };
}
