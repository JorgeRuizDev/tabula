# Note names

[Issue #27](https://github.com/JorgeRuizDev/tabula/issues/27) · Design · [Index](README.md) · [Preview](previews/27.png) · [HTML](mocks.html#27)

References · #26, #28, #29 · src/shared/music/pitch.ts · src/app/settings.ts.

## Goal

Give musicians a persistent choice of letter names or fixed-do solfège.

## Workflow

Choose Note names in Settings. Update chord symbols, diagrams, tuning, tuner, pitch guides, key names, inspection and theory tools immediately. Accept the active convention in supported editor fields.

![Proposed layout for Note names](previews/27.png)

## Rules

Keep letters as the default. Parse musical tokens only, preserving accidentals, octave, quality, extensions and slash bass. Convert at display and input boundaries. Preserve canonical data, unrecognized symbols, lyrics, annotations and interchange formats. Keep naming independent of locale.

## Acceptance checks

- Verify C → Do, F♯ → Fa♯, B♭ → Si♭, E2 → Mi2, Am → Lam, Cmaj7 → Domaj7 and D/F♯ → Re/Fa♯.
- Round-trip editor entries and compare project exports and playback.
- Change songs and reload offline.

## Decision for review

Define the supported accidental spellings and handling of mixed naming in a single input.
