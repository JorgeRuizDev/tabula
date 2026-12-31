// Starts Tabula: the router, the icons and the styles. The library opens without the player.
import "@fontsource-variable/archivo/wdth.css";
import "../shared/styles/main.scss";
import { createApp } from "vue";
import App from "./App.vue";
import { FontAwesomeIcon } from "./icon.ts";
import { router } from "./router.ts";
import { startSync } from "../features/library/sync.ts";
import { moveLegacyData } from "./legacy.ts";
import { startPwa } from "./pwa.ts";

// Before anything opens the library under its new name. It only waits once, and only for this browser.
await moveLegacyData();
// The library opens at once; the sync, if this copy has one, loads on its own afterwards
startSync();

createApp(App).use(router).component("FontAwesomeIcon", FontAwesomeIcon).mount("#app");
startPwa(router);

// The development server fills the library with the test songbook, once per browser
if (import.meta.env.DEV) void import("../features/library/dev-songbook.ts").then(({ seedSongbook }) => seedSongbook());

// alphaTab keeps its workers and audio across a hot update: the player starts again from a clean page
if (import.meta.hot) {
    import.meta.hot.on("vite:afterUpdate", () => {
        if (router.currentRoute.value.name === "tab") location.reload();
    });
}
