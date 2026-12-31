// Every browser test uses this `test`: it fails when the page logs an error that nobody expected.
// A test that causes errors on purpose says so with test.info().annotations.push({ type: "expect-errors" }).
import { type APIRequestContext, expect, type Page, test as playwrightTest } from "@playwright/test";

export { expect };
export type { APIRequestContext, Page };

/** Words, in lower case, or patterns of what the browser reports and is no fault of the app */
const NOT_OURS: Record<"console" | "uncaught", (string | RegExp)[]> = {
    console: [
        // The YouTube player complains when it can not cue a video; youtube.spec.ts checks the playback itself
        "youtube",
        "ytplayer",
        "playererror",
        // A recording that does not load, as the browsers word it
        "notallowed",
        "networkerror",
        /media element.*(error|fail)/,
        // WebKit, for a request that a navigation cut short
        "load failed",
    ],
    uncaught: [
        // alphaTab's metronome, when play and pause come very fast
        "cannot call stop without calling start first",
        "start has not been called",
        // WebKit, for a request that a navigation cut short
        "due to access control checks",
        "fetch api cannot load",
        "xmlhttprequest cannot load",
    ],
};

function isNotOurs(kind: keyof typeof NOT_OURS, ...texts: string[]): boolean {
    const lower = texts.map((text) => text.toLowerCase());
    return NOT_OURS[kind].some((known) => lower.some((text) => (typeof known === "string" ? text.includes(known) : known.test(text))));
}

/** Right after a request is cut short, the app's own handlers report it: that is not a failure */
const AFTER_ABORT_MS = 1000;

/** The text of a console message, with its objects written out */
async function textOf(message: import("@playwright/test").ConsoleMessage): Promise<string> {
    const text = message.text();
    if (text !== "JSHandle@object") return text;
    const values = await Promise.all(message.args().map((arg) => arg.jsonValue().catch(() => null)));
    return values.map((value) => (typeof value === "string" ? value : JSON.stringify(value))).join(" ");
}

export const test = playwrightTest.extend({
    async page({ page }, use, testInfo) {
        const unexpected: string[] = [];
        let abortedAt = -Infinity;
        const justAborted = () => Date.now() - abortedAt < AFTER_ABORT_MS;

        page.on("pageerror", ({ stack, message }) => {
            if (!justAborted() && !isNotOurs("uncaught", stack ?? message)) unexpected.push(`Uncaught: ${stack ?? message}`);
        });
        page.on("console", async (message) => {
            if (message.type() !== "error" || justAborted()) return;
            const [text, { url }] = [await textOf(message), message.location()];
            if (!isNotOurs("console", text, url)) unexpected.push(`Console error: ${text} @ ${url}`);
        });
        page.on("requestfailed", (request) => {
            const [url, reason] = [request.url(), request.failure()?.errorText ?? ""];
            // A media element let go of its blob, or a navigation cut the request short
            if (new URL(url).protocol === "blob:") return;
            if (/cancelled|aborted|NS_BINDING_ABORTED/i.test(reason)) abortedAt = Date.now();
            else if (!isNotOurs("console", url)) unexpected.push(`Request failed: ${url} (${reason})`);
        });

        await use(page);

        // Read after the test, which may have added the annotation at any point
        const errorsExpected = testInfo.annotations.some(({ type }) => type === "expect-errors");
        if (!errorsExpected && unexpected.length) throw new Error(`Unexpected browser errors:\n${unexpected.join("\n")}`);
    },
});
