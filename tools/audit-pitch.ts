import { Spectrogram } from "../src/features/pitch/pitch-track.ts";
import { join } from "node:path";
import { createHash } from "node:crypto";
import type { MeasuredNote } from "../src/features/pitch/expression.ts";

const [folder, output, previous] = Deno.args;
const files = Array.from(Deno.readDirSync(folder), (f) => f.name);
type Row = { bar: number; time: number; tick: number; string: number; technique: boolean; measured?: MeasuredNote; differences: string[]; fixed: boolean };
type Result = { seconds: number; memory: number; result: Row[] };
const read = (file: string) => JSON.parse(Deno.readTextFileSync(join(output, file + ".json")));
const names = Array.from(Deno.readDirSync(output), (f) => f.name).filter((f) => f.endsWith("-v2.json")).map((f) => f.slice(0, -8));
const reliable = (row: Row) => row.measured && !row.measured.flags.includes("uncertain");
const key = (n: Row) => [n.bar, n.tick, n.string].join("/");
function coverage(rows: Row[]) {
    const technique = rows.filter((n) => n.technique);
    const kept = technique.filter((n) => n.measured);
    const accepted = kept.filter(reliable);
    return {
        targets: technique.length,
        fixed: technique.filter((n) => n.fixed).length,
        accepted: accepted.length,
        shared: accepted.filter((n) => n.measured!.flags.includes("unison")).length,
        uncertain: kept.length - accepted.length,
        missing: technique.length - kept.length,
        warnings: accepted.filter((n) => n.differences.length).length,
    };
}

// Two accepted notes on one string cannot sustain independently. Ignore
// intersections shorter than the stored pitch sampling interval.
function conflicts(rows: Row[]) {
    const intervals = rows.filter(reliable).map((r) => {
        const n = r.measured!;
        const start = r.time * 1000 + n.late / n.pace;
        return { string: r.string, start, end: start + (n.durationMs ?? 0) };
    }).sort((a, b) => a.start - b.start);
    let pairs = 0;
    for (const [i, a] of intervals.entries()) {
        for (let j = i + 1; j < intervals.length && intervals[j].start + 20 <= a.end; j++) {
            const b = intervals[j];
            if (a.string === b.string && b.end - b.start >= 20) pairs++;
        }
    }
    return pairs;
}

function comparePrevious(name: string, rows: Row[], hashes: string[]) {
    if (!previous) return;
    const config = JSON.parse(Deno.readTextFileSync(join(previous, name + ".json")));
    if (JSON.stringify(config.hashes) !== JSON.stringify(hashes)) throw Error("Different recordings or scores");
    const old: Result = JSON.parse(Deno.readTextFileSync(join(previous, name + "-v2.json")));
    const before = new Map(old.result.map((r) => [key(r), r]));
    const common = rows.filter((r) => before.has(key(r)));
    return { before: coverage(common.map((r) => before.get(key(r))!)), after: coverage(common), oldConflicts: conflicts(old.result) };
}
function points(row: Row) {
    const n = row.measured!;
    return n.curve.flatMap((c, i) => c === null ? [] : [{ time: row.time + n.late / n.pace / 1000 + i * .02, hz: 440 * 2 ** ((n.midi - 69 + c / 100) / 12) }]);
}
/** Check for an independent local peak near each proposed harmonic, including
 * harmonics outside the fundamental. A matching peak can belong to another instrument. */
function evidence(spectrum: Spectrogram, row: Row) {
    let count = 0, supported = 0;
    for (const { time, hz } of points(row)) {
        const bins = spectrum.row(Math.round(time / .005));
        let hits = 0;
        for (let h = 1; h <= 6; h++) {
            const b = Math.round(h * hz / spectrum.binHz);
            if (b < 10 || b + 10 >= bins.length) continue;
            const peak = Math.max(bins[b - 1], bins[b], bins[b + 1]);
            if (peak > 1.3 * Math.max(bins[b - 8], bins[b + 8]) && peak > 0.6) hits++;
        }
        count++;
        if (hits >= 3) supported++;
    }
    return { count, supported };
}
for (const name of names) {
    const a: Result = read(name + "-v1"), b: Result = read(name + "-v2");
    const config = read(name);
    const file = join(folder, files.find((f) => f.toLowerCase().includes(name.toLowerCase()) && f.endsWith(".mp3"))!);
    if (createHash("sha256").update(Deno.readFileSync(file)).digest("hex") !== config.hashes[0]) throw Error("Input changed");
    const data = await new Deno.Command("ffmpeg", { args: ["-v", "error", "-i", file, "-ar", "44100", "-ac", "2", "-f", "f32le", "pipe:1"] }).output();
    if (!data.success) throw Error(name);
    const samples = new Float32Array(data.stdout.buffer);
    const mix = Float32Array.from({ length: samples.length / 2 }, (_, i) => (samples[i * 2] + samples[i * 2 + 1]) / 2);
    const spectrum = new Spectrogram(mix, 44100);
    const verified = (t: number) => config.anchors.some((k: { time: number; count: number; error: number }) => k.time <= t && t < k.time + 20 && k.count >= 6 && Math.abs(k.error) <= 150);
    if (a.result.length !== b.result.length) throw Error("Different target counts");
    const pairs = a.result.flatMap((u, i) => {
        const v = b.result[i];
        if (!v || u.time !== v.time || key(u) !== key(v) || u.technique !== v.technique) throw Error("Different targets");
        return u.technique && verified(u.time) ? [[u, v]] : [];
    });
    const check = pairs.filter(([u, v]) => reliable(u) && reliable(v));
    const observations = check.map(([u, v]) => ({ bar: u.bar, time: u.time, v1: evidence(spectrum, u), v2: evidence(spectrum, v) }));
    const metrics = (version: "v1" | "v2") => {
        const index = version === "v1" ? 0 : 1;
        const values = observations.map((o) => o[version]);
        const count = values.reduce((sum, v) => sum + v.count, 0);
        const supported = values.reduce((sum, v) => sum + v.supported, 0);
        const changes = check.flatMap((pair) => {
            const curve = pair[index].measured!.curve;
            return curve.flatMap((value, i) => {
                const prior = curve[i - 1];
                return value === null || prior == null ? [] : [Math.abs(value - prior)];
            });
        });
        return {
            count,
            supported,
            accepted: pairs.filter((pair) => reliable(pair[index])).length,
            meanChange: changes.length ? changes.reduce((sum, n) => sum + n, 0) / changes.length : null,
            jumps: changes.filter((change) => change > 70).length,
        };
    };
    const result = {
        name,
        v1: coverage(a.result),
        v2: coverage(b.result),
        conflicts: conflicts(b.result),
        previous: comparePrevious(name, b.result, config.hashes),
        common: check.length,
        validated: pairs.length,
        first: metrics("v1"),
        second: metrics("v2"),
        observations,
    };
    console.log(name, result.v1, result.v2, result.conflicts, result.previous, result.common, result.validated, result.first, result.second);
    Deno.writeTextFileSync(join(output, name + "-audit.json"), JSON.stringify(result));
}
