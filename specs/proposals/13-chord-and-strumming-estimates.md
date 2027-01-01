# Chord and strumming estimates

[Issue #13](https://github.com/JorgeRuizDev/tabula/issues/13) · Design · [Index](README.md) · [Preview](previews/13.png) · [HTML](mocks.html#13)

References · R09, R10, R69, R70 · CA-R10 · #12, #27, #37.

## Goal

Offer a reviewable harmonic progression and playable practice patterns even when a tab has no chord labels.

## Workflow

Choose a selection, section or whole score and select harmony and bass tracks. Review suggestions on the beat grid. In Beginner, enable estimates for immediate practice. Edit, accept or reject a chord and its pattern independently. Preview a batch before writing annotations.

![Proposed layout for Chord and strumming estimates](previews/13.png)

## Rules

Reuse detectChord in src/features/writer/chords.ts. Build pitch classes from sounding notes, voices, tuning, capo and transposition. Ignore percussion and allow melody exclusion. Group simultaneous attacks and arpeggios within a beat or a bounded harmonic segment. Split at rests, explicit changes and meter boundaries. Rank supported triads, sevenths, suspensions and inversions. Show alternatives or Unknown for incomplete evidence. Preserve authored labels. Prioritize user patterns, then written strokes, then editable suggestions. Respect subdivisions, rests, repeats and tempo. Label inferred directions. Save practice overrides separately from score edits.

## Acceptance checks

- With one written chord and two unlabeled groups, accept one and reject one.
- Undo in one action.
- Test arpeggios, inversions, ambiguous bass, single notes, rests, two changes in 6/8 and alternate tunings.
- Verify the guide follows loop and speed changes.
- Compare score hashes before and after opening Beginner.
- Reload the practice pattern offline.

## Decision for review

Use explicit opt-in for the first estimate. Decide whether to remember it per song or globally.
