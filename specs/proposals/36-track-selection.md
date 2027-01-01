# Track selection

[Issue #36](https://github.com/JorgeRuizDev/tabula/issues/36) · Design · [Index](README.md) · [Preview](previews/36.png) · [HTML](mocks.html#36)

References · R18, R19, R68, N04, N08 · TrackMixer.vue · #6.

## Goal

Make the selected part clear without taking space from the score.

## Workflow

Use a compact persistent track label in the existing player header. In Tracks and mix, show name and instrument above a separate control row when space is tight. Show Focus, Shown and mixer states independently. Offer full names on focus and touch.

![Proposed layout for Track selection](previews/36.png)

## Rules

Allow two lines for long names with an accessible full-name disclosure. Retain the default-track action, parallel selection, volume, pan, mute and solo. Use text and pressed states alongside color. Identify the reported oversized element in a live desktop and mobile session before removing ordinary selection feedback. Keep warnings visible.

## Acceptance checks

- Switch between similarly named tracks at narrow width and 200% zoom.
- Verify focus, touch targets, accessible labels and no clipping or layout shift.
- Show two tracks with one muted and change focus without changing cursor or mix.
- Exercise default track, solo, pan and volume.

## Decision for review

Compare a persistent label in the existing header with a label inside the track selector if the header is already full.
