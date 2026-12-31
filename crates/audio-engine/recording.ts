/** Puts recorded sounds one after another in an MP3 that `src/audio/recordings.ts` reads. It needs ffmpeg. */
export const RATE = 44100;
export type Sides = [Float32Array, Float32Array];

const target = new URL("../../src/audio/", import.meta.url);
const pathOf = (url: URL) => decodeURIComponent(url.pathname).replace(/^\/(\w:)/, "$1");

export async function readAudio(path: string, channels = 1): Promise<Float32Array> {
    const { stdout, success } = await new Deno.Command("ffmpeg", { args: ["-v", "error", "-i", path, "-f", "f32le", "-ac", `${channels}`, "-ar", `${RATE}`, "-"] }).output();
    if (!success) {
        throw Error(`Cannot read ${path}`);
    }
    return new Float32Array(stdout.buffer);
}

/** Silence between two sounds, so that none is heard in the next one */
const GAP = Math.round(0.045 * RATE);
/** A click before everything: each browser adds a different silence when it decodes the file */
const MARK = 4410;

export class Tape {
    private parts: { at: number; sides: Sides }[] = [];
    private at = MARK + 8820;

    /** Where the sound is, in samples after the click */
    add(sides: Sides): number {
        const start = this.at;
        this.parts.push({ at: start, sides });
        this.at += sides[0].length + GAP;
        return start - MARK;
    }

    async write(name: string, kbps: number, tags: { title: string; artist: string; comment: string }): Promise<void> {
        const all = new Float32Array(2 * this.at);
        all[2 * MARK] = all[2 * MARK + 1] = 0.9;
        for (const { at, sides } of this.parts) {
            sides.forEach((side, s) => side.forEach((x, i) => all[2 * (at + i) + s] = x));
        }
        const metadata = Object.entries(tags).flatMap(([key, value]) => ["-metadata", `${key}=${value}`]);
        const encoder = new Deno.Command("ffmpeg", {
            args: ["-v", "error", "-y", "-f", "f32le", "-ac", "2", "-ar", `${RATE}`, "-i", "-", "-c:a", "libmp3lame", "-b:a", `${kbps}k`, ...metadata, pathOf(new URL(name, target))],
            stdin: "piped",
        }).spawn();
        const writer = encoder.stdin.getWriter();
        await writer.write(new Uint8Array(all.buffer));
        await writer.close();
        if (!(await encoder.status).success) {
            throw Error("ffmpeg failed");
        }
        console.log(`${name}: ${(this.at / RATE).toFixed(1)} s, ${this.parts.length} sounds`);
    }
}

export async function writeTable(name: string, text: string): Promise<void> {
    await Deno.writeTextFile(new URL(name, target), text);
}
