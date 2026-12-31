// What the browser needs to install Tabula as an app: name, colours, icons, and the files it opens.
import type { ManifestOptions } from "vite-plugin-pwa";
import { SCORE_EXTENSIONS } from "../features/library/formats.ts";
import { APP_NAME } from "../shared/brand.ts";

const SURFACE = "#17191f";

/** The scores and packages that the system may open with Tabula. They arrive at /new-tab (see pwa.ts). */
const FILE_TYPES: Record<string, string[]> = {
    "application/x-guitar-pro": SCORE_EXTENSIONS.map((extension) => "." + extension),
    "application/zip": [".gpc"],
};

export const manifest: Partial<ManifestOptions> = {
    id: "/",
    name: APP_NAME,
    short_name: APP_NAME,
    description: "Learn songs from their tabs: play, loop, slow down and listen to yourself, also offline.",
    lang: "en",
    start_url: "/",
    scope: "/",
    display: "standalone",
    theme_color: SURFACE,
    background_color: SURFACE,
    categories: ["music", "education"],
    icons: [
        { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
        { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        { src: "/icons/icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
    file_handlers: [{ action: "/new-tab", accept: FILE_TYPES }],
    shortcuts: [{ name: "Import tabs", url: "/new-tab", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] }],
};
