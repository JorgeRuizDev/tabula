// Marks between a score and a recording (R39, R54), without audio or a browser.
import { assertEquals, assertThrows } from "jsr:@std/assert@^1.0.17";
import { checkConfirmedSync, firstChangedBar, formatMarks, formatRoute, parseMarks, parseRoute, resolveMarks, type RouteBar } from "../../src/features/sync/sync-map.ts";
import { BarMap, routeOf } from "../../src/features/player/bar-map.ts";
import { markWindow, MediaMap, videoCueTimeline } from "../../src/features/sync/media-map.ts";

function bars(meters: number[], order = meters.map((_, i) => i)): RouteBar[] {
    return order.map((index) => ({ index, ticks: meters[index] * 960, numerator: meters[index], denominator: 4 }));
}

function barMap(route: RouteBar[], tempos: Record<number, number> = { 0: 120 }): BarMap {
    let start = 0;
    return new BarMap(route.map(({ index, ticks, numerator, denominator }) => {
        const bar = { index, start, end: start + ticks, numerator, denominator, tempos: tempos[index] ? [{ tick: start, bpm: tempos[index] }] : [] };
        start = bar.end;
        return bar;
    }));
}

/** Video V of the specs: three bars at 10, 12 and 15 s. */
const V = "\\sync 0 0 10000\n\\sync 1 0 12000\n\\sync 2 0 15000";

Deno.test("Video cues follow an offset, a single mark and the written tempo beyond a sync map", () => {
    const map = barMap(bars([4, 4, 4, 4]), { 0: 120, 2: 60 });
    const anchor = { tick: 3840, ms: 12000 };
    const single = videoCueTimeline(map, null, anchor);
    assertEquals([single.msAt(0), single.msAt(3840), single.msAt(11520)], [10000, 12000, 18000]);
    const sync = new MediaMap([anchor, { tick: 7680, ms: 15000 }], map);
    const timeline = videoCueTimeline(map, sync, anchor);
    assertEquals([timeline.msAt(0), timeline.msAt(5760), timeline.msAt(11520)], [10000, 13500, 19000]);
    assertEquals(sync.msAt(11520), null);
});

Deno.test("Listening to a mark starts at the preceding played bar, including repeats", () => {
    const map = barMap(bars([4, 3], [0, 1, 0, 1]));
    const mark = { bar: 0, pass: 1, position: 0.5, ms: 10000 };
    const preview = markWindow(map, [mark], mark)!;
    assertEquals(preview.start, 3840);
    assertEquals(preview.ms, 7500);
    assertEquals(preview.endMs, 11000);
    assertEquals(new MediaMap(preview.points, map).msAt(8640), 10000);
});

Deno.test("A mark preview follows the mapped tempo and starts at zero if the lead-in is too short", () => {
    const map = barMap(bars([4, 4, 4]));
    const marks = parseMarks(V).marks;
    assertEquals(markWindow(map, marks, marks[2])!.ms, 12000);
    const mark = { bar: 1, pass: 0, position: 0, ms: 500 };
    assertEquals(markWindow(map, [mark], mark)!.ms, 0);
    assertEquals(markWindow(map, marks, marks[0])!.start, 0);
});

Deno.test("A late first mark plays the preceding bar, even with an old automatic zero mark", () => {
    const map = barMap(bars([4, 4, 4]));
    const mark = { bar: 1, pass: 0, position: 0, ms: 16000 };
    const oldZero = { bar: 0, pass: 0, position: 0, ms: 0 };
    for (const marks of [[mark], [oldZero, mark]]) {
        const preview = markWindow(map, marks, mark)!;
        assertEquals(preview.ms, 14000);
        assertEquals(preview.marks[0], { ...oldZero, ms: 14000 });
        assertEquals(preview.endMs, 18000);
    }
    assertEquals(oldZero.ms, 0);
    const onTime = { ...mark, ms: 2000 };
    assertEquals(markWindow(map, [oldZero, onTime], onTime)!.ms, 0);
});

Deno.test("CA-R54 V has beats every 500 ms and then every 750 ms, only between the marks", () => {
    const map = barMap(bars([4, 4, 4, 4]));
    const { points, problems } = resolveMarks(parseMarks(V).marks, routeOf(map));
    assertEquals(problems, []);
    const media = new MediaMap(points, map);
    assertEquals(media.beats.map(({ ms }) => ms), [10000, 10500, 11000, 11500, 12000, 12750, 13500, 14250, 15000]);
    assertEquals(media.beats.flatMap(({ accent }, i) => accent ? [i] : []), [0, 4, 8]);
    assertEquals([media.msAt(-1), media.msAt(1920), media.msAt(9000)], [null, 11000, null]);
});

Deno.test("CA-R39 anchors at bars 1 and 5 of score A put bar 5 at 8 s, following the written tempo", () => {
    const map = barMap(bars([4, 4, 4, 4, 3, 3]), { 0: 120, 4: 90 });
    const half = barMap(bars([4, 4]), { 0: 120, 1: 60 });
    assertEquals(new MediaMap([{ tick: 0, ms: 0 }, { tick: 4 * 3840, ms: 8000 }], map).msAt(4 * 3840), 8000);
    // 2 s and 4 s written, played in 9 s: the second bar still takes twice as long
    assertEquals(new MediaMap([{ tick: 0, ms: 0 }, { tick: 7680, ms: 9000 }], half).msAt(3840), 3000);
});

Deno.test("CA-R54 rejects marks that do not advance, repeat or do not exist", () => {
    const route = bars([4, 4, 4, 4]);
    const problems = (text: string) => resolveMarks(parseMarks(text).marks, route).problems;
    assertEquals(problems("\\sync 0 0 10000\n\\sync 1 0 15000\n\\sync 2 0 12000"), ["The time of bar 3 must be later than that of bar 2"]);
    assertEquals(problems("\\sync 1 0 1\n\\sync 1 0 2"), ["There are two marks at bar 2"]);
    assertEquals(problems("\\sync 9 0 1\n\\sync 0 1 2"), ["The score does not play bar 10", "The score does not play bar 1, pass 2"]);
});

Deno.test("CA-R54 a repeated bar has one mark per pass, in listening order", () => {
    const route = bars([4, 4, 4], [0, 1, 0, 1, 2]);
    const { points, problems } = resolveMarks(parseMarks("\\sync 0 0 0\n\\sync 0 1 4000\n\\sync 1 0 2000").marks, route);
    assertEquals(problems, []);
    assertEquals(points, [{ tick: 0, ms: 0 }, { tick: 3840, ms: 2000 }, { tick: 7680, ms: 4000 }]);
});

Deno.test("Marks survive being written and read, also inside a bar", () => {
    const text = "\\sync 0 0 36\n\\sync 3 1 9000 0.25";
    assertEquals(formatMarks(parseMarks(text).marks), text);
    assertEquals(parseMarks("\\sync 1 0\nnope\n\n\\sync 1 0 5 2").problems.length, 3);
});

Deno.test("CA-R39 inserting a bar before bar 5 is noticed there", () => {
    const saved = formatRoute(bars([4, 4, 4, 4, 3, 3]));
    assertEquals(saved, "0-3:3840:4/4,4-5:2880:3/4");
    assertEquals(parseRoute(saved), bars([4, 4, 4, 4, 3, 3]));
    assertEquals(firstChangedBar(saved, bars([4, 4, 4, 4, 3, 3])), null);
    assertEquals(firstChangedBar(saved, bars([4, 4, 4, 4, 4, 3, 3])), 4);
    assertEquals(firstChangedBar(saved, bars([4, 4, 4, 4, 3])), 4);
    assertEquals(firstChangedBar("junk", bars([4])), 0);
});

Deno.test("Only a usable map can be confirmed", () => {
    const route = "0-3:3840:4/4";
    checkConfirmedSync({ syncMethod: "advanced", advancedSync: V, route });
    checkConfirmedSync({ syncMethod: "advanced", advancedSync: "anything" });
    assertThrows(() => checkConfirmedSync({ syncMethod: "simple", advancedSync: V, route }), Error, "marks");
    assertThrows(() => checkConfirmedSync({ syncMethod: "advanced", advancedSync: "\\sync 0 0 0", route }), Error, "At least 2");
    assertThrows(() => checkConfirmedSync({ syncMethod: "advanced", advancedSync: V, route: "0-9999999:1:4/4" }), Error, "Invalid");
});
