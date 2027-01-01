# Reference performance

[Issue #9](https://github.com/JorgeRuizDev/tabula/issues/9) · Design · [Index](README.md) · [Preview](previews/9.png) · [HTML](mocks.html#9)

References · R46, R47, R56 · pitch-v2.md · #39.

## Goal

Compare live playing against a written target and an authorized local recording.

## Workflow

Select a recording, identify an isolated part or mix, review suggested anchors and correct uncertain matches. Choose Score or Reference performance. Show both signed deviations where reliable and identify which guide determines the verdict.

![Proposed layout for Reference performance](previews/9.png)

## Rules

Align attacks and expressive curves to score positions using the existing analysis. Persist corrected anchors per source and revision. Evaluate timing, pitch, duration, bends and vibrato only for supported matches. Mark ambiguous unisons and polyphony as uncertain. Suspend evaluation during seeking, count-in, stalls and loop transitions. Keep analysis local.

## Acceptance checks

- With a written attack at zero, a reference at +60 ms and a player at +80 ms, show +80 and +20 ms.
- At 40 ms tolerance only the reference verdict passes.
- Check isolated reference error against the 20 ms target in CA-R46.
- Correct an inserted bar, reload, then remove the reference and verify score-only feedback.
- Report coverage with accuracy.

## Decision for review

Use an explicit unavailable state for unmatched reference events. Decide whether to offer a manual switch to the score for those passages.
