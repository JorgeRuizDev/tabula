import { hop, type Note, type Report } from "./pitch.ts";
import { Measurer } from "./pitch-measure.ts";
import { realign } from "../sync/realign.ts";
import { bestReport } from "./expression.ts";
import { EARLY_S } from "./pitch-track.ts";

/** Require 20 ms of separate pitches, not just window bleed at the attack. */
function separate(a: Report, b: Report, offset: number): boolean {
    let distinct = 0;
    let shared = 0;
    for (let time = Math.max(a.start, b.start); time < Math.min(a.end, b.end); time += hop) {
        const x = a.curve[Math.round((time - a.start) / hop)];
        const y = b.curve[Math.round((time - b.start) / hop)];
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        shared++;
        if (Math.abs(offset + x - y) > 65) distinct++;
    }
    return distinct >= 4 && distinct >= shared * 0.6;
}

const expressive = (n: Note) => !!(n.bend || n.vibrato || n.tremolo);

/** Each block owns its spectra. Adjacent blocks share context but only emit their own attacks. */
export async function measurePhrase(pcm: Float32Array[], rate: number, notes: Note[], groups: number[], tuning: number) {
    const engines = pcm.map((channel) => new Measurer(channel, rate));
    const duration = pcm[0].length / rate;
    const run = (list: Note[]) => engines[0].analyze(list, tuning).notes;
    const first = run(notes);
    const shifts = await realign(
        notes.map((note, i) => ({ note, group: groups[i], from: 0, to: duration })),
        async (list) => run(list.map((n) => ({ ...n, end: Math.min(n.end, n.start + 0.25) }))),
        first,
    );
    const moved = notes.map((n, i) => ({ ...n, start: n.start + shifts[i], end: n.end + shifts[i] }));
    const versions = engines.map((engine) => {
        const result = engine.analyze(moved, tuning, true);
        // Only the chosen curves are needed across channels. Keep one spectrum
        // at a time, even when the recording is stereo.
        engine.releaseFrames();
        return result;
    });
    const reports: Report[] = [];
    const channels: number[] = [];
    let channel = 0;
    for (const [i, note] of moved.entries()) {
        const choices = versions.map((row) => row.notes[i]);
        const best = bestReport(choices);
        const previous = choices[channel];
        // Keep the same stereo position across nearby notes unless another channel is clearly stronger.
        const adjacent = i > 0 && note.start - moved[i - 1].end < 0.35;
        const chosen = adjacent && !previous.flags.includes("unreliable") && previous.confidence + 0.1 >= best.confidence ? previous : best;
        channel = choices.indexOf(chosen);
        channels.push(channel);
        reports.push(chosen);
    }
    // Resolve tails first. Clipping can change the evidence for a chord.
    const chords: [number, number][] = [];
    for (let i = 0; i < reports.length; i++) {
        let a = reports[i];
        if (a.flags.includes("unreliable")) continue;
        for (let j = i + 1; j < reports.length && moved[j].start < a.end + EARLY_S; j++) {
            const b = reports[j];
            if (b.flags.includes("unreliable") || Math.min(a.end, b.end) <= Math.max(a.start, b.start)) continue;
            const sameString = notes[i].string !== undefined && notes[i].string === notes[j].string;
            const simultaneous = notes[i].start === notes[j].start;
            const offset = (notes[i].midi - notes[j].midi) * 100;
            if (!sameString && separate(a, b, offset)) continue;
            if (simultaneous) {
                chords.push([i, j]);
                continue;
            }
            if (b.start - a.start >= 0.06 && b.start > moved[i].start) {
                // A re-attack ends the preceding sound. Measure again up to that
                // boundary so the curve, bend and release cannot include the next note.
                const c = channels[i];
                const clipped = engines[c].analyze([{ ...moved[i], end: b.start }], versions[c].tuning).notes[0];
                clipped.startUncertain = a.startUncertain || clipped.flags.includes("noAttack");
                clipped.endUncertain = b.startUncertain || clipped.flags.includes("jumps");
                a = reports[i] = clipped;
                if (a.flags.includes("unreliable")) break;
                continue;
            }
            a.endUncertain = true;
            b.startUncertain = true;
            const weaker = b.flags.includes("noAttack") || a.confidence >= b.confidence ? b : a;
            weaker.confidence = Math.min(weaker.confidence, 0.55);
        }
    }
    for (const [i, j] of chords) {
        const a = reports[i], b = reports[j];
        if (a.flags.includes("unreliable") || b.flags.includes("unreliable")) continue;
        const unison = notes[i].midi === notes[j].midi;
        if (unison) a.sharedPitch = b.sharedPitch = true;
        else a.endUncertain = b.startUncertain = true;
        // One observation. Keep the gesture when both readings are comparably
        // clear, regardless of which string happens to come first in the tab.
        const preferGesture = unison && expressive(notes[i]) !== expressive(notes[j]) && Math.abs(a.confidence - b.confidence) <= 0.1;
        const keepFirst = preferGesture ? expressive(notes[i]) : a.confidence >= b.confidence;
        const duplicate = keepFirst ? b : a;
        duplicate.confidence = Math.min(duplicate.confidence, 0.55);
    }
    return { reports, shifts };
}
