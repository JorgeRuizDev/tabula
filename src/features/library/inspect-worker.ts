import { importer, midi, Settings } from "@coderline/alphatab";
import { createBlank } from "./blank.ts";
import { exportCues, readCues } from "../cues/cue-score.ts";
import { barSignatures } from "../player/score-change.ts";
import { catalogScore, instrument, scoreWarnings, validateScore } from "./score-view.ts";

self.onmessage = ({ data }) => {
    try {
        const settings = new Settings();
        if (data.cmd === "tabula.create") {
            self.postMessage({ bytes: createBlank(data.blank, settings) });
            return;
        }
        if (data.cmd === "tabula.exportCues") {
            const result = exportCues(data.bytes, data.cues, data.layout, settings);
            self.postMessage(result, { transfer: [result.bytes.buffer] });
            return;
        }
        const score = importer.ScoreLoader.loadScoreFromBytes(data.bytes, settings);
        const bars = score.masterBars;
        const counts = validateScore(score);
        const instruments = score.tracks.map(instrument);
        const warnings = scoreWarnings(score);
        const generator = new midi.MidiFileGenerator(score, settings, new midi.AlphaSynthMidiFileHandler(new midi.MidiFile()));
        generator.generate();
        const route = generator.tickLookup.masterBars;
        const changes = bars.flatMap((bar, i) => {
            const meter = bar.timeSignatureNumerator + "/" + bar.timeSignatureDenominator;
            const previous = bars[i - 1];
            const changed = !previous || previous.timeSignatureNumerator !== bar.timeSignatureNumerator ||
                previous.timeSignatureDenominator !== bar.timeSignatureDenominator;
            const label = [
                changed ? meter : "",
                ...bar.tempoAutomations.map((t) => t.value + " BPM"),
                bar.section?.text,
                bar.isRepeatStart ? "repeat start" : "",
                bar.isRepeatEnd ? "×" + bar.repeatCount : "",
                bar.alternateEndings ? "ending mask " + bar.alternateEndings : "",
            ].filter(Boolean).join(" ");
            return label ? [(i + 1) + " · " + label] : [];
        });
        self.postMessage({
            title: score.title,
            artist: score.artist,
            bars: bars.length,
            played: route.length,
            instruments,
            counts,
            changes,
            warnings,
            ...catalogScore(score),
            signatures: barSignatures(score),
            cues: readCues(score),
        });
    } catch (error) {
        self.postMessage({ error: "Cannot read score. " + String(error) });
    }
};
