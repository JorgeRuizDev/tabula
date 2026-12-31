import type { AlphaTabApi, model } from "@coderline/alphatab";
import { programName } from "./formats.ts";
import type { CatalogTrack, Entry } from "./catalog.ts";

export const techniques = [
    ["Dead note", "Percussive attack"],
    ["Ghost note", "Reduced velocity"],
    ["Hammer-on / pull-off", "Approximation with a softer attack"],
    ["Slide", "Pitch transition where supported"],
    ["Bend", "Pitch bend"],
    ["Vibrato", "Pitch modulation"],
    ["Palm mute", "Shortened sustain"],
    ["Let ring", "Extended sustain"],
    ["Fingering", "Notation only"],
    ["Text and chord names", "Notation only"],
];

export function validateScore(score: model.Score) {
    const bars = score.masterBars.length;
    if (!bars || !score.tracks.length || bars > 10000 || score.tracks.length > 64) {
        throw new Error("Missing tracks or bars, or score exceeds 64 tracks / 10,000 bars");
    }
    const problems = routeProblems(score);
    if (problems.length) throw new Error(problems.join("\n"));
    let beats = 0;
    let notes = 0;
    const counts = score.tracks.map((track) => {
        const start = notes;
        if (!track.staves.length) throw new Error("Track has no staves");
        for (const staff of track.staves) {
            if (staff.bars.length !== bars) throw new Error("Incomplete track");
            for (const bar of staff.bars) {
                for (const voice of bar.voices) {
                    beats += voice.beats.length;
                    for (const beat of voice.beats) notes += beat.notes.length;
                }
            }
        }
        return notes - start;
    });
    if (notes > 500000 || beats > 500000) throw new Error("Too many notes or beats");
    return counts;
}

/** What the library needs to find the score without opening it. */
export function catalogScore(score: model.Score) {
    const tracks = score.tracks.map((track, index): CatalogTrack => {
        const isPercussion = track.staves.some((staff) => staff.isPercussion);
        return {
            index,
            name: track.name.slice(0, 512),
            program: track.playbackInfo.program,
            isPercussion,
            tuning: isPercussion ? [] : [...track.staves[0].tuning],
        };
    });
    const beats = score.tracks.flatMap((track) => track.staves.flatMap((staff) => staff.bars.flatMap((bar) => bar.voices.flatMap((voice) => voice.beats))));
    const chordsOnly = beats.some((beat) => beat.chordId) && beats.every((beat) => !beat.notes.length);
    const content: Entry["content"] = chordsOnly ? "chords" : tracks.some((track) => track.tuning.length) ? "tab" : "score";
    return { tracks, content };
}

export function routeProblems(score: model.Score) {
    const problems: string[] = [];
    const targets = new Set(score.masterBars.flatMap((bar) => [...(bar.directions ?? [])]));
    // alphaTab Direction values for Fine, Segno, Double Segno, Coda and Double Coda.
    const required: Record<number, number[]> = {
        6: [3],
        7: [4],
        8: [0],
        9: [1],
        10: [1, 3],
        11: [1, 4],
        12: [1, 0],
        13: [2],
        14: [2, 3],
        15: [2, 4],
        16: [2, 0],
        17: [3],
        18: [4],
    };
    for (const bar of score.masterBars) {
        if (bar.isRepeatStart && !bar.repeatGroup.isClosed) problems.push("Unclosed repeat at bar " + (bar.index + 1));
        if (bar.repeatCount > 32) problems.push("Too many repeat passes at bar " + (bar.index + 1));
        for (const direction of bar.directions ?? []) {
            if (required[direction]?.some((target) => !targets.has(target))) {
                problems.push("Missing jump target at bar " + (bar.index + 1));
            }
        }
    }
    return problems;
}

export function scoreWarnings(score: model.Score) {
    const warnings = new Set<string>();
    for (const bar of score.masterBars) {
        if (bar.isRepeatEnd && !bar.repeatGroup.isOpened) warnings.add("Implicit repeat from the beginning at bar " + (bar.index + 1));
        if (bar.directions?.size) warnings.add("Navigation marks present. Check the playback route.");
    }
    for (const track of score.tracks) {
        if (track.playbackInfo.bank) warnings.add(track.name + ": custom sound bank replaced by Sonivox");
        for (const staff of track.staves) {
            for (const bar of staff.bars) {
                for (const voice of bar.voices) {
                    for (const beat of voice.beats) {
                        if (beat.text || beat.chordId) warnings.add("Text and chord names are visual only");
                        for (const note of beat.notes) {
                            if (note.isHammerPullOrigin && !note.hammerPullDestination) {
                                warnings.add(track.name + ": hammer-on / pull-off without destination at bar " + (bar.index + 1));
                            }
                            if (note.isLetRing) warnings.add("Let ring uses synthesized sustain");
                            if (note.isHammerPullOrigin) warnings.add("Hammer-on / pull-off uses an approximate attack");
                            if (note.isGhost || note.isDead || note.isPalmMute) warnings.add("Muted and ghost notes use synthesized attacks");
                            if (note.hasBend || note.vibrato || note.slideOutType || note.slideInType) warnings.add("Pitch effects depend on the sampled instrument");
                        }
                    }
                }
            }
        }
    }
    return [...warnings];
}

export function instrument(track: model.Track) {
    if (track.staves.some((staff) => staff.isPercussion)) return "Drums";
    const program = track.playbackInfo.program;
    return programName(program);
}

const drumNames = [
    "Kick",
    "Kick",
    "Side stick",
    "Snare",
    "Hand clap",
    "Snare",
    "Low floor tom",
    "Closed hi-hat",
    "High floor tom",
    "Pedal hi-hat",
    "Low tom",
    "Open hi-hat",
    "Low mid tom",
    "High mid tom",
    "Crash",
    "High tom",
    "Ride",
    "China",
    "Ride bell",
    "Tambourine",
    "Splash",
    "Cowbell",
    "Crash",
    "Vibraslap",
    "Ride",
    "High bongo",
    "Low bongo",
    "Mute conga",
    "High conga",
    "Low conga",
];

export function drumLegend(track: model.Track) {
    const hits = new Map<number, string>();
    for (const staff of track.staves) {
        if (!staff.isPercussion) continue;
        for (const bar of staff.bars) {
            for (const voice of bar.voices) {
                for (const beat of voice.beats) {
                    for (const note of beat.notes) {
                        const id = note.percussionArticulation;
                        const articulation = track.percussionArticulations[id];
                        const key = articulation?.outputMidiNumber ?? id;
                        const name = drumNames[key - 35] || articulation?.elementType || "Percussion";
                        hits.set(id, name + " · MIDI " + key + (articulation ? " · staff line " + articulation.staffLine : ""));
                    }
                }
            }
        }
    }
    return [...hits.values()];
}

/** alphaTab generates MIDI synchronously. Suppress jumps only while building the rehearsal timeline. */
export function loadLinearMidi(api: AlphaTabApi) {
    const bars = api.score!.masterBars;
    const groups = new Set(bars.map((bar) => bar.repeatGroup).filter((group) => group.isClosed));
    const directions = bars.map((bar) => bar.directions);
    try {
        for (const group of groups) group.isClosed = false;
        for (const bar of bars) bar.directions = null;
        api.loadMidiForScore();
    } finally {
        for (const group of groups) group.isClosed = true;
        bars.forEach((bar, i) => bar.directions = directions[i]);
    }
}
