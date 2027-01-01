# Circle of fifths

[Issue #28](https://github.com/JorgeRuizDev/tabula/issues/28) · Design · [Index](README.md) · [Preview](previews/28.png) · [HTML](mocks.html#28)

References · #27 · src/shared/music/key-signature.ts.

## Goal

Explore keys from the player or as an offline theory reference.

## Workflow

Select a sector in the circle of fifths to inspect a major key or its relative minor. Show key signature, scale, diatonic triads and adjacent keys. Provide keyboard and touch navigation and an ordered text equivalent.

![Proposed layout for Circle of fifths](previews/28.png)

## Rules

Arrange twelve major keys by fifths with relative minors inside. Offer enharmonic spelling where appropriate. Distinguish the current written signature from the key under inspection. Follow written changes during playback and show Unknown when absent. Keep exploration independent of transport and editing.

## Acceptance checks

- Check all twelve pairs, sharp and flat spelling, enharmonic alternatives and naming settings.
- Inspect a different sector while playback crosses a signature change.
- Verify the written marker moves and the chosen sector remains selected.
- Test keyboard, narrow screens and offline use.

## Decision for review

Use natural minor for relative-minor triads. Decide whether to add harmonic and melodic minor later.
