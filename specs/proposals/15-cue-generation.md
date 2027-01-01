# Cue generation

[Issue #15](https://github.com/JorgeRuizDev/tabula/issues/15) · Design · [Index](README.md) · [Preview](previews/15.png) · [HTML](mocks.html#15)

References · R51–R53 · F23 · #6.

## Goal

Turn selected musical landmarks into editable rehearsal reminders.

## Workflow

In the cue editor, generate candidates from sections, marked cues, selected annotations, instrument changes and chosen route transitions. Review destination, track, pass, message, lead time, voice and click. Accept a selection or discard it.

![Proposed layout for Cue generation](previews/15.png)

## Rules

Use the current cue scheduler and GPC validation. Exclude ordinary lyrics and unselected text. Identify candidates by source anchor, track, pass and origin so repeated imports preserve edits. Show a visual reminder when timing or voice availability prevents reliable speech.

## Acceptance checks

- Import a section, ordinary text and a marked cue.
- Select one annotation, edit the message and generate twice.
- Confirm one cue per accepted origin and unchanged source text.
- Verify count-in, loop entry, repeat passes, speed changes, missed voice and restoration after GPC import.

## Decision for review

Decide whether rejected candidates stay dismissed after their source text changes.
