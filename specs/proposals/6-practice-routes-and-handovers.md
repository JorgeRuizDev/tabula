# Practice routes and handovers

[Issue #6](https://github.com/JorgeRuizDev/tabula/issues/6) · Verify existing work · [Index](README.md) · [Preview](previews/6.png) · [HTML](mocks.html#6)

References · R19, R20 · F10 · #8, #15 · src/features/route.

## Goal

Complete verification of the existing named routes and define safe finer-grained handovers.

## Workflow

In Tracks and mix, select two or more eligible parts, assign bars or shared beats and preview the continuous staff. Show the active part and next handover. Suggest from rests previews changes with ambiguous bars marked. Accept, edit or reject. Switch back to single or parallel tracks at the same position.

![Proposed layout for Practice routes and handovers](previews/6.png)

## Rules

Keep manual ranges authoritative. Count sustained ties as sounding. Retain the current part through shared rests and prefer coherent phrases and section boundaries. Resolve overlaps by explicit priority. Use instrument metadata and user labels. Keep the route silent and preserve the backing mix. Use the active source for pitch and tuning. Validate stable track and range references on load and flag stale ranges after edits. Preserve routes, priorities and display settings in versioned GPC, copies, sync and history.

## Acceptance checks

- Run CA-R19 and CA-R20 with an authorized multi-part song.
- Verify by ear that a muted visible part stays silent and an audible hidden part remains audible.
- Seek, change speed and cross a handover during count-in, repeat and external playback.
- Round-trip a manual override and test invalid metadata.
- Try a handover through a tied chord or incompatible tunings and require an explanation.

## Decision for review

Gate note-level changes on compatible string counts, tuning, voices and complete chord boundaries. Allow a short fill only when both sides can be rendered without splitting a tie or inventing a voicing. Resolve the guitar-only eligibility in the original story against the guitar-to-bass scenario in CA-R20 before broadening instrument support.
