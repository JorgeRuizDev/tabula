// Writes the songs the e2e specs open, in .fixtures/: the files and songs.json, which says how each one goes into the library.
// Run from the repository root: deno run -A tests/e2e/fixtures/make.ts
// seed.ts reads them and puts them straight into the library of the browser, so a test does not import them through the app.
import { createOggEncoder } from "wasm-media-encoders";
import { AUDIO_FILENAME, AUDIO_FILENAME2, FIXTURES, SIMULATED_VIDEO, STEM_EXAMPLE_FILENAME } from "./ids.ts";

const here = new URL(".", import.meta.url);
const out = new URL("../.fixtures/", import.meta.url);
await Deno.mkdir(out, { recursive: true });

// With this class alphaTab takes Deno for a browser and fails while loading
delete (globalThis as { Window?: unknown }).Window;
const { Settings, importer, exporter } = await import("@coderline/alphatab");
const { study } = await import("../study.ts");

/** A faint tone, not silence: from all-zero samples the encoder makes a file that cannot be seeked. */
function tone(seconds: number, freq: number): Float32Array {
    const samples = new Float32Array(44100 * seconds);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.sin((2 * Math.PI * freq * i) / 44100) * 0.001;
    return samples;
}

async function ogg(samples: Float32Array): Promise<Uint8Array> {
    const encoder = await createOggEncoder();
    encoder.configure({ sampleRate: 44100, channels: 1, vbrQuality: 8 });
    const parts = [new Uint8Array(encoder.encode([samples])), new Uint8Array(encoder.finalize())];
    const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    let offset = 0;
    for (const part of parts) {
        bytes.set(part, offset);
        offset += part.length;
    }
    return bytes;
}

interface FixtureFile {
    key: string;
    filename: string;
    /** Name in .fixtures */
    path: string;
    type: string;
    size: number;
}

interface FixtureSong {
    id: string;
    files: FixtureFile[];
    /** Manifest of the song, before its defaults are filled in */
    data: Record<string, unknown>;
}

const songs: FixtureSong[] = [];
let keys = 0;
/** Keys are fixed too, so a test may name a file of a song */
const key = () => `00000000-0000-4000-9000-${String(++keys).padStart(12, "0")}`;

async function put(path: string, bytes: Uint8Array) {
    await Deno.writeFile(new URL(path, out), bytes);
}

async function score(path: string, bytes: Uint8Array): Promise<FixtureFile> {
    await put(path, bytes);
    return { key: key(), filename: path, path, type: "application/octet-stream", size: bytes.length };
}

async function audio(path: string, bytes: Uint8Array): Promise<FixtureFile> {
    await put(path, bytes);
    return { key: key(), filename: path, path, type: "audio/ogg", size: bytes.length };
}

function song(id: string, title: string, artist: string, main: FixtureFile, media: (FixtureFile & Record<string, unknown>)[], youtube: Record<string, unknown>[]) {
    songs.push({
        id,
        files: [main, ...media],
        data: {
            version: 1,
            title,
            artist,
            folder: [artist || "Unknown Artist"],
            score: { key: main.key, filename: main.filename, size: main.size },
            media: media.map(({ key, filename, size, path: _path, type: _type, ...sync }) => ({ key, filename, size, ...sync })),
            youtube,
            cues: [],
            practice: {},
        },
    });
}

// The demo song: a bass tab with two recordings, a file named like a separated track and two videos.
// The first recording has marks: bar 29 at 70 s.
{
    const main = await score("demo.gp", await Deno.readFile(new URL("demo.gp", here)));
    const first = { ...await audio(AUDIO_FILENAME, await ogg(tone(120, 55))), syncMethod: "advanced", simpleSync: 0, advancedSync: "\\sync 0 0 0\n\\sync 28 0 70000\n\\sync 93 0 272000" };
    const second = { ...await audio(AUDIO_FILENAME2, await ogg(tone(120, 110))), syncMethod: "simple", simpleSync: 0 };
    const stem = { ...await audio(STEM_EXAMPLE_FILENAME, await ogg(tone(120, 165))), syncMethod: "simple", simpleSync: 0 };
    song(FIXTURES.demo, "Hare no Hi ni (Bass Only)", "Reira Ushio", main, [first, second, stem], [
        { videoID: "VuKSlOT__9s", syncMethod: "simple", simpleSync: 2900 },
        { videoID: "M7lc1UVf-VE", syncMethod: "simple", simpleSync: 0 },
    ]);
}

// Score A of specs/05: 4 bars of 4/4 at 120, then 2 of 3/4 at 90, 12 s in all
{
    const settings = new Settings();
    const quarters = (note: string, count: number) => Array(count).fill(`${note}.4`).join(" ");
    const tex = `\\title "Patio de sal"
\\track "Guitarra" { instrument 25 } \\staff{tabs} \\tuning e4 b3 g3 d3 a2 e2
\\ts 4 4 \\tempo 120 \\section "Inicio" ${quarters("5.3", 4)} | ${quarters("5.3", 4)} | r.1 | ${quarters("7.3", 4)} |
\\ts 3 4 \\tempo 90 \\section "Salida" ${quarters("5.3", 3)} | ${quarters("7.3", 3)}
\\track "Bajo" { instrument 33 } \\staff{tabs} \\tuning g2 d2 a1 e1
${[4, 4, 4, 4, 3, 3].map((n) => quarters("3.3", n)).join(" | ")}`;
    const gp = (text: string) => new Uint8Array(new exporter.Gp7Exporter().export(importer.ScoreLoader.loadAlphaTex(text, settings), settings));
    // One more bar before bar 5
    const longer = tex.replace("\\ts 3 4 \\tempo 90", `${quarters("7.3", 4)} |\n\\ts 3 4 \\tempo 90`).replace("3.3.4 3.3.4 3.3.4 3.3.4 |", (bar) => `${bar} ${bar}`);

    song(FIXTURES.patio, "Patio de sal", "Dúo Índigo", await score("patio.gp", gp(tex)), [], []);
    const recording = { ...await audio("patio.ogg", await ogg(tone(20, 220))), syncMethod: "simple", simpleSync: 0 };
    song(FIXTURES.recorded, "Patio grabado", "", await score("patio-grabado.gp", gp(tex)), [recording], [{ videoID: SIMULATED_VIDEO, syncMethod: "simple", simpleSync: 0 }]);
    song(FIXTURES.longer, "Patio con un compás más", "", await score("patio-largo.gp", gp(longer)), [], []);
}

song(FIXTURES.study, "Estudio multipista", "", await score("estudio.gp", new Uint8Array(study())), [], []);
// A Guitar Pro 7 file with a recording inside
song(FIXTURES.backing, "Backing Track Test", "e2e", await score("backing.gp", await Deno.readFile(new URL("backing.gp", here))), [], []);

await Deno.writeTextFile(new URL("songs.json", out), JSON.stringify(songs, null, 2));
console.log(`[e2e] ${songs.length} songs in ${out.pathname}`);
