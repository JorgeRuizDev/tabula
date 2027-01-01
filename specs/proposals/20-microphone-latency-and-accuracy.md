# Microphone latency and accuracy

[Issue #20](https://github.com/JorgeRuizDev/tabula/issues/20) · Validation · [Index](README.md)

References · R44, R48, N09–N11 · CA-N09–N11 · pitch-v2.md.

## Goal

Measure the time from a physical attack to visible feedback and identify missed or false matches.

## Workflow

Record instrument, register, browser, interface, channel, sample rate, headphones and calibration. Use a shared external clock for the reference attack and screen. Run guitar and bass separately.

## Rules

Collect at least 200 attacks for latency. For matching, use 200 labeled isolated attacks of at least 250 ms in 82–440 Hz and 100 negatives including silence, click, cue voice and accompaniment. Report bass below 82 Hz separately. Control for computer output returning through the interface. Keep capture local and retain only measurements.

## Acceptance checks

- Report p95 attack ≤80 ms and stable pitch ≤150 ms, at least 190 correct matches and at most two false hits on negatives.
- Include misses, coverage, timing and pitch errors by register.
- Exercise calibration, input selection, denied permission, disconnection, change and release.
- Verify no raw capture is stored or transmitted.

## Decision for review

Select the physical devices and independent timing instrument before collecting samples.
