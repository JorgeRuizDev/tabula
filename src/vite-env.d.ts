/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />
import type { AlphaTabApi } from "@coderline/alphatab";

declare global {
    /** The version in package.json, written by Vite */
    const __APP_VERSION__: string;

    interface Window {
        /** The optional sync, from a <script id="app-config"> that the host of the site may add to index.html */
        supabase?: { url: string; publishableKey: string };
        /** The player of the open song, for the console and the browser tests */
        api: AlphaTabApi;
    }
}
