/**
 * Cues inside a Guitar Pro score (R53, R61, R62). It needs alphaTab, so it runs in the inspection worker.
 */
import { exporter, importer, model, type Settings } from "@coderline/alphatab";
import { type Cue, CUE_PREFIX, type CueCandidate, cueText, expandCues, GUIDE_TRACK, parseCueText, positionTicks, reduce, sortCues, TICKS_PER_WHOLE } from "./cues.ts";

/** "guide" adds a silent track with the cues, "notes" writes them next to the part they are for. */
export type CueLayout = "guide" | "notes";

export interface CueReport {
    exact: number;
    /** Written at the closest place the score has */
    approximate: string[];
    excluded: string[];
    /** Differences found in the music after reading the file again. Empty when it is intact. */
    differences: string[];
}

const QUARTER = TICKS_PER_WHOLE / 4;
/** 1/64, the shortest rest used */
const SHORTEST = TICKS_PER_WHOLE / 64;
const RESTS = [1, 2, 4, 8, 16, 32, 64];

interface Rest {
    start: number;
    /** 1 is a whole note, 4 a quarter */
    duration: number;
    isTriplet: boolean;
}

/** Rests that fill a bar, with one starting at each point when the values allow it. */
export function restsFor(length: number, points: number[]): Rest[] {
    const rests: Rest[] = [];
    const fill = (from: number, to: number) => {
        while (to - from >= SHORTEST) {
            const duration = RESTS.find((value) => TICKS_PER_WHOLE / value <= to - from)!;
            rests.push({ start: from, duration, isTriplet: false });
            from += TICKS_PER_WHOLE / duration;
        }
    };
    let pending = 0;
    for (let cell = 0; cell < length; cell += QUARTER) {
        const inside = points.filter((point) => point > cell && point < Math.min(cell + QUARTER, length));
        const isTriplet = cell + QUARTER <= length && inside.some((point) => point % SHORTEST) && inside.every((point) => (point - cell) % (QUARTER / 6) === 0);
        if (points.includes(cell)) {
            fill(pending, cell);
            pending = cell;
        }
        if (isTriplet) {
            fill(pending, cell);
            const parts = inside.every((point) => (point - cell) % (QUARTER / 3) === 0) ? 3 : 6;
            for (let i = 0; i < parts; i++) {
                rests.push({ start: cell + (i * QUARTER) / parts, duration: parts === 3 ? 8 : 16, isTriplet: true });
            }
            pending = cell + QUARTER;
            continue;
        }
        for (const point of [...new Set(inside.map((point) => Math.floor(point / SHORTEST) * SHORTEST))].sort((a, b) => a - b)) {
            fill(pending, point);
            pending = Math.max(pending, point);
        }
    }
    fill(pending, length);
    return rests;
}

function barLength(bar: model.MasterBar): number {
    return bar.isAnacrusis ? bar.calculateDuration() : (bar.timeSignatureNumerator * TICKS_PER_WHOLE) / bar.timeSignatureDenominator;
}

function addRests(voice: model.Voice, length: number, points: number[]): Rest[] {
    const rests = restsFor(length, points);
    for (const { duration, isTriplet } of rests) {
        const beat = new model.Beat();
        beat.isEmpty = false;
        beat.duration = duration;
        if (isTriplet) {
            beat.tupletNumerator = 3;
            beat.tupletDenominator = 2;
        }
        voice.addBeat(beat);
    }
    return rests;
}

function addText(beat: model.Beat, text: string): void {
    beat.text = beat.text ? `${beat.text}\n${text}` : text;
}

/** Writes at the last start that is not after the cue. */
function placeAt(starts: number[], tick: number): { index: number; isExact: boolean } {
    const index = Math.max(0, starts.findLastIndex((start) => start <= tick));
    return { index, isExact: starts[index] === tick };
}

export function writeCues(score: model.Score, cues: Cue[], layout: CueLayout, settings: Settings): Omit<CueReport, "differences"> {
    const report = { exact: 0, approximate: [] as string[], excluded: [] as string[] };
    const byBar = new Map<number, Cue[]>();
    for (const cue of sortCues(expandCues(cues))) {
        const bar = score.masterBars[cue.bar];
        const reason = cue.status === "pending"
            ? "it has no place in the score"
            : !bar || positionTicks(cue.position) >= barLength(bar)
            ? "its place is not in the score"
            : cue.track !== undefined && !score.tracks[cue.track]
            ? "its track is not in the score"
            : "";
        if (reason) {
            report.excluded.push(`${cue.label}: ${reason}`);
        } else {
            byBar.set(cue.bar, [...(byBar.get(cue.bar) ?? []), cue]);
        }
    }
    const names = score.tracks.map((track) => track.name.trim());
    const count = (cue: Cue, isExact: boolean) => {
        if (isExact) {
            report.exact++;
        } else {
            report.approximate.push(`${cue.label}: bar ${cue.bar + 1}, moved to the closest earlier beat`);
        }
    };
    const text = (cue: Cue) => cueText(cue, cue.track === undefined ? "" : names[cue.track]);

    if (layout === "guide") {
        const track = new model.Track();
        track.name = GUIDE_TRACK;
        track.shortName = GUIDE_TRACK;
        // Channels are shared when there are many tracks. This one never sounds.
        track.playbackInfo.primaryChannel = track.playbackInfo.secondaryChannel = 0;
        track.playbackInfo.volume = 0;
        track.ensureStaveCount(1);
        const staff = track.staves[0];
        staff.showTablature = false;
        staff.showStandardNotation = true;
        const reference = score.tracks[0].staves[0];
        score.addTrack(track);
        for (const masterBar of score.masterBars) {
            const bar = new model.Bar();
            bar.keySignature = reference.bars[masterBar.index].keySignature;
            bar.keySignatureType = reference.bars[masterBar.index].keySignatureType;
            staff.addBar(bar);
            const voice = new model.Voice();
            bar.addVoice(voice);
            const here = byBar.get(masterBar.index) ?? [];
            const rests = addRests(voice, barLength(masterBar), here.map((cue) => positionTicks(cue.position)));
            for (const cue of here) {
                const { index, isExact } = placeAt(rests.map(({ start }) => start), positionTicks(cue.position));
                addText(voice.beats[index], text(cue));
                count(cue, isExact);
            }
        }
    } else {
        for (const [index, here] of byBar) {
            for (const cue of here) {
                const bar = score.tracks[cue.track ?? 0].staves[0].bars[index];
                const voice = bar.voices.find((voice) => !voice.isEmpty) ?? bar.voices[0];
                const beats = voice.beats.filter((beat) => beat.graceType === model.GraceType.None);
                const place = placeAt(beats.map((beat) => beat.displayStart), positionTicks(cue.position));
                beats[place.index].isEmpty = false;
                addText(beats[place.index], text(cue));
                count(cue, place.isExact);
            }
        }
    }
    score.finish(settings);
    return report;
}

const isCueLine = (line: string) => line.trimStart().toLowerCase().startsWith(CUE_PREFIX);

/** The marked texts of a score. Any other text is left alone. */
export function readCues(score: model.Score): CueCandidate[] {
    const found: CueCandidate[] = [];
    const names = score.tracks.map((track) => track.name.trim());
    for (const track of score.tracks) {
        const isGuide = track.name === GUIDE_TRACK;
        for (const staff of track.staves) {
            for (const bar of staff.bars) {
                for (const beat of bar.voices.flatMap((voice) => voice.beats)) {
                    for (const text of (beat.text ?? "").split(/\r?\n/).filter(isCueLine)) {
                        const cue = parseCueText(text);
                        if (!cue) {
                            continue;
                        }
                        const named = cue.trackName ? names.findIndex((name) => name.replaceAll("·", "-").replace(/\s+/g, " ") === cue.trackName) : -1;
                        const target = named >= 0 ? named : isGuide || cue.trackName || text.includes(" · ") ? undefined : track.index;
                        found.push({ text: text.trim(), bar: bar.index, position: reduce({ num: Math.round(beat.displayStart), den: TICKS_PER_WHOLE }), track: target });
                    }
                }
            }
        }
    }
    return found;
}

/** Everything that has to stay the same when the cues are written, by name. */
function musicOf(score: model.Score, tracks: number): Map<string, string> {
    const music = new Map<string, string>();
    for (const bar of score.masterBars) {
        const { timeSignatureNumerator: num, timeSignatureDenominator: den, isRepeatStart, repeatCount, alternateEndings, isAnacrusis, tempoAutomations, section, directions } = bar;
        music.set(
            `bar ${bar.index + 1}: form, meter or tempo`,
            JSON.stringify([num, den, isRepeatStart, repeatCount, alternateEndings, isAnacrusis, tempoAutomations.map((tempo) => [tempo.ratioPosition, tempo.value]), section?.marker, section?.text, [
                ...directions ?? [],
            ]]),
        );
    }
    for (const track of score.tracks.slice(0, tracks)) {
        music.set(`${track.name}: instrument`, JSON.stringify([track.name, track.playbackInfo.program, track.staves.map((staff) => [staff.tuning, staff.capo, staff.isPercussion])]));
        for (const staff of track.staves) {
            for (const bar of staff.bars) {
                const beats = bar.voices.map((voice) =>
                    voice.isEmpty ? [] : voice.beats.map((beat) => [
                        beat.duration,
                        beat.dots,
                        beat.tupletNumerator,
                        beat.tupletDenominator,
                        beat.graceType,
                        beat.pickStroke,
                        beat.brushType,
                        beat.chordId ? beat.chord?.name : null,
                        (beat.text ?? "").split(/\r?\n/).filter((line) => line && !isCueLine(line)),
                        beat.notes.map((
                            note,
                        ) => [
                            note.string,
                            note.fret,
                            note.octave,
                            note.tone,
                            note.percussionArticulation,
                            note.isTieDestination,
                            note.isDead,
                            note.isGhost,
                            note.isHammerPullOrigin,
                            note.isPalmMute,
                            note.isLetRing,
                            note.slideOutType,
                            note.vibrato,
                            note.bendType,
                        ]),
                    ])
                );
                // A bar that was empty gets a rest to carry its text
                const isSilent = beats.every((voice) => voice.every((beat) => !(beat[9] as unknown[]).length && !(beat[8] as unknown[]).length));
                music.set(`${track.name}: bar ${bar.index + 1}${staff.index ? `, staff ${staff.index + 1}` : ""}`, isSilent ? "silent" : JSON.stringify(beats.filter((voice) => voice.length)));
            }
        }
    }
    return music;
}

export function compareMusic(before: model.Score, after: model.Score): string[] {
    const expected = musicOf(before, before.tracks.length);
    const actual = musicOf(after, before.tracks.length);
    return [...expected].filter(([name, value]) => actual.get(name) !== value).map(([name]) => name);
}

/** A Guitar Pro file with the cues, checked against the original. */
export function exportCues(bytes: Uint8Array, cues: Cue[], layout: CueLayout, settings: Settings): { bytes: Uint8Array<ArrayBuffer>; report: CueReport } {
    const load = (data: Uint8Array) => importer.ScoreLoader.loadScoreFromBytes(data, settings);
    const score = load(bytes);
    // A guide from an earlier export would repeat its cues
    const old = score.tracks.findIndex((track) =>
        track.name === GUIDE_TRACK && track.staves.every((staff) => staff.bars.every((bar) => bar.voices.every((voice) => voice.beats.every((beat) => !beat.notes.length))))
    );
    const isLast = old > 0 && old === score.tracks.length - 1;
    if (isLast) {
        score.tracks.pop();
    }
    for (const beat of score.tracks.flatMap((track) => track.staves.flatMap((staff) => staff.bars.flatMap((bar) => bar.voices.flatMap((voice) => voice.beats))))) {
        if (beat.text) {
            beat.text = beat.text.split(/\r?\n/).filter((line) => !isCueLine(line)).join("\n") || null;
        }
    }
    const report = writeCues(score, cues, layout, settings);
    const result = new exporter.Gp7Exporter().export(score, settings) as Uint8Array<ArrayBuffer>;
    const original = load(bytes);
    if (isLast) {
        original.tracks.pop();
    }
    return { bytes: result, report: { ...report, differences: compareMusic(original, load(result)) } };
}
