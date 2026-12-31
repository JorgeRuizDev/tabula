// Build of Tabula: a static site with no server behind it. The CDN that serves it compresses it.
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vue from "@vitejs/plugin-vue";
import { visualizer } from "rollup-plugin-visualizer";
import { defineConfig, loadEnv, searchForWorkspaceRoot } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { manifest } from "./src/app/manifest.ts";
import { alphaTabExternal, serveAlphaTab } from "./tools/vite-alphatab.ts";
import pkg from "./package.json" with { type: "json" };

export default defineConfig(({ mode }) => {
    // Without a project in the build, the sync is only loaded if the host sets one in index.html: then it comes
    // from the network, and the offline copy does not need to carry it
    const withSync = !!loadEnv(mode, process.cwd(), "VITE_").VITE_SUPABASE_URL;
    return {
        define: { __APP_VERSION__: JSON.stringify(pkg.version) },
        resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
        build: { outDir: "dist", emptyOutDir: true, rollupOptions: alphaTabExternal },
        // The workers are ES modules that import the same alphaTab as the page (tools/vite-alphatab.ts)
        worker: { format: "es", rollupOptions: alphaTabExternal },
        plugins: [
            vue(),
            // One copy of alphaTab for the page and every worker. Its font and soundfont are in public/.
            serveAlphaTab(),
            // Installable and offline: a service worker made at build time keeps the app in the browser
            VitePWA({
                registerType: "prompt",
                injectRegister: false,
                manifest,
                includeManifestIcons: true,
                workbox: {
                    // The first install takes the open page at once, so that it works offline without
                    // a reload. A new version still waits for the musician (registerType "prompt").
                    clientsClaim: true,
                    // The app and what the player needs to play a song. Not the voice runtime, nor the
                    // samples: they are kept the first time they are used.
                    globPatterns: ["**/*.{html,js,mjs,css,woff2,wasm,svg,png,ico,wav,sf3}"],
                    globIgnores: ["**/ort-wasm-*.wasm", "stats.html", ...(withSync ? [] : ["assets/supabase-*.js"])],
                    // alphaTab is just over 1 MiB
                    maximumFileSizeToCacheInBytes: 2 * 1024 * 1024,
                    // Every address of the app opens from the cache
                    navigateFallback: "/index.html",
                    cleanupOutdatedCaches: true,
                    runtimeCaching: [
                        {
                            urlPattern: ({ url, sameOrigin }) => sameOrigin && /\/assets\/[\w-]+\.mp3$/.test(url.pathname),
                            handler: "CacheFirst",
                            options: { cacheName: "tabula-samples", rangeRequests: true },
                        },
                        {
                            urlPattern: ({ url, sameOrigin }) => sameOrigin && /\/assets\/ort-wasm-[\w-]+\.wasm$/.test(url.pathname),
                            handler: "CacheFirst",
                            options: { cacheName: "tabula-voice-runtime" },
                        },
                    ],
                },
            }),
            // What each chunk carries, for tools/bundle-report.ts
            visualizer({ filename: "data/stats.html" }),
        ],
        // Only the voice worker needs them, and late: found then, Vite would reload the page in the middle of a download
        optimizeDeps: {
            include: ["onnxruntime-web/wasm", "@piper-plus/g2p/es"],
            // Served as it comes, so that it finds its worker and worklet next to it
            exclude: ["@coderline/alphatab"],
        },
        server: {
            host: "0.0.0.0",
            // In a git worktree node_modules is a link to the main checkout, and the fonts come from there
            fs: { allow: [searchForWorkspaceRoot(process.cwd()), realpathSync("node_modules")] },
            // Under Deno, watching this file after a build removes it ends the server
            watch: { ignored: ["**/vite.config.ts.timestamp-*"] },
        },
    };
});
