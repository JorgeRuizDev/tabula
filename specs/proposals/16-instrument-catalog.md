# Instrument catalog

[Issue #16](https://github.com/JorgeRuizDev/tabula/issues/16) · Design · [Index](README.md) · [Preview](previews/16.png) · [HTML](mocks.html#16)

References · R24, R67 · MA07 · 10b-matriz-instrumentos.md · #19.

## Goal

Hear the actual available preset before assigning an instrument.

## Workflow

From track settings, search General MIDI families and programs. Display requested program, effective preset and engine. Preview an isolated sound, stop it or commit the assignment.

![Proposed layout for Instrument catalog](previews/16.png)

## Rules

Include acoustic, clean and distorted electric guitars, bass, drums and piano. Use the same engine resolution as playback and an isolated preview voice. Stop on close or new selection. Expose mapped presets, missing samples and offline availability. Preserve imported program identity until an explicit edit.

## Acceptance checks

- Preview two instruments in succession and close the catalog while playing.
- Confirm no change to position, mix or other tracks.
- Test a missing model and an imported substitute.
- Assign a preset and reopen the project offline with the same requested program.

## Decision for review

Choose whether previews pause during rehearsal or use a separate volume control.
