# Pitch measurement in the editor

[Issue #39](https://github.com/JorgeRuizDev/tabula/issues/39) · Design · [Index](README.md) · [Preview](previews/39.png) · [HTML](mocks.html#39)

References · R76, R77, N13 · pitch-v2.md · PitchEditor.vue · ListenPanel.vue · #40.

## Goal

Measure the selected performance directly from Pitch. The current empty state directs musicians to Listen elsewhere.

## Workflow

Show Measure pitch in empty and populated views. Display track, source and scope. Offer selection, bars, loop or whole track. When alignment is missing, open sync preparation and return to the same context. Show progress, Stop, Retry and the resulting curves in Pitch.

![Proposed layout for Pitch measurement in the editor](previews/39.png)

## Rules

Reuse the shared measurement pipeline. Capture revision, source, track, pass and range at start. Stage results and verify that identity before saving. Preserve manual corrections by default. Require explicit range replacement and show its extent. Keep unrelated results and restore the position after analysis. For YouTube, use a visible official player and explicit local tab-audio sharing. Handle missing permission, unavailable video and uncertain results.

## Acceptance checks

- Start from empty Pitch with a synchronized simulated video.
- Measure selected bars, inspect bends and vibrato and reopen the saved data.
- Repeat for local media and an authorized real video.
- Cancel, deny sharing, invalidate sync and change source mid-run.
- Remeasure a range containing a corrected note and verify the replacement decision.

## Decision for review

Choose how to present a partial result when a previously measured note has no new reliable measurement. Prefer retaining its prior curve with a review flag.
