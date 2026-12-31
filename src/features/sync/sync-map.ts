/**
 * Marks that tie positions of the score to times of a recording or video
 * (R39, R54). Used by the player and by the server, so it is plain data only.
 */
export interface SyncMark {
    /** Zero-based written bar */
    bar: number;
    /** Zero-based: which time the bar is played, for written repeats */
    pass: number;
    /** Time in the recording */
    ms: number;
    /** Part of the bar already played, 0 to 1 */
    position: number;
}

/** One bar in playback order. */
export interface RouteBar {
    index: number;
    ticks: number;
    numerator: number;
    denominator: number;
}

/** A mark placed on the playback timeline. */
export interface SyncPoint {
    tick: number;
    ms: number;
}

/** The click needs a start and an end to know the tempo in between. */
export const MIN_MARKS = 2;
const MAX_ROUTE_BARS = 100_000;

/** Reads alphaTab's text format: one `\sync bar pass milliseconds [position]` per line. */
export function parseMarks(text: string): { marks: SyncMark[]; problems: string[] } {
    const marks: SyncMark[] = [];
    const problems: string[] = [];
    text.split("\n").forEach((line, i) => {
        const [command, ...values] = line.trim().split(/\s+/);
        if (!command) {
            return;
        }
        const [bar, pass, ms, position = 0] = values.map(Number);
        const isValid = command === "\\sync" && values.length >= 3 && values.length <= 4 && Number.isInteger(bar) && bar >= 0 && Number.isInteger(pass) && pass >= 0 &&
            Number.isFinite(ms) && position >= 0 && position <= 1;
        if (isValid) {
            marks.push({ bar, pass, ms, position });
        } else {
            problems.push(`Line ${i + 1} is not a sync mark: ${line.trim()}`);
        }
    });
    return { marks, problems };
}

export function formatMarks(marks: SyncMark[]): string {
    return marks.map(({ bar, pass, ms, position }) => `\\sync ${bar} ${pass} ${Math.round(ms)}${position ? ` ${Number(position.toFixed(6))}` : ""}`).join("\n");
}

function markName(mark: SyncMark): string {
    return `bar ${mark.bar + 1}${mark.pass ? `, pass ${mark.pass + 1}` : ""}${mark.position ? " (inside the bar)" : ""}`;
}

/** Puts the marks in listening order and says what is wrong with them. */
export function resolveMarks(marks: SyncMark[], route: RouteBar[]): { marks: SyncMark[]; points: SyncPoint[]; problems: string[] } {
    const starts = new Map<string, { start: number; ticks: number }>();
    const passes = new Map<number, number>();
    let start = 0;
    for (const { index, ticks } of route) {
        const pass = passes.get(index) ?? 0;
        starts.set(`${index}:${pass}`, { start, ticks });
        passes.set(index, pass + 1);
        start += ticks;
    }

    const problems: string[] = [];
    const placed: { mark: SyncMark; tick: number }[] = [];
    for (const mark of marks) {
        const bar = starts.get(`${mark.bar}:${mark.pass}`);
        if (bar) {
            placed.push({ mark, tick: bar.start + mark.position * bar.ticks });
        } else {
            problems.push(`The score does not play ${markName(mark)}`);
        }
    }
    placed.sort((a, b) => a.tick - b.tick);
    for (let i = 1; i < placed.length; i++) {
        const [before, after] = [placed[i - 1], placed[i]];
        if (after.tick - before.tick < 1) {
            problems.push(`There are two marks at ${markName(after.mark)}`);
        } else if (after.mark.ms <= before.mark.ms) {
            problems.push(`The time of ${markName(after.mark)} must be later than that of ${markName(before.mark)}`);
        }
    }
    return { marks: placed.map(({ mark }) => mark), points: placed.map(({ mark, tick }) => ({ tick, ms: mark.ms })), problems };
}

/** Order, length and meter of the played bars, as `first-last:ticks:meter` runs. */
export function formatRoute(route: RouteBar[]): string {
    const runs: string[] = [];
    for (let i = 0; i < route.length;) {
        const { index, ticks, numerator, denominator } = route[i];
        let length = 1;
        while (
            i + length < route.length && route[i + length].index === index + length && route[i + length].ticks === ticks &&
            route[i + length].numerator === numerator && route[i + length].denominator === denominator
        ) {
            length++;
        }
        runs.push(`${index}-${index + length - 1}:${ticks}:${numerator}/${denominator}`);
        i += length;
    }
    return runs.join(",");
}

/** @throws If the text is not a route */
export function parseRoute(text: string): RouteBar[] {
    const route: RouteBar[] = [];
    for (const run of text.split(",")) {
        const match = /^(\d{1,6})-(\d{1,6}):(\d{1,7}):(\d{1,3})\/(\d{1,3})$/.exec(run);
        if (!match) {
            throw new Error("Invalid playback order");
        }
        const [first, last, ticks, numerator, denominator] = match.slice(1).map(Number);
        if (last < first || route.length + last - first >= MAX_ROUTE_BARS) {
            throw new Error("Invalid playback order");
        }
        for (let index = first; index <= last; index++) {
            route.push({ index, ticks, numerator, denominator });
        }
    }
    return route;
}

/**
 * First written bar that is no longer the same, null if nothing changed.
 * A bar added among equal ones shows up later, at the first visible difference.
 */
export function firstChangedBar(saved: string, current: RouteBar[]): number | null {
    if (saved === formatRoute(current)) {
        return null;
    }
    let before: RouteBar[];
    try {
        before = parseRoute(saved);
    } catch {
        return 0;
    }
    const at = current.findIndex((bar, i) => !before[i] || formatRoute([bar]) !== formatRoute([before[i]]));
    return at >= 0 ? current[at].index : current.at(-1)?.index ?? 0;
}

/** Sync data as it is stored. With a route, the musician has confirmed it. */
export interface StoredSync {
    syncMethod: "simple" | "advanced";
    advancedSync: string;
    route?: string;
}

/** @throws If it claims to be confirmed and it is not usable */
export function checkConfirmedSync(sync: StoredSync): void {
    if (sync.route === undefined) {
        return;
    }
    if (sync.syncMethod !== "advanced") {
        throw new Error("Only a map with marks can be confirmed");
    }
    const parsed = parseMarks(sync.advancedSync);
    const { points, problems } = resolveMarks(parsed.marks, parseRoute(sync.route));
    const [problem] = [...parsed.problems, ...problems];
    if (problem) {
        throw new Error(problem);
    }
    if (points.length < MIN_MARKS) {
        throw new Error(`At least ${MIN_MARKS} marks are needed`);
    }
}
