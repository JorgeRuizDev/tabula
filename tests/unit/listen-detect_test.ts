// CA-N11 and the pitch part of N09, with the real synthesizer and with plucked strings made here.
// They are not a guitar in a room: that has to be tried with the recordings of the musician.
import { assert, assertEquals } from "jsr:@std/assert@^1.0.17";
import { centsBetween, Detector, type Heard } from "../../src/features/listen/listen-detect.ts";
import { type Comparison, DEFAULT_MARGINS, type Leak, Matcher, type Target } from "../../src/features/listen/listen-match.ts";
import { babble, hzOf, noise, percentile, pluck, randomFrom, readWav, SYNTH_RATE, synthesize } from "./listen-sounds.ts";

const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const name = (midi: number) => NAMES[midi % 12] + (Math.floor(midi / 12) - 1);
const isHit = ({ timing }: Comparison) => timing.state === "hit";

/** Everything between the samples and the verdict, as in the app. */
function listen(samples: Float32Array, rate: number, targets: Target[], leak: Leak = null) {
    const results = new Map<string, Comparison>();
    const extras: number[] = [];
    const pitchDelays: number[] = [];
    const attacks = new Map<number, number>();
    const matcher = new Matcher(DEFAULT_MARGINS, (result) => results.set(result.target.key, result), (at) => extras.push(at));
    matcher.leak = leak;
    const ms = (frame: number) => frame / rate * 1000;
    const detector = new Detector(rate, (heard: Heard) => {
        if (heard.type === "attack") {
            attacks.set(heard.id, ms(heard.frame));
            matcher.attack(heard.id, ms(heard.frame));
        } else {
            const at = attacks.get(heard.id);
            if (at !== undefined) {
                pitchDelays.push(ms(heard.frame) - at);
                attacks.delete(heard.id);
            }
            matcher.pitch(heard.id, heard.hz, heard.isFinal);
        }
    });
    let next = 0;
    for (let i = 0; i < samples.length; i += 512) {
        while (next < targets.length && targets[next].at < ms(i) + 500) {
            matcher.expect([targets[next++]]);
        }
        detector.push(samples.subarray(i, i + 512), i);
        matcher.settle(ms(i) - 40);
    }
    return { results: targets.map(({ key }) => results.get(key)!), extras, pitchDelays };
}

const written = (notes: { at: number; midi: number }[]): Target[] => notes.map(({ at, midi }, i) => ({ key: String(i), at: at * 1000, midi }));

Deno.test("CA-N11 at least 190 of 200 notes of the synthesizer between 82 and 440 Hz go to their target", async () => {
    const random = randomFrom(11);
    const programs = [24, 25, 27, 29, 33];
    const all = await Promise.all(programs.map(async (program) => {
        const notes = Array.from({ length: 40 }, (_, i) => ({ at: i / 2, midi: 40 + Math.floor(random() * 30) }));
        const samples = await synthesize(
            `\\tempo 120\n\\track "T"\n\\staff {score}\n\\instrument ${program}\n. r.1 | ${notes.map(({ midi }) => name(midi) + ".4").join(" ").replace(/((?:\S+ ){4})/g, "$1| ")}`,
            23,
        );
        noise(samples, 0.0005, random);
        return { program, ...listen(samples, SYNTH_RATE, written(notes.map((note) => ({ ...note, at: note.at + 2 })))) };
    }));
    const results = all.flatMap(({ results }) => results);
    const timing = results.flatMap(({ timing }) => "value" in timing ? Math.abs(timing.value) : []);
    const cents = results.flatMap(({ pitch }) => "value" in pitch ? Math.abs(pitch.value) : []);
    const delays = all.flatMap(({ pitchDelays }) => pitchDelays);
    const good = results.filter((result) => isHit(result) && result.pitch.state === "hit").length;
    console.log(all.map(({ program, results, extras }) => `${program}: ${results.filter((r) => isHit(r) && r.pitch.state === "hit").length}/40, ${extras.length} extra`).join("; "));
    console.log(`good ${good}/200, p95: attack ${percentile(timing, 0.95).toFixed(1)} ms, pitch ${percentile(cents, 0.95).toFixed(1)} cents in ${percentile(delays, 0.95).toFixed(0)} ms`);
    assert(good >= 190, `${good} of 200`);
    assert(percentile(delays, 0.95) <= 150);
});

for (
    const { what, low, high, gap, least } of [
        { what: "a guitar", low: 40, high: 69, gap: 0.5, least: 95 },
        { what: "a bass", low: 28, high: 40, gap: 0.5, least: 95 },
        { what: "sixteenths at 120", low: 40, high: 69, gap: 0.125, least: 85 },
    ]
) {
    Deno.test(`CA-N11 at least ${least} of 100 plucked strings of ${what} are in time`, () => {
        const rate = 48000;
        const random = randomFrom(7);
        const notes = Array.from({ length: 100 }, (_, i) => ({ at: 1 + i * gap, midi: low + Math.floor(random() * (high - low + 1)) }));
        const samples = new Float32Array(Math.ceil((100 * gap + 2) * rate));
        noise(samples, 0.001, random);
        // Every third one is stopped before the next, and some are five times louder than others
        notes.forEach(({ at, midi }, i) => pluck(samples, rate, at, hzOf(midi), gap - (i % 3 ? 0 : gap / 10), 0.08 + 0.3 * random(), random));
        const { results, extras } = listen(samples, rate, written(notes));
        const hits = results.filter(isHit).length;
        const tuned = results.filter(({ pitch }) => pitch.state === "hit").length;
        console.log(`${what}: ${hits} in time, ${tuned} in tune, ${extras.length} extra`);
        assert(hits >= least, `${hits} of 100`);
        assert(extras.length <= 3, `${extras.length} extra`);
    });
}

Deno.test("CA-N11 at most 2 of 100 intervals without the musician look like hits", async () => {
    const random = randomFrom(5);
    // 25 intervals each of silence, metronome, voice and accompaniment, with a target every half second
    const seconds = 13;
    const notes = Array.from({ length: 25 }, (_, i) => ({ at: 0.5 + i / 2, midi: 40 + Math.floor(random() * 30) }));
    const targets = written(notes);
    const silence = new Float32Array(seconds * SYNTH_RATE);
    noise(silence, 0.001, random);
    const clicks = await synthesize(`\\tempo 120\n\\track "T"\nr.1 | r.1 | r.1 | r.1 | r.1 | r.1 | r.1`, seconds, 1);
    const voice = new Float32Array(seconds * SYNTH_RATE);
    for (let i = 0; i < 12; i++) {
        babble(voice, SYNTH_RATE, 0.4 + i, 0.8, 0.2, random);
    }
    const band = notes.map(() => [40 + Math.floor(random() * 30), 45 + Math.floor(random() * 30)]);
    const bars = Array.from({ length: 6 }, (_, bar) => [0, 1, 2, 3].map((beat) => `(${[...new Set(band[(bar * 4 + beat) % 25])].map(name).join(" ")}).4`).join(" ")).join(" | ");
    const accompaniment = await synthesize(`\\tempo 120\n\\track "T"\n\\staff {score}\n\\instrument 27\n${bars}`, seconds);
    const none: Leak = { pitches: () => new Set() };
    const playing: Leak = {
        pitches: (at) => new Set([Math.floor(at / 500 + 0.1) - 1, Math.floor(at / 500 + 0.1)].flatMap((beat) => band[beat % 25] ?? [])),
    };
    const hits = [[silence, null], [clicks, none], [voice, none], [accompaniment, playing]].map(([samples, leak]) =>
        listen(samples as Float32Array, SYNTH_RATE, targets, leak as Leak).results.filter(isHit).length
    );
    console.log("false hits in silence, clicks, voice and accompaniment:", hits.join(", "));
    assert(hits.reduce((sum, count) => sum + count) <= 2, String(hits));
});

Deno.test("CA-R48 one sample late or early in the stream does not move the attack, and a gap starts again", () => {
    const rate = 48000;
    const samples = new Float32Array(rate);
    const random = randomFrom(3);
    pluck(samples, rate, 0.3, 440, 0.5, 0.3, random);
    for (const size of [128, 441, 2048]) {
        const heard: Heard[] = [];
        const detector = new Detector(rate, (event) => heard.push(event));
        for (let i = 0; i < samples.length; i += size) {
            detector.push(samples.subarray(i, i + size), i + 1000);
        }
        const attack = heard.find(({ type }) => type === "attack")!;
        assert(Math.abs(attack.frame - 1000 - 0.3 * rate) < 0.002 * rate);
        const last = heard.findLast((event) => event.type === "pitch")!;
        assert(last.type === "pitch" && last.isFinal && Math.abs(centsBetween(last.hz, 440)) < 3);
        assertEquals(heard.filter(({ type }) => type === "attack").length, 1);
    }
});

// Recordings of a real instrument, outside of git: `data/listen/name.wav` with its notes in `data/listen/name.json`,
// as [{ "at": 1.204, "midi": 40 }], in seconds from the start of the file.
const FOLDER = "data/listen";
const recordings = await Array.fromAsync(Deno.readDir(FOLDER)).then((files) => files.map(({ name }) => name).filter((name) => name.endsWith(".wav")), () => []);
for (const file of recordings) {
    Deno.test(`CA-N11 at least 95 % of the notes of ${file} are in time`, async () => {
        const { samples, rate } = readWav(await Deno.readFile(`${FOLDER}/${file}`));
        const notes = JSON.parse(await Deno.readTextFile(`${FOLDER}/${file.replace(/\.wav$/, ".json")}`));
        const { results, extras, pitchDelays } = listen(samples, rate, written(notes));
        const hits = results.filter(isHit).length;
        const tuned = results.filter(({ pitch }) => pitch.state === "hit").length;
        console.log(`${file}: ${hits} in time and ${tuned} in tune of ${notes.length}, ${extras.length} extra, pitch in ${percentile(pitchDelays, 0.95).toFixed(0)} ms`);
        assert(hits >= notes.length * 0.95);
    });
}

Deno.test("a .wav of 16 and of 24 bits is read as it was written", () => {
    for (const size of [2, 3]) {
        const bytes = new Uint8Array(44 + 3 * size);
        const view = new DataView(bytes.buffer);
        new TextEncoder().encodeInto("RIFF", bytes);
        new TextEncoder().encodeInto("WAVEfmt ", bytes.subarray(8));
        view.setUint32(16, 16, true);
        view.setUint16(20, 1, true);
        view.setUint16(22, 1, true);
        view.setUint32(24, 48000, true);
        view.setUint16(34, size * 8, true);
        new TextEncoder().encodeInto("data", bytes.subarray(36));
        view.setUint32(40, 3 * size, true);
        // 0.5, -0.5 and 0: only the highest byte is not zero
        bytes[44 + size - 1] = 0x40;
        bytes[44 + 2 * size - 1] = 0xc0;
        assertEquals(readWav(bytes), { samples: new Float32Array([0.5, -0.5, 0]), rate: 48000 });
    }
});
