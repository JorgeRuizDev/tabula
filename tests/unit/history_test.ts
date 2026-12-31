// The rules of the history of the score (R71), without a browser: order, branches, contexts and files.
import { assert, assertEquals } from "jsr:@std/assert@1";
import { branches, canPurge, citedKeys, contextFor, deviceLabel, keyFor, migrationOf, newEntry, ordered, sha256, uploadOrder } from "../../src/data/history.ts";
import type { HistoryEntry } from "../../src/data/types.ts";
import { manifest } from "../../src/features/library/gpc.ts";
import { applyContext, contextOf, describeContext, filesOfContext } from "../../src/features/library/score-history.ts";

let clock = 0;
function entry(id: string, parent: string | null, key = id, extra: Partial<HistoryEntry> = {}): HistoryEntry {
    return {
        owner: "guest",
        song: "s",
        id,
        parent,
        origin: parent ? "replaced" : "created",
        createdAt: new Date(Date.UTC(2026, 11, 31, 0, 0, clock++)).toISOString(),
        device: "Chrome · Windows",
        file: { key, filename: `${key}.gp`, size: 10, sha256: "sha-" + key },
        cites: [],
        ...extra,
    };
}

Deno.test("the order comes from the parents, not from the clocks of the devices", () => {
    const first = entry("a", null);
    // A device whose clock is behind wrote the later states
    const second = { ...entry("b", "a"), createdAt: "2020-01-01T00:00:00.000Z" };
    const third = { ...entry("c", "b"), createdAt: "2019-01-01T00:00:00.000Z" };
    assertEquals(ordered([third, first, second]).map(({ id }) => id), ["c", "b", "a"]);
    assertEquals(uploadOrder([third, first, second]).map(({ id }) => id), ["a", "b", "c"]);
});

Deno.test("CA-R71.6 two states from the same one are branches, and both are listed", () => {
    const entries = [entry("a", null), entry("b", "a"), entry("c", "a"), entry("d", "c")];
    assertEquals([...branches(entries)].sort(), ["b", "c"]);
    assertEquals(ordered(entries).map(({ id }) => id), ["d", "c", "b", "a"]);
    // A parent that has not arrived yet leaves its children listed
    assertEquals(ordered([entry("x", "missing")]).map(({ id }) => id), ["x"]);
});

Deno.test("CA-R71.2 a state brings back the context it had when it stopped being current", () => {
    const entries = [entry("a", null), entry("b", "a", "b", { previousContext: { cues: ["old"] } }), entry("c", "a", "c", { previousContext: { cues: ["newer"] } })];
    assertEquals(contextFor(entries, "a"), { cues: ["newer"] });
    assertEquals(contextFor(entries, "c"), undefined);
    // The end of a branch keeps its own
    const branch = entry("d", "a", "d", { context: { cues: ["mine"] } });
    assertEquals(contextFor([...entries, branch], "d"), { cues: ["mine"] });
});

Deno.test("CA-R71.1 an identical file takes the key of the state it repeats; cleanups free only what nothing cites", () => {
    const entries = [entry("a", null, "k1"), entry("b", "a", "k2", { cites: ["clip"] }), entry("c", "b", "k3", { purgedAt: "2026-12-31T00:00:00Z" })];
    assertEquals(keyFor(entries, { filename: "x.gp", size: 10, sha256: "sha-k1" }, () => true), "k1");
    assertEquals(keyFor(entries, { filename: "x.gp", size: 11, sha256: "sha-k1" }, () => true), null);
    assertEquals(keyFor(entries, { filename: "x.gp", size: 10, sha256: "sha-k1" }, () => false), null);
    assertEquals([...citedKeys(entries)].sort(), ["clip", "k1", "k2"]);
    assert(!canPurge(entries[0], "c"), "the first state");
    assert(!canPurge(entries[1], "b"), "the current state");
    assert(canPurge(entries[1], "c"));
    assert(!canPurge(entries[2], "a"), "already removed");
});

Deno.test("CA-R71.7 two devices that migrate the same file make one entry", () => {
    const file = { key: "k9", filename: "a.gp", size: 3, sha256: "abc" };
    assertEquals(migrationOf("o", "s", file, "a").id, migrationOf("o", "s", file, "a").id);
    assertEquals(migrationOf("o", "s", file, null).origin, "migrated");
    assert(newEntry({ owner: "o", song: "s", parent: null, origin: "created", file }).id !== newEntry({ owner: "o", song: "s", parent: null, origin: "created", file }).id);
});

Deno.test("the device is named without identifying it", async () => {
    assertEquals(deviceLabel("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36"), "Chrome · Windows");
    assertEquals(deviceLabel("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15"), "Safari · macOS");
    assertEquals(deviceLabel("Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0"), "Firefox · Linux");
    assertEquals(deviceLabel(""), "Unknown device");
    assertEquals(await sha256(new Blob(["abc"])), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});

const clipKey = "00000000-0000-4000-a000-0000000000c1";
const audioKey = "00000000-0000-4000-a000-0000000000a1";
const song = () =>
    manifest.parse({
        version: 1,
        title: "Song",
        artist: "",
        folder: [],
        score: { key: "00000000-0000-4000-a000-000000000001", filename: "a.gp", size: 10 },
        media: [{ key: audioKey, filename: "take.mp3", size: 5, syncMethod: "simple", simpleSync: 120, advancedSync: "" }],
        youtube: [{ videoID: "M7lc1UVf-VE", syncMethod: "simple", simpleSync: 40, advancedSync: "" }],
        cues: [{ bar: 4, label: "Chorus", clip: clipKey }],
        clips: [{ key: clipKey, filename: "chorus.wav", size: 4 }],
        practice: { range: { from: 2, to: 5 }, isLooping: true, strum: { patterns: [], assignments: [] } },
    });

Deno.test("CA-R71.2 the context of a score comes back with its cues, recordings and marks", () => {
    const before = song();
    const context = contextOf(before);
    assertEquals(filesOfContext(context), [clipKey]);
    assert(describeContext(context).includes("1 cue"));

    // A later score with nothing of it, and without the recording nor the video
    const now = song();
    Object.assign(now, { cues: [], clips: [], media: [], youtube: [] });
    now.practice.range = null;
    now.practice.isLooping = false;
    const missing = applyContext(now, context, new Map(), new Map([[clipKey, new Blob(["clip"])]]));
    assertEquals(now.cues.map(({ label, clip }) => [label, clip]), [["Chorus", clipKey]]);
    assertEquals(now.clips.map(({ key }) => key), [clipKey]);
    assertEquals(now.practice.range, { from: 2, to: 5 });
    assertEquals(now.practice.isLooping, true);
    assertEquals(now.youtube.map(({ videoID, simpleSync }) => [videoID, simpleSync]), [["M7lc1UVf-VE", 40]]);
    assertEquals(missing, { recordings: ["take.mp3"], clips: [] });
    manifest.parse(now);
});

Deno.test("a cue whose recording is no longer kept comes back without it", () => {
    const now = song();
    const files = new Map<string, Blob>();
    const missing = applyContext(now, contextOf(song()), files, new Map());
    assertEquals(missing.clips, ["chorus.wav"]);
    assertEquals(now.cues[0].clip, undefined);
    assertEquals(now.clips, []);
    // The marks of a recording that the song still has are restored
    assertEquals(now.media[0].simpleSync, 120);
    manifest.parse(now);
});
