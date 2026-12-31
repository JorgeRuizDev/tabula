// CA-R14: count-in rules, without audio or a browser.
import { assertAlmostEquals, assertEquals } from "jsr:@std/assert@^1.0.17";
import { type ClickClock, CountIn, planCountIn, readCountIn, resolveCountInBars } from "../../src/features/player/count-in.ts";

const settings = { enabled: true, bars: 2, lapMode: "same" as const };

Deno.test("CA-R14 bars before the start and between laps", () => {
    assertEquals(resolveCountInBars(settings), { initial: 2, lap: 2 });
    assertEquals(resolveCountInBars({ ...settings, lapMode: "none" }), { initial: 2, lap: 0 });
    assertEquals(resolveCountInBars({ ...settings, enabled: false }), { initial: 0, lap: 0 });
});

Deno.test("CA-R14 two bars of 3/4 at 90 are 6 clicks in 4 s, accents on 1 and 4", () => {
    const plan = planCountIn(2, { numerator: 3, denominator: 4, bpm: 90, speed: 1 });
    assertEquals(plan.beats.length, 6);
    assertAlmostEquals(plan.durationMs, 4000);
    assertEquals(plan.beats.flatMap((b, i) => b.accent ? [i + 1] : []), [1, 4]);
});

Deno.test("CA-R14 the count follows the practice speed", () => {
    assertAlmostEquals(planCountIn(1, { numerator: 4, denominator: 4, bpm: 120, speed: 0.75 }).durationMs, 8000 / 3);
});

Deno.test("B1 6/8 counts dotted quarters and lasts one bar", () => {
    const meter = { numerator: 6, denominator: 8, bpm: 120, speed: 1 };
    const dotted = planCountIn(1, meter);
    assertEquals(dotted.beats.length, 2);
    assertAlmostEquals(dotted.durationMs, 1500);
    assertEquals(planCountIn(1, { ...meter, numerator: 3 }).beats.length, 3);
});

Deno.test("CA-R14 what was saved with clicks per bar or other bars for the lap opens as a plain count", () => {
    const old = { bars: 3, lapMode: "custom", lapBars: 1, subdivide: true, clicks: 8 };
    assertEquals(readCountIn(true, old), { enabled: true, bars: 3, lapMode: "same" });
    assertEquals(readCountIn(false, { bars: 2, lapMode: "none" }), { enabled: false, bars: 2, lapMode: "none" });
    assertEquals(readCountIn(false, {}), { enabled: false, bars: 1, lapMode: "same" });
});

Deno.test("R14 before a note inside the bar the count leads to it with the accent on the first beat", () => {
    const meter = { numerator: 4, denominator: 4, bpm: 120, speed: 1 };
    const third = planCountIn(1, { ...meter, into: 0.5 });
    assertEquals(third.beats.map((b) => b.beat), [3, 4, 1, 2]);
    assertEquals(third.beats.map((b) => b.at), [0, 500, 1000, 1500]);
    // The eighth after the second beat: the music comes half a beat after the last click
    const offbeat = planCountIn(1, { ...meter, into: 3 / 8 });
    assertEquals(offbeat.beats.map((b) => b.beat), [3, 4, 1, 2]);
    assertEquals(offbeat.beats.map((b) => b.at), [250, 750, 1250, 1750]);
    assertAlmostEquals(offbeat.durationMs, 2000);
});

function fakeClock() {
    const pending = new Set<number>();
    const clock: ClickClock = {
        ready: () => Promise.resolve(),
        latency: () => 0,
        now: () => performance.now(),
        click(at) {
            pending.add(at);
            return () => pending.delete(at);
        },
    };
    return { clock, pending };
}
const settle = (ms: number) => new Promise((r) => setTimeout(r, ms));
// 10 ms per beat
const fast = planCountIn(1, { numerator: 4, denominator: 4, bpm: 6000, speed: 1 });

Deno.test("counts every beat in order and then starts once", async () => {
    const { clock, pending } = fakeClock();
    const log: (number | string)[] = [];
    const countIn = new CountIn(clock);
    await countIn.start(fast, { onBeat: (b) => log.push(b.beat), onFinished: () => log.push("go") });
    await countIn.start(fast, { onBeat: () => log.push("second"), onFinished: () => log.push("second") });
    await settle(200);
    assertEquals(log, [1, 2, 3, 4, "go"]);
    assertEquals(pending.size, 4);
});

Deno.test("cancelling removes the pending clicks and never starts the music", async () => {
    const { clock, pending } = fakeClock();
    let calls = 0;
    const countIn = new CountIn(clock);
    const callbacks = { onBeat: () => calls++, onFinished: () => calls++ };
    await countIn.start(fast, callbacks);
    countIn.cancel();
    // Also before the audio device is ready
    const starting = countIn.start(fast, callbacks);
    countIn.cancel();
    await starting;
    await settle(150);
    assertEquals([calls, pending.size, countIn.isCountingIn], [0, 0, false]);
});
