import { exporter, importer, model, Settings } from "@coderline/alphatab";
import { inspectScore } from "../import-tab.ts";
import type { ReviewedScore, ReviewRequest } from "./review.ts";

/** Changes are applied only to the private score used by the preview. */
export class ScoreDraft {
    readonly settings = new Settings();
    readonly score: model.Score;
    private readonly changes = new Map<object, string | number>();
    private readonly firstTempo: model.Automation | undefined;
    private readonly initialBpm: number;

    constructor(private readonly request: ReviewRequest, bytes: Uint8Array) {
        this.score = importer.ScoreLoader.loadScoreFromBytes(bytes, this.settings);
        this.firstTempo = this.score.masterBars[0].tempoAutomations.find((t) => t.ratioPosition === 0);
        this.initialBpm = this.score.tempo;
    }

    get edited() {
        return this.changes.size > 0;
    }

    private record(target: object, original: string | number, value: string | number) {
        if (!this.changes.has(target)) this.changes.set(target, original);
        if (this.changes.get(target) === value) this.changes.delete(target);
    }

    rename(track: model.Track, name: string) {
        this.record(track, track.name, name);
        track.name = name;
    }

    setTempo(bpm: number) {
        const tempos = this.score.masterBars[0].tempoAutomations;
        this.record(tempos, this.initialBpm, bpm);
        if (this.firstTempo) this.firstTempo.value = bpm;
        else {
            const added = tempos.find((t) => t.ratioPosition === 0);
            if (added) tempos.splice(tempos.indexOf(added), 1);
            if (bpm !== this.initialBpm) tempos.unshift(model.Automation.buildTempoAutomation(false, 0, bpm, 2, true));
        }
    }

    setFret(note: model.Note, fret: number) {
        this.record(note, note.fret, fret);
        note.fret = fret;
    }

    async save(title: string, artist: string): Promise<ReviewedScore> {
        const { inspection, file } = this.request;
        if (!this.edited && title === this.request.title && artist === this.request.artist) {
            return { ...inspection, title, artist, file };
        }
        if (title !== this.request.title) this.score.title = title;
        if (artist !== this.request.artist) this.score.artist = artist;
        const bytes = new exporter.Gp7Exporter().export(this.score, this.settings);
        const copy = new File([new Uint8Array(bytes)], file.name.replace(/\.[^.]+$/, ".gp"));
        // Validate the actual file that will be stored, including the expanded playback route.
        const checked = await inspectScore(copy);
        if (
            checked.bars !== inspection.bars || checked.played !== inspection.played ||
            checked.counts.length !== inspection.counts.length || checked.counts.some((count, i) => count !== inspection.counts[i])
        ) {
            throw new Error("The edited copy changed the structure of the score. Review your edits or reset them.");
        }
        return { ...checked, title, artist, file: copy };
    }
}

/** A linked note may change the pitch of another note. Keep those passages intact. */
export function canEditFret(note: model.Note) {
    return note.isStringed && !note.isDead && !note.isTieOrigin && !note.isTieDestination &&
        !note.isHammerPullOrigin && !note.isHammerPullDestination && !note.slideInType && !note.slideOutType &&
        !note.hasBend && !note.isHarmonic;
}
