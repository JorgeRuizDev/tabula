// When cues sound, on a clock moved by hand.
import { assert, assertAlmostEquals, assertEquals } from "jsr:@std/assert@^1.0.17";
import { BarMap, type TickRange } from "../../src/features/player/bar-map.ts";
import { chooseSound, planCues } from "../../src/features/cues/cue-plan.ts";
import { CuePlayer, type CuePosition, type ShownCue } from "../../src/features/cues/cue-player.ts";
import { type Cue, newCue, withClicks } from "../../src/features/cues/cues.ts";
import { writtenClock } from "../../src/features/sync/media-map.ts";

const QUARTER = 960;

/** Score A: four bars of 4/4 at 120 and two of 3/4 at 90. */
function scoreA(order = [0, 1, 2, 3, 4, 5]): BarMap {
    let start = 0;
    return new BarMap(order.map((index) => {
        const numerator = index < 4 ? 4 : 3;
        const bar = { index, start, end: start + numerator * QUARTER, numerator, denominator: 4, tempos: [{ tick: start, bpm: index < 4 ? 120 : 90 }] };
        start = bar.end;
        return bar;
    }));
}

function plan(cues: Cue[], { map = scoreA(), range = null as TickRange | null, speed = 1, lap = 1 } = {}) {
    return planCues(cues, { map, timeline: { msAt: writtenClock(map) }, range, speed, lap }).cues;
}

const ms = (value: number, expected: number) => assertAlmostEquals(value, expected, 0.01);

Deno.test("One reusable cue plays at each assigned bar and follows written repeats", () => {
    const cue = newCue(0, "Verse", { placements: [{ bar: 0, status: "ok" }, { bar: 2, status: "ok" }, { bar: 3, status: "pending" }] });
    const events = plan([{ ...cue, label: "Chorus" }], { map: scoreA([0, 1, 2, 3, 0, 1]) });
    assertEquals(events.map(({ cue }) => [cue.bar, cue.label]), [[0, "Chorus"], [2, "Chorus"], [0, "Chorus"]]);
    assertEquals(new Set(events.map(({ key }) => key)).size, 3);
    assertEquals(plan([{ ...cue, placements: [] }]), []);
});

Deno.test("CA-R52 two beats and one second are the same at 100 %, and not at 75 %", () => {
    const cues = [newCue(4, "beats"), newCue(4, "seconds", { lead: { value: 1, unit: "seconds" } })];
    const normal = plan(cues);
    assertEquals(normal.map(({ cue }) => cue.label), ["beats", "seconds"]);
    normal.forEach((cue) => {
        ms(cue.targetMs, 8000);
        ms(cue.fireMs, 7000);
        ms(cue.leadMs, 1000);
    });
    const slow = plan(cues, { speed: 0.75 });
    ms(slow.find(({ cue }) => cue.label === "beats")!.leadMs, 4000 / 3);
    ms(slow.find(({ cue }) => cue.label === "beats")!.fireMs, 7000);
    ms(slow.find(({ cue }) => cue.label === "seconds")!.leadMs, 1000);
    ms(slow.find(({ cue }) => cue.label === "seconds")!.fireMs, 7250);
});

Deno.test("R52 the lead follows each meter and tempo on the way back", () => {
    // One beat of bar 5 at 90 and one of bar 4 at 120
    ms(plan([newCue(4, "a", { position: { num: 1, den: 4 } })])[0].leadMs, 60000 / 90 + 500);
    // A bar of 3/4 and half a bar of 4/4
    ms(plan([newCue(5, "a", { lead: { value: 1.5, unit: "bars" } })])[0].leadMs, 2000 + 1000);
    const compound = new BarMap([0, 1].map((index) => ({ index, start: index * 2880, end: (index + 1) * 2880, numerator: 6, denominator: 8, tempos: [{ tick: 0, bpm: 90 }] })));
    ms(plan([newCue(1, "a", { lead: { value: 1, unit: "beats" } })], { map: compound })[0].leadMs, 1000);
});

Deno.test("R56 before the first bar the lead goes on with the count-in", () => {
    const range = { startTick: 16 * QUARTER, endTick: 22 * QUARTER - 1 };
    const [cue] = plan([newCue(4, "a"), newCue(0, "outside")], { range });
    ms(cue.leadMs, 2 * 60000 / 90);
    ms(cue.targetMs, 8000);
});

Deno.test("CA-R60 passes and laps choose when a cue comes", () => {
    const map = scoreA([0, 1, 0, 1, 2]);
    const cues = [newCue(1, "second pass", { passes: [2] }), newCue(1, "second lap", { laps: [2] }), newCue(1, "off", { enabled: false }), newCue(1, "lost", { status: "pending" }), newCue(9, "far")];
    assertEquals(plan(cues, { map }).map(({ cue, pass }) => [cue.label, pass]), [["second pass", 2]]);
    assertEquals(plan(cues, { map, lap: 2 }).map(({ cue, pass }) => [cue.label, pass]), [["second lap", 1], ["second pass", 2], ["second lap", 2]]);
});

Deno.test("CA-R63 a voice that does not fit gives way to the tone, and then to the text", () => {
    const cue = { voice: true, tone: true };
    const room = { room: 1000, late: 0, voiceMs: 700, isBusy: false };
    assertEquals(chooseSound(cue, room), { sound: "voice", reason: "" });
    assertEquals(chooseSound(cue, { ...room, voiceMs: 1200 }), { sound: "tone", reason: "too long" });
    assertEquals(chooseSound(cue, { ...room, voiceMs: null }), { sound: "tone", reason: "no voice" });
    assertEquals(chooseSound(cue, { ...room, isBusy: true }), { sound: "tone", reason: "overlap" });
    assertEquals(chooseSound({ ...cue, tone: false }, { ...room, late: 900, room: 0 }), { sound: "none", reason: "too late" });
    // The music starts a few beats before: there is still room to say it
    assertEquals(chooseSound(cue, { ...room, late: 900, room: 800 }), { sound: "voice", reason: "" });
    assertEquals(chooseSound({ voice: false, tone: true }, { ...room, room: 0 }), { sound: "tone", reason: "" });
});

/** Clock, music and sounds moved by hand. */
class Rehearsal {
    now = 1000;
    sounds: { kind: string; at: number; stoppedAt?: number }[] = [];
    shown: ShownCue[] = [];
    pos: number | null = null;
    speed = 1;
    player: CuePlayer;

    constructor(cues: Cue[], { map = scoreA(), range = null as TickRange | null, voiceMs = 700 as number | null, silent = "" } = {}) {
        const sound = (kind: string, at: number) => {
            const item: { kind: string; at: number; stoppedAt?: number } = { kind, at };
            this.sounds.push(item);
            return () => {
                item.stoppedAt ??= this.now;
            };
        };
        this.player = new CuePlayer(
            { now: () => this.now, tone: (at) => sound("tone", at), voice: (_, at) => sound("voice", at), beat: (at, _, accent) => sound(accent ? "accent" : "beat", at) },
            (): CuePosition | null => this.pos === null ? null : { ms: this.pos, speed: this.speed },
            () => voiceMs === null ? null : { durationMs: voiceMs, buffer: null },
            (shown) => this.shown = shown,
        );
        this.player.setCues(cues);
        this.player.setScore({ map, timeline: { msAt: writtenClock(map) }, silent, isSteady: true, latency: () => 0 });
        this.player.setRange(range, !!range);
    }

    /** Let real time go by. With a loop, the music wraps. */
    advance(realMs: number, loop?: { start: number; end: number }): void {
        for (let i = 0; i < realMs; i += 25) {
            this.now += 25;
            if (this.pos !== null) {
                this.pos += 25 * this.speed;
                if (loop && this.pos >= loop.end) {
                    this.pos -= loop.end - loop.start;
                }
            }
            this.player.poll();
        }
    }

    /** Heard before being cancelled */
    get heard() {
        return this.sounds.filter(({ at, stoppedAt }) => stoppedAt === undefined || stoppedAt > at);
    }
}

Deno.test("CA-R63 a clip of 0.7 s two beats before bar 5 starts 1 s before, and 1.333 s at 75 %", () => {
    for (const [speed, lead] of [[1, 1000], [0.75, 4000 / 3]]) {
        const music = new Rehearsal([newCue(4, "Entra el bajo")]);
        music.speed = speed;
        music.pos = 5000;
        const target = music.now + 3000 / speed;
        music.advance(4000 / speed);
        assertEquals(music.heard.length, 1);
        assertAlmostEquals(target - music.heard[0].at, lead, 1);
        assertEquals(music.player.log[0].durationMs, 700);
    }
});

Deno.test("CA-R52 a pause does not repeat a cue, silences its voice, and a new lap brings it back", () => {
    const range = { startTick: 12 * QUARTER, endTick: 19 * QUARTER - 1 };
    const loop = { start: 6000, end: 10000 };
    const music = new Rehearsal([newCue(4, "a"), newCue(4, "second", { laps: [2], voice: false, tone: true })], { range });
    music.pos = 6000;
    music.advance(1200, loop);
    assertEquals(music.heard.map(({ kind }) => kind), ["voice"]);
    music.player.pause();
    assertEquals(music.sounds[0].stoppedAt, music.now);
    const at = music.pos;
    music.pos = null;
    music.advance(500);
    music.pos = at;
    music.advance(1500, loop);
    assertEquals(music.heard.length, 1);
    music.advance(3000, loop);
    assertEquals(music.player.lap, 2);
    assertEquals(music.heard.map(({ kind }) => kind), ["voice", "voice", "tone"]);
});

Deno.test("R56 a cue at the start is shown although the audio wakes up late, and what was before is not", () => {
    const music = new Rehearsal([newCue(1, "first", { lead: { value: 0, unit: "beats" } }), newCue(0, "before", { lead: { value: 0, unit: "beats" } })]);
    // The music started 300 ms ago, in bar 2
    music.player.starting(4 * QUARTER, music.now - 300, true);
    music.pos = 2300;
    music.advance(100);
    assertEquals(music.player.log.map(({ label }) => label), ["first"]);
    assertEquals(music.shown.length, 1);
});

Deno.test("R56 a cue for the first bar of the loop sounds at the end of the lap before, or during the count", () => {
    const range = { startTick: 0, endTick: 4 * QUARTER - 1 };
    const music = new Rehearsal([newCue(0, "a")], { range });
    // The first time there is no room for it: it is only shown
    music.player.starting(0, music.now, true);
    music.pos = 0;
    music.advance(100, { start: 0, end: 2000 });
    assertEquals([music.heard.length, music.shown.length], [0, 1]);
    const start = music.now - 100;
    music.advance(2000, { start: 0, end: 2000 });
    assertEquals(music.heard.map(({ at }) => at - start), [1000]);
    assertEquals(music.player.log.map(({ lap }) => lap), [1, 2]);

    const counted = new Rehearsal([newCue(0, "a")], { range });
    const musicAt = counted.now + 2040;
    counted.player.starting(0, musicAt, true);
    counted.advance(2000);
    assertEquals(counted.heard.map(({ at }) => musicAt - at), [1000]);
    counted.player.pause();
    counted.player.moved();
    counted.advance(2000);
    assertEquals(counted.heard.length, 1);
});

Deno.test("CA-R63 a jump leaves no voice behind and says nothing out of time", () => {
    const music = new Rehearsal([newCue(1, "a"), newCue(2, "b"), newCue(3, "c"), newCue(4, "d")]);
    music.pos = 800;
    music.advance(400);
    assertEquals(music.heard.length, 1);
    // Into the lead of the last one
    music.pos = 7600;
    music.advance(100);
    assert(music.sounds[0].stoppedAt !== undefined);
    assertEquals(music.heard.length, 1);
    assertEquals(music.shown.map(({ cue }) => cue.label), ["d"]);
    assertEquals(music.player.log.at(-1)!.reason, "too late");
});

Deno.test("CA-R63 two voices at once: the first one speaks and the other one is shown", () => {
    const music = new Rehearsal([newCue(4, "a"), newCue(4, "b", { visual: false })]);
    music.pos = 6500;
    music.advance(700);
    assertEquals(music.heard.length, 1);
    assertEquals(music.player.log.map(({ sound, reason }) => [sound, reason]), [["voice", ""], ["none", "overlap"]]);
    assertEquals(music.shown.length, 2);
    music.advance(3000);
    assertEquals(music.shown.length, 0);
});

Deno.test("CA-R52 changing the speed moves what has not sounded", () => {
    const music = new Rehearsal([newCue(4, "a")]);
    music.pos = 6850;
    music.advance(25);
    assertEquals(music.sounds.length, 1);
    music.speed = 0.5;
    music.advance(500);
    assertEquals(music.sounds.length, 2);
    assertEquals(music.heard.length, 1);
    assertEquals(music.player.log.length, 1);
});

Deno.test("R51 without a known position of the beats the cue is only shown", () => {
    const music = new Rehearsal([newCue(4, "a", { tone: true })], { silent: "No sync marks" });
    music.pos = 6500;
    music.advance(700);
    assertEquals([music.sounds.length, music.shown.length, music.player.log[0].reason], [0, 1, "no clock"]);
});

Deno.test("clicks count the beats right before the cue, at any speed", () => {
    for (const speed of [1, 0.75]) {
        const music = new Rehearsal([newCue(4, "a", withClicks(4))]);
        music.speed = speed;
        music.pos = 4000;
        const target = music.now + 4000 / speed;
        music.advance(5000 / speed);
        assertEquals(music.heard.map(({ kind }) => kind), ["voice", "beat", "beat", "beat", "accent"]);
        music.heard.forEach(({ at }, i) => assertAlmostEquals(target - at, [3000, 2000, 1500, 1000, 500][i] / speed, 1));
    }
});

Deno.test("clicks stop with the music, go on after a pause and are not doubled by two cues", () => {
    const music = new Rehearsal([newCue(4, "a", withClicks(4)), newCue(4, "b", { ...withClicks(4), voice: false })]);
    music.pos = 5900;
    music.advance(850);
    const at = music.pos;
    music.pos = null;
    music.player.pause();
    assertEquals(music.heard.filter(({ kind }) => kind !== "voice").length, 2);
    music.advance(500);
    music.pos = at;
    music.advance(2000);
    assertEquals(music.heard.filter(({ kind }) => kind !== "voice").length, 4);
});

Deno.test("clicks of a cue on the first bar of a loop sound at the end of the lap, and leave the count-in alone", () => {
    const range = { startTick: 0, endTick: 4 * QUARTER - 1 };
    const music = new Rehearsal([newCue(0, "a", { ...withClicks(2), voice: false })], { range });
    music.pos = 0;
    music.advance(1900, { start: 0, end: 2000 });
    assertEquals(music.heard.length, 2);

    const counted = new Rehearsal([newCue(0, "a", { ...withClicks(2), voice: false })], { range });
    counted.player.starting(0, counted.now + 2000, true);
    counted.advance(1950);
    assertEquals(counted.heard.length, 0);
});

Deno.test("without sync marks there are no clicks and the cue is shown", () => {
    const music = new Rehearsal([newCue(4, "a", { ...withClicks(4), voice: false, visual: false })], { silent: "No sync marks" });
    music.pos = 6000;
    music.advance(1900);
    assertEquals([music.heard.length, music.shown.length], [0, 1]);
});
