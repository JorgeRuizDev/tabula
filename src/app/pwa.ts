// Tabula as an installed app: the service worker that keeps it offline, the notice of a new version,
// the files that the system opens with it, and a library that the browser does not clear on its own.
import { notify } from "@kyvg/vue3-notification";
import { reactive } from "vue";
import type { Router } from "vue-router";
import { registerSW } from "virtual:pwa-register";
import { library } from "../features/library/library.ts";

export const update = reactive({
    /** A new version is downloaded and waits for the page to reload */
    ready: false,
    install: () => Promise.resolve(),
});

/** The service worker. A new version waits until the musician chooses to reload: a song may be playing. */
function keepOffline() {
    const reload = registerSW({
        onNeedRefresh: () => (update.ready = true),
        onOfflineReady: () => notify({ text: "Tabula is ready to work offline", type: "success" }),
        onRegisterError: (error) => console.warn("Tabula will need a connection to open", error),
    });
    update.install = () => reload(true);
}

/**
 * Asks the browser to keep the library when it is short of space. Safari, above all, clears what a site
 * stores if it is not used for a while. Asked once there is something to keep.
 */
function keepLibrary() {
    if (!navigator.storage?.persist) return;
    const ask = () => {
        library.events.removeEventListener("edit", ask);
        void navigator.storage.persisted().then((kept) => kept || navigator.storage.persist());
    };
    library.events.addEventListener("edit", ask);
}

interface LaunchParams {
    files: FileSystemFileHandle[];
}

declare global {
    interface Window {
        /** Files opened with the installed app, where the browser supports it */
        launchQueue?: { setConsumer(consumer: (params: LaunchParams) => void): void };
    }
}

/** A score opened with Tabula from the system goes into the library and opens */
function openLaunchedFiles(router: Router) {
    window.launchQueue?.setConsumer(async ({ files }) => {
        if (!files.length) return;
        const [{ importTabs }, opened] = await Promise.all([import("../features/library/import-tab.ts"), Promise.all(files.map((handle) => handle.getFile()))]);
        const first = await importTabs(opened);
        await router.push(first ? `/tab/${first}` : "/new-tab");
    });
}

export function startPwa(router: Router): void {
    keepOffline();
    keepLibrary();
    openLaunchedFiles(router);
}
