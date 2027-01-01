# Transposition and fingering

[Issue #14](https://github.com/JorgeRuizDev/tabula/issues/14) · Design · [Index](README.md) · [Preview](previews/14.png) · [HTML](mocks.html#14)

References · R17, R25 · CA-R17 · Q17 · #26.

## Goal

Practise in a different key and inspect playable positions before changing an arrangement.

## Workflow

Choose a semitone shift for synth playback. Optionally show transposed notation and preview fingering changes for a tuning and capo. Reset to the original or explicitly save an edit as a revision.

![Proposed layout for Transposition and fingering](previews/14.png)

## Rules

Apply the shift once to sounding pitches and leave percussion alone. Compute each candidate fret from target pitch minus effective open-string pitch. Reject unreachable frets, conflicting strings and incompatible technique spans. Prefer small position changes. Keep key, chords and diagrams consistent. Warn about an unshifted recording and offer synth. Persist practice choices separately.

## Acceptance checks

- Shift by two semitones, preview then reset.
- Lower the lowest open string beyond range and verify an unavailable position.
- Test bass, alternate tunings, capo, simultaneous notes, slides, percussion and external media.
- Check the original file and a saved revision independently.

## Decision for review

Limit the first release to full capo and validated string layouts. Define partial capo support separately.
