// The click over a recording (R15, R55, N12) with a simulated clock and player.
import { assert, assertAlmostEquals, assertEquals } from "jsr:@std/assert@^1.0.17";
import { BarMap } from "../../src/features/player/bar-map.ts";
import { MediaClick, type MediaReading, POLL_MS } from "../../src/audio/media-click.ts";
import { MediaMap } from "../../src/features/sync/media-map.ts";

function fourFour(count: number): BarMap {
    return new BarMap(Array.from({ length: count }, (_, index) => ({
        index,
        start: index * 3840,
        end: (index + 1) * 3840,
        numerator: 4,
        denominator: 4,
        tempos: index ? [] : [{ tick: 0, bpm: 120 }],
    })));
}

/** Video V: bars at 10, 12 and 15 s. */
const V = new MediaMap([{ tick: 0, ms: 10000 }, { tick: 3840, ms: 12000 }, { tick: 7680, ms: 15000 }], fourFour(3));

/** @param step The player tells its position in steps this long, 0 for always up to date */
function player(map: MediaMap, step = 0) {
    let now = 0;
    const media: MediaReading = { ms: 10000, rate: 1, state: "playing" };
    const clicks: { at: number; accent: boolean; ms: number }[] = [];
    let pending: { at: number; accent: boolean }[] = [];
    const control = { frozen: false };
    let told = media.ms;
    let toldAt = 0;
    const click = new MediaClick(
        {
            ready: () => Promise.resolve(),
            now: () => now,
            latency: () => 0,
            click(at, accent) {
                const entry = { at, accent };
                pending.push(entry);
                return () => pending = pending.filter((other) => other !== entry);
            },
        },
        () => ({ ...media, ms: told }),
        step === 0,
    );
    click.setMap(map);
    click.setEnabled(true);
    return {
        click,
        clicks,
        control,
        media,
        run(ms: number) {
            for (let i = 0; i < ms; i++) {
                now++;
                if (media.state === "playing" && !control.frozen) {
                    media.ms += media.rate;
                }
                if (now - toldAt >= step) {
                    told = media.ms;
                    toldAt = now;
                }
                clicks.push(...pending.filter(({ at }) => at <= now).map((entry) => ({ ...entry, ms: media.ms })));
                pending = pending.filter(({ at }) => at > now);
                if (now % (click.state === "stable" ? POLL_MS : 10) === 0) {
                    click.poll();
                }
            }
        },
    };
}

const gaps = (clicks: { at: number }[]) => clicks.slice(1).map(({ at }, i) => at - clicks[i].at);

Deno.test("CA-R55 V clicks every 500 and 750 ms, accents its bars and stops at the last mark", () => {
    const { click, clicks, run } = player(V);
    run(8000);
    assertEquals(clicks.length, 9);
    gaps(clicks.slice(1, 5)).forEach((gap) => assertAlmostEquals(gap, 500, 2));
    gaps(clicks.slice(4)).forEach((gap) => assertAlmostEquals(gap, 750, 2));
    assertEquals(clicks.flatMap(({ accent }, i) => accent ? [i] : []), [0, 4, 8]);
    assert(clicks[0].at < 60, `the first beat clicks at ${clicks[0].at}`);
    assertEquals(click.state, "uncovered");
});

Deno.test("CA-R55 at 0.75 the beats are 667 and 1000 ms apart", () => {
    const { clicks, media, run } = player(V);
    media.rate = 0.75;
    run(7000);
    gaps(clicks.slice(1, 5)).forEach((gap) => assertAlmostEquals(gap, 666.7, 2));
    gaps(clicks.slice(4)).forEach((gap) => assertAlmostEquals(gap, 1000, 2));
});

Deno.test("CA-R55 changing speed on the way moves the next beats, without extra ones", () => {
    const { click, clicks, media, run } = player(V);
    run(700);
    media.rate = 0.5;
    run(3000);
    assertEquals(clicks.map(({ ms }) => Math.round(ms / 50) * 50), [10000, 10500, 11000, 11500, 12000]);
    assertEquals(click.suspensions[0].reason, "speed");
});

Deno.test("CA-R55 no clicks while it waits, is paused or has no marks", () => {
    const { click, clicks, media, run } = player(V);
    run(900);
    media.state = "waiting";
    run(3000);
    assertEquals([clicks.length, click.state], [2, "waiting"]);
    media.state = "playing";
    run(300);
    assertEquals(clicks.length, 3);
    media.state = "stopped";
    run(2000);
    assertEquals([clicks.length, click.state], [3, "stopped"]);
    click.setMap(null);
    media.state = "playing";
    run(2000);
    assertEquals([clicks.length, click.state], [3, "none"]);
});

Deno.test("CA-R55 a video that says it plays but does not advance is waiting", () => {
    const { click, clicks, control, run } = player(V);
    run(600);
    control.frozen = true;
    run(2000);
    assertEquals(click.state, "waiting");
    assertEquals(clicks.length, 2);
});

Deno.test("CA-N12 a jump of 250 ms suspends the click until it is aligned again", () => {
    const map = new MediaMap([{ tick: 0, ms: 10000 }, { tick: 10 * 3840, ms: 30000 }], fourFour(11));
    const { click, clicks, media, run } = player(map, 100);
    run(3100);
    assertEquals(click.state, "stable");
    media.ms += 250;
    run(150);
    assertEquals(click.state, "realigning");
    run(4000);
    assertEquals(click.state, "stable");
    const [jump] = click.suspensions;
    assertEquals(jump.reason, "jump");
    assert(jump.durationMs! < 1000, `took ${jump.durationMs} ms`);
    for (const { ms } of clicks.slice(-6)) {
        assert(Math.abs(ms - Math.round(ms / 500) * 500) < 60);
    }
});

Deno.test("CA-N12 200 beats of a player that tells its position every 237 ms stay within 60 ms", () => {
    const map = new MediaMap([{ tick: 0, ms: 10000 }, { tick: 50 * 3840, ms: 110000 }], fourFour(51));
    const { clicks, run } = player(map, 237);
    run(101000);
    assert(clicks.length >= 198, `${clicks.length} clicks`);
    const errors = clicks.map(({ ms }) => Math.abs(ms - Math.round(ms / 500) * 500)).sort((a, b) => a - b);
    const p95 = errors[Math.floor(errors.length * 0.95)];
    console.log(`p95 ${p95} ms`);
    assert(p95 <= 60);
});

Deno.test("CA-R56 only the selected bars click, and a new lap starts with its first beat", () => {
    const { click, clicks, media, run } = player(V);
    click.setRange({ startTick: 0, endTick: 3839 });
    run(2000);
    media.ms = 10000;
    run(900);
    assertEquals(clicks.map(({ accent }) => accent), [true, false, false, false, true, false]);
});
