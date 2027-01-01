# Compact video and technique labels

[Issue #37](https://github.com/JorgeRuizDev/tabula/issues/37) · Feature portion · [Index](README.md) · [Preview](previews/37.png) · [HTML](mocks.html#37)

References · R07, R09, R30, R68, N04, N08, N13 · #5, #12.

## Goal

Add compact video controls and essential technique details to Beginner practice.

## Workflow

Offer Compact and Pause and hide next to the official player. Restore the full view in one action. Place concise technique labels by the corresponding note in Beginner and reveal details on demand.

![Proposed layout for Compact video and technique labels](previews/37.png)

## Rules

Reserve unobstructed space for the visible player during playback. If a valid compact size cannot fit, offer pause and hide or another source. Preserve the cursor, loop and sync map. Show supported bend direction and target, slides, hammer-ons, pull-offs and vibrato only from authored data. Keep dense labels readable and accessible.

## Acceptance checks

- Try narrow portrait and landscape with toolbar and guides open.
- Pause, hide, restore and check position and alignment.
- Test technique association across strings, frets, track changes and scaling.
- Check a dense chord and a note with no techniques.

## Decision for review

Confirm compact placement against the actual embed and the minimum usable score height. Track the Space focus and lyric alignment defects separately from this proposal.
