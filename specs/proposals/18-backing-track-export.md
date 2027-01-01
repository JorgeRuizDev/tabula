# Backing track export

[Issue #18](https://github.com/JorgeRuizDev/tabula/issues/18) · Design · [Index](README.md) · [Preview](previews/18.png) · [HTML](mocks.html#18)

References · R43, R57, R58, R64, N13 · CA-R43 · #19.

## Goal

Render an authorized synthesized backing mix for offline practice outside Tabula.

## Workflow

Select WAV or MP3, whole arrangement, selection or loop. Choose repeat handling, count-in, click and cues. Review the engine and any unavailable effects, then render with progress and Cancel.

![Proposed layout for Backing track export](previews/18.png)

## Rules

Snapshot the selected engine, programs, tempo, mixer gains, pan, mute, solo and supported effects. Bound memory by rendering blocks locally. Validate codec and resources before starting. Exclude external media and microphone input. Discard incomplete output on error or cancellation.

## Acceptance checks

- Render fixture A at 100% with muted bass and no input.
- Decode both outputs, check 12 seconds after codec padding and verify no bass contribution.
- Check stereo placement, repeat count and optional cues.
- Force missing resources, memory pressure and cancellation.
- Verify unchanged playback settings.

## Decision for review

Choose the MP3 encoder and supported rates after checking offline bundle size.
