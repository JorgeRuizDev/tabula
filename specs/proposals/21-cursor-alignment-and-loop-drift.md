# Cursor alignment and loop drift

[Issue #21](https://github.com/JorgeRuizDev/tabula/issues/21) · Validation · [Index](README.md)

References · N03, R13, R74 · CA-N03, CA-R74 · #5.

## Goal

Measure cursor alignment and loop drift against actual audio output.

## Workflow

Calibrate a shared reference for screen and audio. Record the browser, output device, sample rate and latency. Measure stable synth and supported local media separately.

## Rules

Use a known fixture with note-level boundaries. Run bar 2 of A at 120 BPM in 4/4 for 100 loops without input. Measure from the first onset to the onset after the hundredth turn. Save raw timestamps and gaps.

## Acceptance checks

- Report p95 absolute cursor-to-attack error ≤50 ms and total time 200 s within 20 ms.
- Give first and last intervals.
- Repeat with ties, sustained notes, seek, resume, speed changes, animated cursor, count-in, click and cues.
- Check boundary events for omission or duplication.

## Decision for review

Choose a capture method with enough temporal resolution to distinguish a 20 ms drift.
