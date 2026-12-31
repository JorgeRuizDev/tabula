// The pages of Tabula. Each one is its own chunk, so the library opens without the player (N15).
import { createRouter, createWebHistory, type RouteRecordRaw } from "vue-router";
import { APP_NAME } from "@/shared/brand.ts";
import { applyTheme } from "./app.ts";
import Dashboard from "./layout/Dashboard.vue";
import Layout from "./layout/Layout.vue";

const Library = () => import("../features/library/LibraryPage.vue");
const Player = () => import("../features/player/PlayerPage.vue");
const SongDetails = () => import("../features/library/SongDetails.vue");
const NewSong = () => import("../features/library/NewSong.vue");
const Settings = () => import("./SettingsPage.vue");
const Community = () => import("./CommunityPage.vue");

/** The views of the library share one page, which keeps its own scroll */
const libraryViews: RouteRecordRaw[] = [
    { name: "home", path: "/", meta: { library: "all" } },
    { path: "/recent", meta: { library: "recent" } },
    { path: "/favorites", meta: { library: "favorites" } },
    { path: "/created", meta: { library: "created" } },
    { path: "/trash", meta: { library: "trash" } },
    { name: "artist", path: "/artist/:artist", meta: { library: "artist" } },
    { name: "list", path: "/list/:id", meta: { library: "list" } },
].map((view) => ({ ...view, component: Library }) as RouteRecordRaw);

/** The player takes the whole screen, also while the song is edited or written */
const fullScreen = { hideFooter: true };
const songPages: RouteRecordRaw[] = [
    { name: "editor", path: "/tab/:id/edit", component: Player, meta: fullScreen },
    { name: "writer", path: "/tab/:id/write", component: Player, meta: fullScreen },
    ...["info", "audio", "tab-file"].map((part) => ({ path: `/tab/:id/edit/${part}`, component: SongDetails })),
    // An earlier state of the score, only to listen to it (R71)
    { name: "tabState", path: "/tab/:id/history/:entry", component: Player, meta: fullScreen },
    { name: "tab", path: "/tab/:id/:slug?", component: Player, meta: fullScreen },
];

/** These pages name the window after their song */
const titledBySong = new Set(["tab", "tabState", "editor", "writer"]);

export const router = createRouter({
    history: createWebHistory(),
    linkActiveClass: "active",
    routes: [{
        path: "/",
        component: Layout,
        children: [{
            path: "",
            component: Dashboard,
            children: [
                ...libraryViews,
                ...songPages,
                { name: "tabNew", path: "/new-tab", component: NewSong },
                { name: "settings", path: "/settings", component: Settings },
                { name: "community", path: "/community", component: Community },
            ],
        }],
    }],
    scrollBehavior: (to) => (to.meta.library ? false : { top: 0 }),
});

router.afterEach((to) => {
    applyTheme(to.name === "tab" || to.name === "tabState" || to.name === "editor");
    if (!titledBySong.has(String(to.name))) document.title = APP_NAME;
});
