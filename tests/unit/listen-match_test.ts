// CA-R48, CA-R49 and CA-R50 with exact numbers: what was heard against what was written.
import { assertAlmostEquals, assertEquals } from "jsr:@std/assert@^1.0.17";
import { type Comparison, DEFAULT_MARGINS, type Leak, Matcher, type Target } from "../../src/features/listen/listen-match.ts";
import { summarize } from "../../src/features/listen/listen-summary.ts";

interface Played {
    at: number;
    hz?: number;
}

function match(targets: Target[], played: Played[], { leak = null as Leak, gaps = [] as [number, number][] } = {}) {
    const results = new Map<string, Comparison>();
    const history: Comparison[] = [];
    const extras: number[] = [];
    const matcher = new Matcher(DEFAULT_MARGINS, (result) => {
        results.set(result.target.key, result);
        history.push(result);
    }, (at) => extras.push(at));
    matcher.leak = leak;
    matcher.expect(targets);
    gaps.forEach(([from, to]) => matcher.gap(from, to));
    const end = Math.max(...targets.map(({ at }) => at), ...played.map(({ at }) => at)) + 1000;
    for (let now = 0; now <= end; now += 10) {
        played.forEach(({ at, hz }, id) => {
            if (at > now - 10 && at <= now) {
                matcher.attack(id, at);
            }
            if (hz && at + 100 > now - 10 && at + 100 <= now) {
                matcher.pitch(id, hz, true);
            }
        });
        matcher.settle(now);
    }
    return { results: targets.map(({ key }) => results.get(key)!), history, extras };
}

const quarters = (count: number, midi: number | null = 69): Target[] => Array.from({ length: count }, (_, i) => ({ key: String(i), at: 1000 + i * 500, midi }));
const states = (results: Comparison[]) => results.map(({ timing, pitch }) => [timing.state, pitch.state]);

Deno.test("CA-R48 in time, 60 ms early and 50 cents high, missed, and an extra one", () => {
    const { results, history, extras } = match(quarters(3), [{ at: 1000, hz: 440 }, { at: 1440, hz: 452.89 }, { at: 2300, hz: 440 }]);
    assertEquals(states(results), [["hit", "hit"], ["off", "off"], ["missed", "unjudged"]]);
    const [, early] = results;
    assertAlmostEquals((early.timing as { value: number }).value, -60, 0.001);
    assertAlmostEquals((early.pitch as { value: number }).value, 50, 0.1);
    assertEquals(extras, [2300]);
    // The rhythm is told before the pitch, which is not a mistake meanwhile
    assertEquals(states(history.filter(({ target }) => target.key === "0")), [["hit", "pending"], ["hit", "hit"]]);
    assertEquals(history.filter(({ target, timing }) => target.key === "1" && timing.state === "off").length, 2);
});

Deno.test("CA-R48 both margins are inclusive", () => {
    const hz = 440 * 2 ** (25 / 1200);
    assertEquals(states(match(quarters(2), [{ at: 1040, hz }, { at: 1541, hz: hz * 1.001 }]).results), [["hit", "hit"], ["off", "off"]]);
});

Deno.test("CA-R48 an attack goes to the closest target, and each one takes a single attack", () => {
    const targets = [0, 125, 250].map((at, i) => ({ key: String(i), at: 1000 + at, midi: 69 }));
    const { results, extras } = match(targets, [{ at: 1010, hz: 440 }, { at: 1140, hz: 440 }, { at: 1165, hz: 440 }, { at: 1245, hz: 440 }]);
    assertEquals(results.map(({ timing }) => "value" in timing && timing.value), [10, 15, -5]);
    assertEquals(extras, [1165]);
});

Deno.test("CA-R49 chords and dead notes have rhythm only, and a slur asks for nothing", () => {
    const targets: Target[] = [
        { key: "chord", at: 1000, midi: null, noPitch: "chord" },
        { key: "muted", at: 1500, midi: null, noPitch: "muted" },
        { key: "bend", at: 2000, midi: null, noPitch: "technique" },
        { key: "slur", at: 2500, midi: null, noPitch: "legato", noRhythm: "legato" },
    ];
    const { results, extras } = match(targets, [{ at: 1005, hz: 300 }, { at: 1520 }, { at: 1990, hz: 200 }]);
    assertEquals(states(results), [["hit", "unjudged"], ["hit", "unjudged"], ["hit", "unjudged"], ["unjudged", "unjudged"]]);
    assertEquals(results.map(({ pitch }) => pitch.state === "unjudged" && pitch.reason), ["chord", "muted", "technique", "legato"]);
    assertEquals(extras, []);
    // Attacking the slur anyway is not an extra note
    assertEquals(match(targets, [{ at: 2510, hz: 300 }]).extras, []);
    // A grace note before its note is not one either
    assertEquals(match([{ ...quarters(1)[0], isLoose: true }], [{ at: 910, hz: 392 }, { at: 1003, hz: 440 }]).extras, []);
});

Deno.test("CA-R49 what the app plays is never a hit", () => {
    const leak: Leak = { pitches: () => new Set([45]) };
    // A click, the accompaniment, and the musician with the pitch that only they play
    const { results, extras } = match(quarters(3), [{ at: 1000 }, { at: 1500, hz: 110 }, { at: 2010, hz: 440 }, { at: 2250 }], { leak });
    assertEquals(states(results), [["unjudged", "unjudged"], ["unjudged", "unjudged"], ["hit", "hit"]]);
    assertEquals(extras, []);
    // The app plays the same note, and with a recording it can be any
    assertEquals(states(match(quarters(1), [{ at: 1000, hz: 440 }], { leak: { pitches: () => new Set([69]) } }).results), [["unjudged", "unjudged"]]);
    assertEquals(states(match(quarters(1), [{ at: 1000, hz: 440 }], { leak: { pitches: () => null } }).results), [["unjudged", "unjudged"]]);
    assertEquals(states(match(quarters(1, null), [{ at: 1000 }], { leak }).results), [["unjudged", "unjudged"]]);
});

Deno.test("CA-R49 a cut of the capture leaves its targets without judging", () => {
    const { results } = match(quarters(3), [{ at: 1000, hz: 440 }, { at: 2000, hz: 440 }], { gaps: [[1400, 1700]] });
    assertEquals(states(results), [["hit", "hit"], ["unjudged", "unjudged"], ["hit", "hit"]]);
});

Deno.test("CA-R56 a music that starts late does not blame who follows it, nor who follows the count", () => {
    const heard: Comparison[] = [];
    const matcher = new Matcher(DEFAULT_MARGINS, (result) => heard.push(result));
    matcher.expect(quarters(2));
    matcher.attack(1, 1085);
    assertEquals(heard.at(-1)!.timing.state, "off");
    const late = quarters(2).map((target) => ({ ...target, at: target.at + 80 }));
    matcher.expect(late);
    assertEquals(heard.at(-1)!.timing, { state: "hit", value: 5 });
    matcher.clear();
    matcher.expect(quarters(2));
    matcher.attack(1, 1000);
    matcher.expect(late);
    assertEquals(heard.at(-1)!.timing, { state: "hit", value: 0 });
});

Deno.test("R56 stopping forgets what had no answer yet", () => {
    const heard: Comparison[] = [];
    const matcher = new Matcher(DEFAULT_MARGINS, (result) => heard.push(result));
    matcher.expect(quarters(3));
    matcher.attack(1, 1000);
    matcher.settle(1100);
    matcher.cancel();
    matcher.settle(5000);
    assertEquals(heard.map(({ target, timing }) => [target.key, timing.state]), [["0", "hit"], ["0", "hit"]]);
    // At the end of a lap, the last notes still had to be played
    heard.length = 0;
    matcher.clear();
    matcher.expect(quarters(3));
    matcher.cancel(1800);
    matcher.settle(5000);
    assertEquals(heard.map(({ target, timing }) => [target.key, timing.state]), [["0", "missed"], ["1", "missed"]]);
});

Deno.test("CA-R50 seven of nine, one late, one missed and one without signal", () => {
    const targets = quarters(10);
    const played = targets.flatMap(({ at }, i) => i === 8 || i === 9 ? [] : [{ at: at + (i === 4 ? 70 : 10), hz: 440 }]);
    const lap = (gaps: [number, number][]) => {
        const { results, extras } = match(targets, played, { gaps });
        return summarize(1, results.map((comparison, i) => ({ bar: i >> 2, comparison })), extras.map(() => 0));
    };
    const first = lap([[5300, 5800]]);
    assertEquals([first.targets, first.evaluated, first.excluded], [10, 9, 1]);
    assertEquals([first.hits, first.late, first.early, first.missed, first.extras], [7, 1, 0, 1, 0]);
    assertAlmostEquals(first.medianMs!, 10, 0.001);
    assertAlmostEquals(first.medianCents!, 0, 0.001);
    // The late one is in bar 2, and the rest of the lap is not
    assertEquals(first.bars.map(({ bar, late }) => [bar, late]), [[0, 0], [1, 1], [2, 0]]);
    assertEquals(lap([]).missed, 2);
});
