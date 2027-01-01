# Large-score performance

[Issue #24](https://github.com/JorgeRuizDev/tabula/issues/24) · Validation · [Index](README.md)

References · N03, N15, N16 · CA-N16 · rendimiento.md · MA05, MA08 · #19.

## Goal

Establish reproducible performance limits for large arrangements.

## Workflow

Generate a synthetic 16-track, 500-bar fixture at 120 BPM. Record reference hardware, CPU, browser, sample rate, build and engine. Compare SoundFont and hybrid routes using identical inputs.

## Rules

Measure cold load, first playable note, sustained playback, seeking, loops, track switching, mixer response, memory and CPU separately. Run ten minutes with 200 level changes, focus changes and scrolling. Count output gaps separately from input loss. Check clipping, headroom, invalid samples and recovery under resource pressure.

## Acceptance checks

- Report p95 input-to-visible mixer response ≤50 ms with zero detected output gaps or transport restarts.
- Check library and player bundle budgets independently and confirm lazy loading.
- Publish scripts, raw measurements, approximation notes and regression thresholds.

## Decision for review

Specify reference hardware and repeat count before setting baselines.
