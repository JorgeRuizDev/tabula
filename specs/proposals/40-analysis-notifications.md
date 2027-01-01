# Analysis notifications

[Issue #40](https://github.com/JorgeRuizDev/tabula/issues/40) · Design · [Index](README.md) · [Preview](previews/40.png) · [HTML](mocks.html#40)

References · R76, R77 · ListenPanel.vue · #39.

## Goal

Announce the outcome of each analysis run once and retain the details in the relevant editor.

## Workflow

Show a short nonblocking notification after sync, pitch or a combined run. Include the number of marks or measured notes and the source or track. Keep an inline summary after dismissal. Offer Review when results are available. Example messages include “12 marks proposed · 2 passages to review”, “No new measurements”, “Analysis cancelled” and “Pitch analysis failed · Check audio sharing”.

![Proposed layout for Analysis notifications](previews/40.png)

## Rules

Track a terminal outcome per run in the shared pipeline. Distinguish success, review required, no new results, cancellation and failure. Combine phase summaries and retain completed work if a later phase fails. Waiting for part selection is an intermediate state. Use the existing notifications and accessible live announcements. Avoid focus changes and overlapping controls.

## Acceptance checks

- Exercise both editors, combined analysis, the part-selection pause, cancellation, failure and partial measurements.
- Assert one terminal announcement per run and none during input waits.
- Retry with a new run ID.
- Verify summary persistence after dismissal, mobile readability, playback and cursor stability.

## Decision for review

Choose the notification location after checking the active video, score and rehearsal controls on mobile.
