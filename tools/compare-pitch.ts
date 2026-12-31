// Run from the repository root with deno run --no-config -A tools/compare-pitch.ts <folder> <output> <prepare|v1|v2>
// Requires ffmpeg and the installed frontend dependencies. Outputs only measurements and diagnostics.
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { readBarMap, routeOf } from "../src/features/player/bar-map.ts";
import { hasTechnique, readBeats, readEvents, readNotes } from "../src/features/sync/score-notes.ts";
import { bestReport, differences, keep, noteOf, reconcileStrings, targetsOf } from "../src/features/pitch/expression.ts";
import { MediaMap } from "../src/features/sync/media-map.ts";
import { resolveMarks } from "../src/features/sync/sync-map.ts";
import { autoSync } from "../src/features/sync/auto-sync.ts";
import { halve } from "../src/audio/decimate.ts";
import { sync } from "../src/features/pitch/pitch.ts";
import { Measurer } from "../src/features/pitch/pitch-measure.ts";
import { measurePhrase } from "../src/features/pitch/pitch-phrase.ts";

delete (globalThis as { Window?: unknown }).Window;
const { importer, midi, Settings } = await import("../node_modules/@coderline/alphatab/dist/alphaTab.mjs");
const [folder, output, version, only] = Deno.args;
const rate = 44100;
if (!["prepare", "v1", "v2"].includes(version)) throw Error("Expected prepare, v1 or v2");
async function reference() {
    const root = Deno.makeTempDirSync();
    for (const file of ["pitch-track", "pitch-measure", "realign", "expression", "score-notes", "media-map", "bar-map"]) {
        const source = new Deno.Command("git", { args: ["show", "36f529d:frontend/src/practice/" + file + ".ts"] }).outputSync();
        if (!source.success) throw Error("Could not read V1");
        Deno.writeFileSync(join(root, file + ".ts"), source.stdout);
    }
    Deno.copyFileSync("pitch-analyzer/pitch.ts", join(root, "pitch.ts"));
    Deno.copyFileSync("backend/sync-map.ts", join(root, "sync-map.ts"));
    const path = join(root, "expression.ts");
    Deno.writeTextFileSync(path, Deno.readTextFileSync(path).replace("../../../pitch-analyzer/pitch.ts", "./pitch.ts"));
    const media = join(root, "media-map.ts");
    Deno.writeTextFileSync(media, Deno.readTextFileSync(media).replace("../../../backend/sync-map.ts", "./sync-map.ts"));
    const load = (name: string) => import(pathToFileURL(join(root, name + ".ts")).href);
    const [measurement, adjustment, expression] = await Promise.all(["pitch-measure", "realign", "expression"].map(load));
    return { ...measurement, ...adjustment, ...expression };
}
const v1 = version === "v1" ? await reference() : null;
const songs = [
    ["Comfortably Numb", 3],
    ["Echoes", 2],
    ["Whole Lotta Love", 2],
    ["Californication", 3],
    ["Heart-Shaped Box", 3],
] as const;
const files = Array.from(Deno.readDirSync(folder), (f) => f.name);
const wasm = await WebAssembly.compile(await Deno.readFile("src/audio/wasm/pitch_analyzer.wasm"));
await Deno.mkdir(output, { recursive: true });
for (const [name, track] of songs) {
    if (only && !name.includes(only)) continue;
    const file = (extension: string) => {
        const matches = files.filter((f) => f.toLowerCase().includes(name.toLowerCase()) && f.endsWith(extension));
        if (matches.length !== 1) throw Error(name + extension);
        return join(folder, matches[0]);
    };
    const hashes = [".mp3", ".gp"].map((ext) => createHash("sha256").update(Deno.readFileSync(file(ext))).digest("hex"));
    const settings = new Settings();
    const score = importer.ScoreLoader.loadScoreFromBytes(Deno.readFileSync(file(".gp")), settings);
    const generator = new midi.MidiFileGenerator(score, settings, new midi.AlphaSynthMidiFileHandler(new midi.MidiFile()));
    generator.generate();
    const map = readBarMap({ tickCache: generator.tickLookup });
    const beats = readBeats(map);
    const events = readEvents(score, map);
    const decoded = await new Deno.Command("ffmpeg", { args: ["-v", "error", "-i", file(".mp3"), "-ar", "44100", "-ac", "2", "-f", "f32le", "pipe:1"] }).output();
    if (!decoded.success) throw Error(name);
    const raw = new Float32Array(decoded.stdout.buffer);
    const channels = [0, 1, 2].map((c) => Float32Array.from({ length: raw.length / 2 }, (_, i) => c ? raw[2 * i + c - 1] : (raw[2 * i] + raw[2 * i + 1]) / 2));
    const duration = channels[0].length / rate;
    const path = join(output, name);
    let tuning = 0;
    const find = async (pieces: { time: number; pcm: Float32Array }[]) => {
        const found = await sync(wasm, pieces, rate / 2, events, beats.map((b) => b.time));
        tuning = found.tuning;
        return found.beats;
    };
    const listen = (time: number, seconds: number) => Promise.resolve({ time, pcm: halve(channels[0].subarray(Math.round(time * rate), Math.round((time + seconds) * rate))) });
    const timeline = (marks: import("../src/features/sync/sync-map.ts").SyncMark[]) => {
        const { points, problems } = resolveMarks(marks, routeOf(map));
        if (problems.length || points.length < 2) throw Error(name + " invalid sync map " + problems.join(", "));
        return new MediaMap(points, map);
    };
    const config = path + ".json";
    if (version === "prepare") {
        const alignment = await autoSync(beats, { duration, listen }, rate / 2, find);
        const initial = timeline(alignment.marks);
        const syncTuning = tuning;
        const anchors = [];
        for (let time = 0; time < duration; time += 20) {
            const found = await find([await listen(time, Math.min(20, duration - time))]);
            const errors = found.flatMap((f, i) => {
                const expected = initial.msAt(beats[i].tick);
                return f.confidence >= .5 && expected !== null && f.time >= time && f.time < time + 20 ? [Math.round(f.time * 1000 - expected)] : [];
            }).sort((a, b) => a - b);
            anchors.push({ time, count: errors.length, error: errors[errors.length >> 1] });
        }
        Deno.writeTextFileSync(config, JSON.stringify({ hashes, track, alignment, anchors, tuning: syncTuning }));
    }
    if (version === "prepare") continue;
    const saved = JSON.parse(Deno.readTextFileSync(config));
    if (JSON.stringify(saved.hashes) !== JSON.stringify(hashes)) throw Error("Input changed");
    const media = timeline(saved.alignment.marks);
    const targets: import("../src/features/pitch/expression.ts").Target[] = (v1?.targetsOf ?? targetsOf)(
        map,
        (b) => readNotes(score.tracks[track], b),
        (t) => media.msAt(t) ?? NaN,
        duration,
    ).targets;
    console.log(name, score.tracks[track].name, targets.length, targets.filter((t) => hasTechnique(t.written)).length, saved.anchors.map((a) => a.error));
    const result = [];
    let elapsed = 0;
    let memory = 0;
    for (let from = 0; from < duration; from += 20) {
        const list = targets.filter((t) => t.start >= from && t.start < from + 20);
        if (!list.length) continue;
        const offset = Math.max(0, from - 2);
        const audio = channels.map((c) => c.subarray(offset * rate, Math.min(c.length, Math.ceil((Math.max(...list.map((t) => t.end)) + 2) * rate))));
        const notes = list.map((t) => noteOf(t, t.start - offset, t.end - offset));
        const engines: Measurer[] = audio.map((c) => new (v1?.Measurer ?? Measurer)(c, rate));
        const run = (n: typeof notes) => engines.map((e) => e.analyze(n, saved.tuning).notes);
        const start = performance.now();
        const fixed = run(notes);
        let reports, shifts;
        if (v1) {
            shifts = await v1.realign(
                notes.map((note, i) => ({ note, group: list[i].bar, from: 0, to: audio[0].length / rate })),
                (n: typeof notes) => Promise.resolve(engines[0].analyze(n, saved.tuning).notes),
                fixed[0],
            );
            const heard = run(notes.map((n, i) => ({ ...n, start: n.start + shifts[i], end: n.end + shifts[i] })));
            reports = notes.map((_, i) => bestReport(heard.map((a) => a[i])));
        } else {
            ({ reports, shifts } = await measurePhrase(audio, rate, notes, list.map((t) => t.bar), saved.tuning));
        }
        for (const [i, t] of list.entries()) {
            const report = reports[i];
            const measured = (v1?.keep ?? keep)(t, notes[i].start, report, true);
            const first = (v1?.keep ?? keep)(t, notes[i].start, bestReport(fixed.map((a) => a[i])), true);
            result.push({
                bar: t.bar + 1,
                tick: t.written.tick,
                string: t.written.string,
                technique: hasTechnique(t.written),
                time: t.start,
                shift: shifts[i],
                fixed: !!first,
                measured,
                differences: measured ? differences(measured) : [],
            });
        }
        elapsed += performance.now() - start;
        memory = Math.max(memory, Deno.memoryUsage().rss);
    }
    const seconds = elapsed / 1000;
    if (!v1) {
        reconcileStrings(result);
        for (const row of result) row.differences = row.measured ? differences(row.measured) : [];
    }
    Deno.writeTextFileSync(path + "-" + version + ".json", JSON.stringify({ seconds, memory, result }));
    console.log(name, seconds, result.filter((r) => r.technique && r.measured).length);
}
