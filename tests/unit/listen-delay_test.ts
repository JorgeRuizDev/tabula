// The delay of the equipment (R44), without a microphone.
import { assert, assertAlmostEquals, assertEquals } from "jsr:@std/assert@^1.0.17";
import { BEATS, CLICKS, COUNT, findDelay, findPlayedDelay } from "../../src/features/listen/listen-delay.ts";
import { Detector } from "../../src/features/listen/listen-detect.ts";
import { noise, randomFrom } from "./listen-sounds.ts";

Deno.test("CA-R44 the delay is the one that most clicks share, whatever else is heard", () => {
    const jitter = [0, 1, -1, 2, 0, 1, -2, 0];
    const heard = CLICKS.map((at, i) => at + 87 + jitter[i]);
    assertAlmostEquals(findDelay(CLICKS, heard)!.ms, 87, 1);
    // Two clicks lost and three noises
    const delay = findDelay(CLICKS, [...heard.slice(2), 40, 1333, 2100].sort((a, b) => a - b))!;
    assertAlmostEquals(delay.ms, 87, 1);
    assertEquals(delay.heard, 6);
    // Longer than the time between clicks, as with Bluetooth
    assertAlmostEquals(findDelay(CLICKS, CLICKS.map((at) => at + 510))!.ms, 510, 1);
});

Deno.test("CA-R44 without enough clicks there is no delay", () => {
    assertEquals(findDelay(CLICKS, []), null);
    assertEquals(findDelay(CLICKS, CLICKS.slice(3).map((at) => at + 87)), null);
    const random = randomFrom(4);
    assertEquals(findDelay(CLICKS, Array.from({ length: 12 }, () => random() * 4000)), null);
});

/** Notes of somebody who plays with the clicks, with a normal spread */
function play(delay: number, spread: number, seed: number): number[] {
    const random = randomFrom(seed);
    const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
    return BEATS.slice(COUNT).map((at) => at + delay + normal() * spread);
}

Deno.test("R44 playing with the clicks gives the delay of a cable, with the unevenness of a person", () => {
    for (const delay of [5, 45, 250, 500]) {
        const errors = Array.from({ length: 100 }, (_, seed) => {
            const found = findPlayedDelay(BEATS, play(delay, 15, seed));
            assert(typeof found !== "string", String(found));
            return Math.abs(found.ms - delay);
        }).sort((a, b) => a - b);
        assert(errors[94] <= 12, `${delay} ms: ${errors[94]}`);
    }
    // Three notes lost, one struck twice and one far from its click
    const notes = play(45, 10, 3);
    const found = findPlayedDelay(BEATS, [...notes.slice(3), notes[5] + 130, BEATS[COUNT] + 300].sort((a, b) => a - b));
    assert(typeof found !== "string");
    assertAlmostEquals(found.ms, 45, 10);
    // Before the click and with almost no delay: it cannot be less than nothing
    assertEquals((findPlayedDelay(BEATS, play(-30, 5, 1)) as { ms: number }).ms, 0);
});

Deno.test("R44 playing does not give a delay without enough even notes, nor when the clicks are heard", () => {
    assertEquals(findPlayedDelay(BEATS, []), "too few");
    assertEquals(findPlayedDelay(BEATS, play(45, 10, 1).slice(0, 6)), "too few");
    assertEquals(findPlayedDelay(BEATS, BEATS.slice(COUNT).map((at, i) => at + [0, 300, 120, 420, 220, 520][i % 6])), "uneven");
    // An input that hears the clicks is measured from them
    assertEquals(findPlayedDelay(BEATS, [...BEATS.map((at) => at + 30), ...play(45, 10, 1)].sort((a, b) => a - b)), { ms: 30, heard: 16, leaks: true });
});

Deno.test("CA-R44 the knock is dated within 1 ms, also far from the speaker", () => {
    const rate = 48000;
    for (const level of [0.5, 0.02]) {
        const samples = new Float32Array(rate * 5);
        noise(samples, 0.001, randomFrom(2));
        for (const click of CLICKS) {
            const start = Math.round((200 + click) / 1000 * rate);
            for (let i = 0; i < 0.04 * rate; i++) {
                samples[start + i] += Math.sign(Math.sin(2 * Math.PI * 1500 * i / rate)) * level * Math.min(1, i / (0.004 * rate));
            }
        }
        const attacks: number[] = [];
        const detector = new Detector(rate, (heard) => heard.type === "attack" && attacks.push(heard.frame / rate * 1000));
        for (let i = 0; i < samples.length; i += 512) {
            detector.push(samples.subarray(i, i + 512), i);
        }
        const delay = findDelay(CLICKS, attacks)!;
        assertEquals(delay.heard, CLICKS.length);
        assert(Math.abs(delay.ms - 200) < 1, String(delay.ms));
    }
});
