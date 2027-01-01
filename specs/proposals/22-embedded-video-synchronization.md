# Embedded video synchronization

[Issue #22](https://github.com/JorgeRuizDev/tabula/issues/22) · Validation · [Index](README.md)

References · R54–R56, N12, N13 · CA-N12 · #39.

## Goal

Validate synchronization and guided practice with a real, authorized embedded video.

## Workflow

Use a visible official player and independently timed pulse sheet for fixture V. Compare externally observed video pulses and local clicks. Record actual runs separately from simulated tests.

## Rules

Check manual and assisted mapping, confirmed anchors, tempo changes, seeking, pause, loops, rejected speeds and unavailable video. Exercise count-in, cues and feedback together. Keep analysis local and use no stream download or export.

## Acceptance checks

- Measure at least 200 stable pulses.
- Report p95 absolute error ≤60 ms.
- Introduce a 250 ms jump.
- Above 100 ms estimated error, verify that click and temporal evaluation pause until alignment recovers.
- Record suspended intervals, recovery time and false evaluations.
- Check eight preparation clicks per turn in CA-R56.

## Decision for review

Choose an authorized video and document the independent reference and jump injection method.
