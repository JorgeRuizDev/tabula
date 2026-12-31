// Browser tests of Tabula: against the build, served as a CDN serves it. Each test has its own browser
// context, and with it its own library.
import { defineConfig, devices } from "@playwright/test";

const port = process.env.E2E_PORT ?? "47779";
const isCI = !!process.env.CI;
/** tools/verify.ts builds and serves the app by itself */
const isServed = !!process.env.E2E_SERVED;

/** Media may start without a click: the count-in starts the audio about a bar after the play button */
const chromiumAutoplay = ["--autoplay-policy=no-user-gesture-required"];
const firefoxAutoplay = {
    "media.autoplay.default": 0,
    "media.autoplay.blocking_policy": 0,
    "media.autoplay.ask-permission": false,
    "media.autoplay.enabled.user-gestures-needed": false,
    "media.autoplay.block-webaudio": false,
    // A window without focus slows down its timers and its audio
    "dom.min_background_timeout_value": 0,
    "dom.min_background_timeout_value_without_budget_throttling": 0,
};

export default defineConfig({
    testDir: "./tests/e2e",
    // The timing tests measure the clock: nothing else may run beside them
    workers: 1,
    fullyParallel: false,
    timeout: isCI ? 90_000 : 30_000,
    expect: { timeout: 15_000 },
    retries: 0,
    maxFailures: 1,
    reporter: [["list"]],
    use: {
        baseURL: `http://127.0.0.1:${port}`,
        viewport: { width: 1280, height: 720 },
        // Routes do not see the requests of a service worker; catalog.spec.ts tests the worker itself
        serviceWorkers: "block",
        trace: "on-first-retry",
        video: "retain-on-failure",
    },
    projects: [
        { name: "chromium", use: { ...devices["Desktop Chrome"], headless: true, launchOptions: { args: chromiumAutoplay } } },
        // Headless Firefox now and then does not start an <audio>: one more try before it counts as a failure
        { name: "firefox", retries: 1, use: { ...devices["Desktop Firefox"], headless: true, launchOptions: { firefoxUserPrefs: firefoxAutoplay } } },
        { name: "webkit", use: { ...devices["Desktop Safari"], headless: true } },
    ],
    webServer: isServed ? undefined : {
        // The build, the songs of the tests, and a server for both
        command: `deno task build && deno run -A tests/e2e/fixtures/make.ts && deno run -A npm:vite preview --strictPort --host 127.0.0.1 --port ${port}`,
        url: `http://127.0.0.1:${port}`,
        reuseExistingServer: !isCI,
        timeout: 180_000,
    },
});
