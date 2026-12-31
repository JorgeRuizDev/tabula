// Portable projects: cues, clips and strumming patterns travel complete, and foreign files are refused.
import { assert, assertEquals, assertRejects, assertThrows } from "jsr:@std/assert@^1.0.17";
import { type Files, manifest, type ManifestInput, pack, unpack } from "../../src/features/library/gpc.ts";
import { type Cue, newCue } from "../../src/features/cues/cues.ts";
import { scoreTone } from "../../src/audio/hybrid.ts";
import { type BarSignature, firstUnsureBar, followScore } from "../../src/features/player/score-change.ts";
import { exportMix, importMix, Mixer } from "../../src/audio/mixer.ts";
import { assign, newPattern, type StrumBook } from "../../src/features/strum/strum.ts";

const score = crypto.randomUUID();
const clip = crypto.randomUUID();
const files: Files = new Map([[score, new Blob(["score"])], [clip, new Blob(["voice"])]]);

function song(more: Partial<ManifestInput> = {}): ManifestInput {
    return {
        version: 1,
        title: "Patio de sal",
        artist: "",
        folder: ["Prueba"],
        score: { key: score, filename: "a.gp", size: 5 },
        media: [],
        youtube: [],
        cues: [],
        practice: {},
        ...more,
    };
}

const cues = [
    newCue(0, "General"),
    newCue(4, "Entra el bajo", { track: 1, laps: [2], voiceId: "es_ES-davefx-medium", speech: "Ahora entra el bajo", volume: 60 }),
    newCue(2, "Callado", { enabled: false, clip, position: { num: 1, den: 12 }, lead: { value: 1.5, unit: "seconds" } }),
    newCue(9, "Sin sitio", { status: "pending", tone: true, passes: [1, 2] }),
];

Deno.test("GPC keeps the assignments of a reusable cue and allows an unassigned cue", async () => {
    const data = manifest.parse(song({
        cues: [
            newCue(0, "Verse", { placements: [{ bar: 0, status: "ok" }, { bar: 4, status: "ok" }] }),
            newCue(0, "Break", { placements: [] }),
        ],
    }));
    const opened = await unpack(await pack(data, new Map([[score, files.get(score)!]])));
    assertEquals(opened.data.cues, data.cues);
});

function book(): StrumBook {
    const patterns = [newPattern("Suelto", { numerator: 4, denominator: 4 }, 8, false), newPattern("Alterno", { numerator: 3, denominator: 4 }, 12, true)];
    return assign({ patterns, assignments: [] }, 0, [4, 5], patterns[1].id);
}

Deno.test("CA-R60 CA-R70 CA-R62 a project keeps cues, clips and patterns, with and without the Guitar Pro copy", async () => {
    const data = manifest.parse(song({ cues, clips: [{ key: clip, filename: "voz.wav", size: 5 }], practice: { strum: book() } }));
    const strum = data.practice.strum;
    for (const exchange of [undefined, new Blob(["copy"])]) {
        const opened = await unpack(await pack(data, files, exchange));
        assertEquals(opened.data, data);
        assertEquals(opened.data.cues as Cue[], cues.map((cue) => ({ ...cue })));
        assertEquals(opened.data.practice.strum, strum);
        assertEquals(await opened.files.get(clip)!.text(), "voice");
        assertEquals(opened.files.size, 2);
    }
});

Deno.test("CA-R60 a cue saved before phase 6 opens as a visual one, with an identity that does not change", () => {
    const data = manifest.parse(song({ cues: [{ bar: 2, label: "Verse" }, { bar: 2, label: "Verse" }] }));
    assertEquals(data.cues.length, 2);
    assertEquals([data.cues[0].visual, data.cues[0].voice, data.cues[0].tone, data.cues[0].lead.value], [true, false, false, 0]);
    assert(data.cues[0].id !== data.cues[1].id);
    assertEquals(manifest.parse(JSON.parse(JSON.stringify(data))), data);
});

Deno.test("a spoken cue saved before there were clicks gets them, and one without clicks keeps none", () => {
    const { clicks: _, ...old } = newCue(4, "a");
    const [first, second, third] = manifest.parse(song({ cues: [old, { ...old, id: "b", lead: { value: 1, unit: "bars" } }, { ...old, id: "c", clicks: 0 }] })).cues;
    assertEquals([first.clicks, first.lead.value], [4, 6]);
    assertEquals([second.clicks, second.lead], [4, { value: 1, unit: "bars" }]);
    assertEquals([third.clicks, third.lead.value], [0, 2]);
});

Deno.test("CA-R58 the master volume does not travel, and an older mix opens with the guide at 100", () => {
    const data = manifest.parse(song({ practice: { masterVolume: 20, mix: { metronome: 50, tracks: [] } } as ManifestInput["practice"] }));
    assertEquals(data.practice, { mix: { metronome: 50, instruments: 100, cues: 100, tracks: [] } });
});

Deno.test("Local practice and GPC preserve manual tones and SoundFont overrides without session audio", async () => {
    const guitarTones = {
        0: { ...scoreTone(30), manual: true, bypass: 512, order: [6, 0, 7, 1, 3, 2, 8, 4, 5, 9] },
        1: { amp: 0, drive: 77, order: [0, 1, 3, 2, 4, 5] },
    };
    const practice = { guitarTones, forcedFonts: [1] };
    const withImpulse = { ...guitarTones[0], impulse: { name: "test.wav", samples: [1, 2] } };
    const data = manifest.parse(song({ practice: { ...practice, guitarTones: { ...guitarTones, 0: withImpulse } } }));
    assertEquals(data.practice, practice);
    assertEquals(manifest.parse(JSON.parse(JSON.stringify(data))).practice, practice);
    const opened = await unpack(await pack(data, new Map([[score, files.get(score)!]])));
    assertEquals(opened.data.practice, practice);
});

Deno.test("GPC refuses invalid pedal values, orders, cabinet references and track indices", () => {
    const invalid: unknown[] = [
        { guitarTones: { 0: { cabinet: 4 } } },
        { guitarTones: { 0: { drive: 101 } } },
        { guitarTones: { 0: { bypass: 1024 } } },
        { guitarTones: { 0: { order: [0, 1, 2, 3, 4, 4] } } },
        { guitarTones: { 0: { order: [0, 1, 2, 3, 4, 6] } } },
        { guitarTones: { 64: { manual: true } } },
        { guitarTones: { "01": { manual: true } } },
        { forcedFonts: [1, 1] },
        { forcedFonts: [64] },
    ];
    for (const practice of invalid) {
        assertThrows(() => manifest.parse(song({ practice } as Partial<ManifestInput>)));
    }
});

Deno.test("CA-R60 CA-R70 references to nothing are refused", () => {
    const invalid: Partial<ManifestInput>[] = [
        { cues: [cues[0], cues[0]] },
        { cues: [cues[2]] },
        { cues: [{ ...cues[0], volume: 101 }] },
        { practice: { strum: { patterns: [], assignments: [{ track: 0, bar: 0, pattern: "nada" }] } } },
        { practice: { strum: { ...book(), patterns: book().patterns } } },
        { practice: { strum: { patterns: [{ ...newPattern("Corto", { numerator: 4, denominator: 4 }, 8, true), strokes: ["down"] }], assignments: [] } } },
    ];
    for (const more of invalid) {
        assertThrows(() => manifest.parse(song(more)));
    }
});

Deno.test("CA-R62 a file that is not a project is refused", async () => {
    await assertRejects(() => unpack(new Blob(["PK not a zip"])));
    const { BlobWriter, TextReader, ZipWriter } = await import("@zip.js/zip.js");
    const writer = new ZipWriter(new BlobWriter(), { useWebWorkers: false });
    await writer.add("score.gpif", new TextReader("<GPIF/>"));
    const foreign = await writer.close();
    await assertRejects(() => unpack(foreign), Error, "Missing GPC manifest");
});

const track = (index: number, name: string) => ({ index, name, program: 25, isPercussion: false, tuning: [64] });
const bars = (...music: string[]): BarSignature[] => music.map((notes) => ({ form: "4/4", music: notes }));

Deno.test("R52 replacing the score never moves a cue to another bar in silence", () => {
    assertEquals(firstUnsureBar(bars("a", "b", "c"), bars("a", "x", "c")), null);
    assertEquals(firstUnsureBar(bars("a", "b", "c"), bars("a", "new", "b", "c")), 1);
    assertEquals(firstUnsureBar(bars("a", "b"), bars("a", "b", "c")), 2);

    const data = { cues: [newCue(0, "a", { track: 1 }), newCue(1, "b"), newCue(0, "c", { track: 0 })], practice: { strum: book() } };
    const tracks = { before: [track(0, "Guitarra"), { ...track(1, "Bajo"), program: 33 }], after: [{ ...track(0, "Bajo"), program: 33 }, track(1, "Piano")] };
    tracks.after[1].program = 0;
    assertEquals(followScore(data, tracks, { before: bars("a", "b"), after: bars("a", "new", "b") }), 4);
    assertEquals(data.cues.map(({ track, status }) => [track, status]), [[0, "ok"], [undefined, "pending"], [0, "pending"]]);
    assert(data.practice.strum.assignments.every(({ status }) => status === "pending"));
});

Deno.test("CA-R65 a mix travels as a file, and one with a wrong value changes nothing", () => {
    const tracks = [track(0, "Guitarra"), track(1, "Guitarra"), track(2, "Bajo")];
    const source = new Mixer(tracks);
    source.setPan(0, -60);
    source.setPan(1, 60);
    source.setVolume(2, 135);
    source.setCues(70);
    source.setInstruments(55);
    const file = exportMix(source.save());

    const target = new Mixer(tracks);
    assertEquals(importMix(file, target.save()), source.save());
    const old = JSON.parse(file);
    assertEquals(importMix(JSON.stringify({ ...old, version: 1, pan: undefined, cues: undefined }), source.save()).tracks.map(({ pan, volume }) => [pan, volume]), [[0, 100], [0, 100], [0, 135]]);
    // Before there was a volume for all of them
    assertEquals(importMix(JSON.stringify({ ...old, version: 2, instruments: undefined }), source.save()).instruments, 100);
    const keys = Object.keys(old.pan);
    for (const pan of [{ ...old.pan, [keys[0]]: 101 }, { ...old.pan, [keys[0]]: "5" }, { [keys[0]]: 1 }]) {
        assertThrows(() => importMix(JSON.stringify({ ...old, pan }), target.save()));
    }
    assertThrows(() => importMix("{}", target.save()));
    assertEquals(target.save(), new Mixer(tracks).save());
});

Deno.test("CA-R58 muting a track or making another one solo does not change the guide", () => {
    const mixer = new Mixer([track(0, "Guitarra"), track(1, "Bajo")]);
    mixer.setCues(50);
    mixer.toggleMute(1);
    mixer.toggleSolo(0);
    assertEquals(mixer.guideLevel, 0.5);
    mixer.toggleGuideMute();
    assertEquals([mixer.guideLevel, mixer.save().cues], [0, 50]);
});
