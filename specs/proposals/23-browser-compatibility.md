# Browser compatibility

[Issue #23](https://github.com/JorgeRuizDev/tabula/issues/23) · Validation · [Index](README.md)

References · N01, N04, N08, N10, N14 · phase 12 · #10, #33.

## Goal

Publish a compatibility matrix for real browser and device combinations.

## Workflow

Run the same checklist on Chromium, Firefox and WebKit automation and on physical Chrome, Firefox and Safari targets. Record exact versions, OS, input mode, installation status and evidence per cell.

## Rules

Exercise import, writing, loops, mixer, cues, audio and video sync. Check keyboard navigation, focus, labels, help, text entry, touch, 200% zoom and narrow screens. Test installed and ordinary web usage where available.

## Acceptance checks

- Prepare resources, close every window, disconnect and reopen.
- Play, save an edit, exhaust quota and recover.
- Verify real output and microphone denial and release.
- Mark each cell Pass, Fail, Unsupported or Untested.
- Attach reproducible steps to browser-specific failures.

## Decision for review

Choose the physical device matrix and minimum supported versions before scheduling the runs.
