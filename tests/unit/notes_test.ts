import { assert, assertAlmostEquals, assertEquals } from "jsr:@std/assert@^1.0.17";
import { NOTE_TAKES } from "../../src/audio/note-takes.ts";
import { Notes } from "../../src/audio/notes.ts";
import { type Recording, recordingOf } from "../../src/audio/recordings.ts";
import { Rotor } from "../../src/audio/rotor.ts";

const RATE = 44100;
const hzOf = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** Each take is a steady tone of the pitch that the table says */
function tones(name: "piano" | "strings"): Recording {
    const takes = NOTE_TAKES[name].flat();
    const left = new Int16Array(Math.max(...takes.map(([at, length]) => at + length)));
    for (const [at, length, midi] of takes) {
        for (let i = 0; i < length; i++) {
            left[at + i] = 16000 * Math.sin(2 * Math.PI * hzOf(midi) * i / RATE);
        }
    }
    return { left, right: left };
}
const rms = (x: Float32Array) => Math.sqrt(x.reduce((sum, v) => sum + v * v, 0) / x.length);
function pitchOf(stereo: Float32Array): number {
    let turns = 0;
    for (let i = 2; i < stereo.length; i += 2) {
        if (stereo[i - 2] < 0 && stereo[i] >= 0) {
            turns++;
        }
    }
    return turns * RATE / (stereo.length / 2);
}

Deno.test("A recorded note reaches the pitch of the notes between the recorded ones", () => {
    const notes = new Notes("piano", tones("piano"), RATE);
    for (const midi of [57, 60, 62.5, 69]) {
        const out = new Float32Array(2 * RATE);
        notes.start(hzOf(midi), 0.7, 0).render(out, RATE, 1, hzOf(midi));
        assertAlmostEquals(pitchOf(out), hzOf(midi), 2);
    }
});

Deno.test("Strings go on for as long as the score says, without a hole in the loop", () => {
    const voice = new Notes("strings", tones("strings"), RATE).start(hzOf(66), 0.6, 0);
    const out = new Float32Array(2 * 4410);
    const levels = Array.from({ length: 120 }, () => {
        assert(voice.render(out, 4410, 1, hzOf(66)));
        return rms(out);
    });
    assert(Math.min(...levels) > 0.25 * Math.max(...levels), `${Math.min(...levels)} ${Math.max(...levels)}`);
});

Deno.test("A key that goes up silences its string, and choking it is faster", () => {
    const notes = new Notes("piano", tones("piano"), RATE);
    const levelAfter = (isChoked: boolean) => {
        const voice = notes.start(hzOf(60), 0.7, 0);
        const out = new Float32Array(2 * 2205);
        voice.render(out, 2205, 1, hzOf(60));
        voice.end(isChoked);
        voice.render(out, 2205, 1, hzOf(60));
        voice.render(out, 2205, 1, hzOf(60));
        return rms(out);
    };
    assert(levelAfter(true) < 0.05 * levelAfter(false));
});

Deno.test("Only acoustic pianos and string sections have a recording", () => {
    assertEquals([0, 2, 48, 49].map(recordingOf), ["piano", "piano", "strings", "strings"]);
    assertEquals([3, 4, 16, 40, 50, 65].map(recordingOf), Array(6).fill(undefined));
});

Deno.test("The speaker of the organ turns slowly and speeds up in a held chord", () => {
    const rotor = new Rotor(RATE), mono = new Float32Array(441), out = new Float32Array(882);
    let phase = 0;
    /** Times per second that the level of a side goes up through its average */
    const turnsIn = (seconds: number) => {
        const levels: number[] = [];
        for (let b = 0; b < seconds * 100; b++) {
            for (let i = 0; i < 441; i++) {
                mono[i] = 0.1 * Math.sin(phase += 2 * Math.PI * 3000 / RATE);
            }
            rotor.process(mono, out, 441, 0);
            assert(out.every(Number.isFinite));
            levels.push(rms(out.filter((_, i) => i % 2 === 0)));
        }
        const middle = (Math.max(...levels) + Math.min(...levels)) / 2;
        return levels.filter((x, i) => i > 0 && levels[i - 1] < middle && x >= middle).length / seconds;
    };
    rotor.strike();
    assert(turnsIn(1.2) < 2);
    turnsIn(4);
    assertAlmostEquals(turnsIn(3), 6.7, 0.7);
});
