# Chords and lyrics

[Issue #12](https://github.com/JorgeRuizDev/tabula/issues/12) · Design · [Index](README.md) · [Preview](previews/12.png) · [HTML](mocks.html#12)

References · R09 · CA-R09 · Q15 · #13, #37.

## Goal

Rehearse accompaniment from chord changes, section labels and available lyrics in one view.

## Workflow

Switch from Tab to Chords & lyrics. Toggle diagrams, auto-scroll and simplified symbols. Select a chord to inspect fingerings. Pause scrolling independently and return to the current beat.

![Proposed layout for Chords and lyrics](previews/12.png)

## Rules

Use the score clock and existing lyric alignment, chord popovers and strumming guide. Place timed syllables at their authored beats, including a separate vocal track. Display untimed text separately. Show missing chords or unavailable shapes explicitly. Simplification is reversible and affects only the practice display.

## Acceptance checks

- Play a section with two changes per bar and a separate vocal line.
- Seek, change speed, repeat, switch sources and return to Tab at the same position.
- Verify an untimed lyric, absent chords and an incompatible diagram.
- Reopen offline and restore the original symbols.

## Decision for review

Start by reducing supported extensions to their underlying triads. Keep suspensions and slash basses when simplification would misrepresent them.
