# Score export and printing

[Issue #17](https://github.com/JorgeRuizDev/tabula/issues/17) · Design · [Index](README.md) · [Preview](previews/17.png) · [HTML](mocks.html#17)

References · R42 · F19 · #7, #18.

## Goal

Export selected score material for another notation tool, sequencer or printer.

## Workflow

Choose MusicXML, Standard MIDI File or Print. Select tracks and an applicable range. Preview notation and pages for printing. Review format-specific omissions before confirming.

![Proposed layout for Score export and printing](previews/17.png)

## Rules

Preserve supported pitch, attack, tempo and meter. Retain written form in MusicXML and expand repeats in MIDI playback order. Report approximations for lyrics, effects, tablature techniques and unsupported notation. Keep a bar together on a printed page where possible and flag oversized systems. Export from a snapshot.

## Acceptance checks

- Use an authorized multi-track fixture with chords, repeats and meter and tempo changes.
- Open each file in an independent reader and compare events.
- Inspect selected print pages for clipping.
- Cancel and simulate a writer failure, then verify the source and open editor state.

## Decision for review

Decide whether partial exports retain original bar numbering and how to represent a range starting inside a repeat.
