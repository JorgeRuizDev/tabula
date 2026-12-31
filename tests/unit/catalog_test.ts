// Search, filters and order of the library (R01-R04), without a browser.
import { deepStrictEqual, strictEqual } from "node:assert";
import { type Entry, filterEntries, type Filters, matchingTracks, searchText, sortEntries, tuningLabel, tuningsOf } from "../../src/features/library/catalog.ts";

const guitar = [64, 59, 55, 50, 45, 40];
const dropD = [64, 59, 55, 50, 45, 38];
const bass = [43, 38, 33, 28];

function entry(id: string, data: Partial<Entry>): Entry {
    const base = { id, title: "Patio de sal", artist: "Dúo Índigo", arrangement: "", folder: [], fav: false, created: false, createdAt: "", originalFilename: "a.gp", ...data };
    return { ...base, text: searchText(base) };
}
const track = (index: number, program: number, tuning: number[], level?: "beginner" | "intermediate") => ({ index, name: "", program, isPercussion: false, tuning, level });
const A = entry("A", { arrangement: "Conjunto", createdAt: "2026-01-01", lastAccessAt: "2026-03-01", tracks: [track(0, 25, guitar, "intermediate"), track(1, 33, bass, "beginner")] });
const B = entry("B", { arrangement: "Estudio", createdAt: "2026-01-02", lastAccessAt: "2026-02-01", tracks: [track(0, 25, dropD, "beginner")] });
const C = entry("C", { title: "Bruma", createdAt: "2026-01-03" });
const all = [A, B, C];
const find = (filters: Partial<Filters>) => filterEntries(all, { query: "", instrument: "", tuning: "", level: "", ...filters }).map(({ id }) => id).join("");

Deno.test("CA-R01 ignores case and accents, and finds words in any order", () => {
    strictEqual(find({ query: "PATIO" }), "AB");
    strictEqual(find({ query: "duo indigo" }), "ABC");
    strictEqual(find({ query: " estudio  patio " }), "B");
    strictEqual(find({ query: "nada" }), "");
});

Deno.test("CA-R02 the filters have to match in the same track", () => {
    strictEqual(find({ query: "patio", instrument: "bass", tuning: bass.join(), level: "beginner" }), "A");
    strictEqual(find({ query: "patio", instrument: "bass", tuning: bass.join(), level: "intermediate" }), "");
    strictEqual(find({ level: "unknown" }), "");
    strictEqual(filterEntries([entry("D", { tracks: [track(0, 25, guitar)] })], { query: "", instrument: "", tuning: "", level: "unknown" }).length, 1);
});

Deno.test("CA-R03 tells apart tunings and returns every matching track", () => {
    strictEqual(find({ tuning: dropD.join() }), "B");
    const two = entry("B", { tracks: [track(0, 25, dropD), track(1, 33, bass), track(2, 30, dropD)] });
    deepStrictEqual(matchingTracks(two, { query: "", instrument: "guitar", tuning: dropD.join(), level: "" }).map(({ index }) => index), [0, 2]);
    strictEqual(tuningLabel(dropD), "6 strings · Drop D · D2 A2 D3 G3 B3 E4");
    deepStrictEqual(tuningsOf(all, "bass"), [bass.join()]);
});

Deno.test("CA-R04 sorts by title, date added and last opening", () => {
    const order = (sort: Parameters<typeof sortEntries>[1]) => sortEntries(all, sort).map(({ id }) => id).join("");
    strictEqual(order("title"), "CAB");
    strictEqual(order("added"), "CBA");
    strictEqual(order("opened"), "ABC");
});
