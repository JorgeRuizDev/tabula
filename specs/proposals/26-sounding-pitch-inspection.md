# Sounding pitch inspection

[Issue #26](https://github.com/JorgeRuizDev/tabula/issues/26) · Design · [Index](README.md) · [Preview](previews/26.png) · [HTML](mocks.html#26)

References · R75 · #27 · src/shared/music/pitch.ts.

## Goal

Identify the sounding pitch of one note on a staff or tablature.

## Workflow

Hover a note to see pitch and octave. Offer the same detail through focused note inspection and touch. Keep the tooltip near the target and inside the viewport. Dismiss on Escape, leave or scroll.

![Proposed layout for Sounding pitch inspection](previews/26.png)

## Rules

Reuse note hit testing and the shared sounding-pitch calculation. Apply tuning, capo and supported transposition once. Distinguish nominal pitch from a bend target. Use the current naming convention. Give chord fingering popovers priority on chord symbols.

## Acceptance checks

- Inspect each note in a chord, an open string, alternate tuning, a capo and a transposed passage.
- Verify F♯3 and Fa♯3 for the same pitch.
- Exclude rests and unpitched percussion.
- Repeat under zoom and scrolling without moving the cursor, editing a loop or selecting notes.

## Decision for review

Choose a touch gesture after testing existing selection and long-press behavior.
