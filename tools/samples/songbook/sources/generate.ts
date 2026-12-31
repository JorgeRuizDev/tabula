// From the project root, run with Deno. By default only read and verify the collection.
import { isDeepStrictEqual } from "node:util";
import { fileURLToPath } from "node:url";
import { check, checkSong, encode, guide, inspect } from "./checks.ts";
import { arrange, artist, diagrams } from "./arrangement.ts";
import { first } from "./album-1.ts";
import { second } from "./album-2.ts";
import { labs, others } from "./others.ts";
import { manifest, type ManifestInput, pack, unpack } from "../../../../src/features/library/gpc.ts";
import { catalogScore } from "../../../../src/features/library/score-view.ts";
import { parsePattern, patternText, type StrumBook } from "../../../../src/features/strum/strum.ts";

const write = Deno.args.includes("--write");
const root = new URL("../", import.meta.url);
const path = (file: string) => new URL(file, root);
const folders = ["01-automatic", "02-picking-gp", "03-patterns", "04-other-songs", "05-practice", "06-lab"];
if (write) { for (const folder of folders) await Deno.mkdir(path(folder), { recursive: true }); }
let count = 0;
function gp(folder: number, id: string, tex: string, key?: string) {
    const file = folders[folder] + "/" + id + ".gp";
    console.log(file);
    if (write) Deno.writeFileSync(path(file), encode(tex, key));
    const bytes = Deno.readFileSync(path(file));
    const score = inspect(bytes, id);
    count++;
    return { bytes, score, id, file };
}
type Piece = ReturnType<typeof gp>;
type Practice = ManifestInput["practice"];
type Cue = ManifestInput["cues"][number];

async function backing(song: Piece) {
    const tmp = await Deno.makeTempDir();
    const wav = tmp + "/backing.wav";
    try {
        const run = await new Deno.Command(Deno.execPath(), {
            args: ["run", "-A", "tools/render-synth.ts", fileURLToPath(path(song.file)), wav, "39"],
            env: { SOLO: "0,2,3", HYBRID: "1", DRY: "1" },
        }).output();
        console.log(new TextDecoder().decode(run.stdout));
        check(run.success, new TextDecoder().decode(run.stderr));
        const mp3 = await new Deno.Command("ffmpeg", { args: ["-v", "error", "-i", wav, "-b:a", "128k", "-f", "mp3", "pipe:1"] }).output();
        check(mp3.success && mp3.stdout.length > 500000, new TextDecoder().decode(mp3.stderr));
        return new Blob([mp3.stdout], { type: "audio/mpeg" });
    } finally {
        if (await Deno.stat(wav).catch(() => false)) await Deno.remove(wav);
        await Deno.remove(tmp);
    }
}
async function project(song: Piece, id: string, title: string, arrangement: string, cues: Cue[], practice: Practice, audio = false) {
    const folder = song.id === id ? 2 : 4;
    const file = folders[folder] + "/" + id + ".gpc";
    console.log(file);
    const key = "731ad120-6f43-4466-8620-" + String(count).padStart(12, "0");
    const { tracks, content } = catalogScore(song.score);
    const input: ManifestInput = {
        version: 1,
        title,
        artist,
        arrangement,
        folder: ["Songbook", folder === 2 ? "Patterns" : "Practice"],
        tracks: tracks.map((t) => ({ ...t, level: t.index === 1 ? "advanced" : t.index === 2 ? "beginner" : "intermediate" })),
        content,
        score: { filename: song.id + ".gp", size: song.bytes.length, key },
        youtube: [],
        media: [],
        cues,
        practice,
    };
    if (write) {
        const files = new Map([[key, new Blob([song.bytes])]]);
        if (audio) {
            const base = await backing(song);
            const audioKey = "731ad120-6f43-4466-8620-000000000900";
            files.set(audioKey, base);
            input.media.push({ filename: "Backing.mp3", size: base.size, key: audioKey, syncMethod: "simple", simpleSync: 0 });
        }
        const blob = await pack(manifest.parse(input), files);
        await Deno.writeFile(path(file), new Uint8Array(await blob.arrayBuffer()));
    }
    const { data, files } = await unpack(new Blob([await Deno.readFile(path(file))]));
    const bytes = new Uint8Array(await files.get(data.score.key)!.arrayBuffer());
    check(bytes.length === song.bytes.length && bytes.every((x, i) => x === song.bytes[i]), "The inner GP differs");
    if (audio) {
        const media = data.media[0];
        check(media.filename === "Backing.mp3" && files.get(media.key)!.size > 500000, "Missing backing track");
        input.media = data.media;
    }
    check(isDeepStrictEqual(data, manifest.parse(input)), "Settings differ from the expected ones");
    const score = inspect(bytes, song.id);
    count++;
    return { file, score, book: data.practice.strum! };
}

const doc = [
    "# Index of scores and projects",
    "",
    "Bar numbers start at 1. The links under each title open the three versions of the same piece. The table lists the start of each section in the Rhythm track. The sequences come from the Tabula guide after reading the file back.",
    "",
    "**D** is down, **U** is up, **x** is muted, **-** lets the hand pass without striking and **>** accents the next stroke. The automatic guide uses the smallest possible subdivision, so the same rhythm can take fewer steps than in the project. The last bar of each project is left unassigned so the GP direction comes back.",
    "",
];
const link = (text: string, file: string) => "[" + text + "](" + file + ")";
const seq = (value: string) => String.fromCharCode(96) + value + String.fromCharCode(96);
const extra: string[] = [];
for (const song of [...first, ...second]) {
    const { tex, book, sections, chords } = arrange(song, true);
    const automatic = gp(0, song.id, arrange(song, false).tex, song.key);
    const written = gp(1, song.id, tex, song.key);
    const cues = sections.map(({ bar, label }) => ({ bar, label, lead: { value: bar ? 1 : 0, unit: "beats" as const } }));
    const custom = await project(written, song.id, song.title + " · Patterns", song.genre, cues, { trackID: 0, defaultTrack: 0, speed: 100, strum: book });
    for (const version of [automatic, written, custom]) {
        checkSong(version.score, chords, version !== automatic, version === custom ? custom.book : undefined);
        check(version.score.tempo === song.tempo && sections.every((s) => version.score.masterBars[s.bar].section?.text === s.label), "Tempo or sections");
    }
    const heading = song.id.slice(0, 2) + " · " + song.title;
    doc.push(
        "## " + heading,
        "",
        song.genre + " · " + song.key + " · " + (song.meter ?? "4/4") + " · " + song.tempo + " BPM at the start · " + chords.length + " bars",
        "",
        [link("Automatic GP", automatic.file), link("Picking GP", written.file), link("Patterns GPC", custom.file)].join(" · "),
        "",
        song.check,
        "",
        "| Bars | Section | Chords | Automatic | Picking GP | Pattern GPC |",
        "|---|---|---|---|---|---|",
    );
    sections.forEach(({ bar, label }, i) => {
        const end = sections[i + 1]?.bar ?? chords.length;
        const tempo = written.score.masterBars[bar].tempoAutomations[0]?.value;
        const assignment = book.assignments.find((a) => a.bar === bar);
        const pattern = book.patterns.find((p) => p.id === assignment?.pattern);
        const row = guide(custom.score, bar, custom.book);
        if (pattern) check(row === patternText(pattern), "Pattern " + label);
        doc.push(
            "| " +
                [
                    end === bar + 1 ? end : (bar + 1) + "–" + end,
                    label + (i && tempo ? " · " + tempo + " BPM" : ""),
                    chords.slice(bar, end).join(" "),
                    seq(guide(automatic.score, bar)),
                    seq(guide(written.score, bar)),
                    (pattern?.name ?? "GP") + " " + seq(row),
                ].join(" | ") + " |",
        );
    });
    doc.push("");
    if (song === first[0]) {
        const base = await project(
            written,
            "E01-backing",
            "South Windows · Play-along backing",
            "No lead",
            cues,
            { audio: "audio-Backing.mp3", defaultTrack: 1, trackID: 1, speed: 100, strum: book },
            true,
        );
        extra.push(
            "### " + link("E01 · South Windows with backing", base.file),
            "",
            "Select Melody and play Backing.mp3. You hear rhythm guitar, bass and drums. Play the melody on top, or switch to the synth to get the four-track reference back. The backing is included, with simple sync at 0 ms. Check the tempo change in bar 15.",
            "",
        );
    }
    if (song === first[5]) {
        const loop = await project(written, "E02-loop", "Pocket Magnet · Practice", "Loop with count-in", [{ bar: 4, label: "In", tone: true, lead: { unit: "beats", value: 1 } }, {
            bar: 6,
            label: "Second time",
            laps: [2],
            track: 0,
        }, { bar: 7, label: "Tag", position: { num: 1, den: 2 } }], {
            strum: book,
            trackID: 0,
            shownTracks: [0, 2],
            isLooping: true,
            range: { from: 4, to: 7 },
            enableMetronome: true,
            enableCountIn: true,
            countIn: { bars: 1, lapMode: "none" },
            speed: 75,
        });
        extra.push(
            "### " + link("E02 · Pocket Magnet on a loop", loop.file),
            "",
            "Bars 5–8 at 75 %, metronome, one count-in bar only on entry and two visible tracks. In bar 7 the Second time cue shows only on the second pass of the loop, in Rhythm. Tag falls halfway through bar 8. Turn the loop off to hear the ending.",
            "",
        );
    }
    if (song === second[1]) {
        const patterns = ["Empty", "Beats", "Extracted", "Bass line"].map((name, i) =>
            parsePattern(
                ["--------", "DUDU", guide(written.score, 2), "D---DU--"][i],
                { id: "hand-" + i, name, numerator: 4, denominator: 4, division: 8, strokes: [] },
            )
        );

        const strum: StrumBook = { patterns, assignments: patterns.map((p, i) => ({ track: i === 3 ? 2 : 0, bar: Math.min(i, 2), pattern: p.id, status: "ok" })) };
        const editor = await project(written, "E04-editor", "Mango Pier · Editor", "Three starting points", [], { strum, trackID: 0 });
        extra.push(
            "### " + link("E04 · Mango Pier in the editor", editor.file),
            "",
            "In Rhythm, bars 1–3 show the result of creating an empty eighth-note pattern, one from the quarter-note beats and one extracted from the GP. You should see " + [0, 1, 2].map((i) =>
                seq(guide(editor.score, i, editor.book))
            ).join(", ") + ". The empty one hides the arrows, but the notes still sound. In bar 3 switch to Bass to see Bass line. In bar 4 the GP guide comes back.",
            "",
        );
    }
}
doc.push("## Other arrangements", "", "These three pieces have a single GP version.", "");
for (const s of others) {
    const piece = gp(3, s.id, '\\title "' + s.title + '" \\artist "' + artist + '" ' + s.tex);
    doc.push("### " + link(s.id.slice(0, 2) + " · " + s.title, piece.file), "", s.genre + " · " + piece.score.masterBars.length + " written bars", "", s.check, "");
    if (s.id === "15-hourglass") {
        const p = parsePattern("D->DU-U>D-", { id: "swing", name: "Clockwork", numerator: 4, denominator: 4, division: 8, strokes: [] });
        const strum: StrumBook = { patterns: [p], assignments: [0, 4, 8].map((bar) => ({ bar, track: 0, pattern: p.id, status: "ok" })) };
        const hourglass = await project(piece, "E03-endings", "The Hourglass · Meter", "Adapting a pattern", [{ bar: 0, label: "Only on the repeat", passes: [2] }, { bar: 4, label: "Three" }, {
            bar: 8,
            label: "Five",
        }], { strum });
        extra.push(
            "### " + link("E03 · The Hourglass with a shared pattern", hourglass.file),
            "",
            "The opening cue only shows on the second pass. A teaching pattern is forced even though the melody has other attacks. Bars 1, 5 and 9 show " + [0, 4, 8].map((i) =>
                seq(guide(hourglass.score, i, hourglass.book))
            ).join(", ") + " respectively. The 4/4 pattern is cut short in 3/4 and partly repeated in 5/4. The other bars keep the automatic guide.",
            "",
        );
    }
}
doc.push("## Practice projects", "", ...extra, "## Lab", "", "Short pieces to reproduce a bug without going through a whole song.", "");
const parts = [...first, ...second].filter((s) => !s.drop).map((s) => arrange(s, true));
const headers = parts[0].tex.split("\n").filter((line) => line.startsWith("\\track"));
headers[0] = headers[0].split("\\chord")[0] + diagrams(parts.flatMap((p) => p.chords));
const starts: number[] = [];
let total = 0;
for (const p of parts) {
    starts.push(total + 1);
    total += p.chords.length;
}
const suite = {
    id: "L11-marathon",
    title: "Reading Marathon",
    check: "A medley of " + total + " bars and four tracks with the sounds of South Windows. It joins pieces 01–12 except 04, which needs another tuning. The pieces start at bars " +
        starts.join(", ") + ". Jump to the last bar, back to the first, change the width with several tracks visible, and look for lost positions at the meter changes.",
    tex: headers.map((header, i) => header + "\n" + parts.flatMap((p) => p.tracks[i]).join(" | ")).join("\n"),
};
for (const s of [...labs, suite].sort((a, b) => a.id.localeCompare(b.id))) {
    const piece = gp(5, s.id, '\\title "' + s.id.slice(0, 3) + " · " + s.title + '" \\artist "' + artist + '" ' + s.tex);
    doc.push("### " + link(s.id.slice(0, 3) + " · " + s.title, piece.file), "", s.check, "");
}
const md = doc.join("\n");
if (write) await Deno.writeTextFile(path("INDEX.md"), md);
else check((await Deno.readTextFile(path("INDEX.md"))).replaceAll("\r\n", "\n") === md, "The index has changed");
console.log(count + " files verified");
