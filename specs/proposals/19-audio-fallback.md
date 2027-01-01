# Audio fallback

[Issue #19](https://github.com/JorgeRuizDev/tabula/issues/19) · Design · [Index](README.md) · [Preview](previews/19.png) · [HTML](mocks.html#19)

References · MA01–MA08 · N03, N16, R66 · #16.

## Goal

Recover from hybrid engine failures at a known musical position.

## Workflow

Show the requested engine and actual route. On failure, switch to a prepared SoundFont path and identify the reason. Allow retry at a safe boundary. If neither route is ready, pause at the last confirmed position with a recovery action.

![Proposed layout for Audio fallback](previews/19.png)

## Rules

Assign each event to one generator. Invalidate old scheduled events, silence retired voices and rebuild from the last safe transport position with tempo, loop and mixer intact. Preserve cursor, cues and click on the shared clock. Record fallback causes and sustained-note limitations.

## Acceptance checks

- Inject missing resources, blocked or incompatible WASM, worker termination, overload and invalid samples.
- Check event IDs, output gaps, stuck voices and duplicate attacks across a loop.
- Restart and return to the requested engine.
- Record recovery time and audible approximations before broader rollout.

## Decision for review

Choose a maximum recovery gap and an overload threshold using large-score benchmark results.
