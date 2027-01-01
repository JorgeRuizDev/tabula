# Learning progress

[Issue #8](https://github.com/JorgeRuizDev/tabula/issues/8) · Design · [Index](README.md) · [Preview](previews/8.png) · [HTML](mocks.html#8)

References · R21 · CA-R21 · Q16 · #6, #34.

## Goal

Mark what has been learned and jump to the next passage for the current instrument.

## Workflow

Select a bar, range or section and choose Practising, Learned or Reset. Show learned bars over applicable bars in the player and library. Next pending seeks to the first unfinished bar after the cursor, with an explicit end state.

![Proposed layout for Learning progress](previews/8.png)

## Rules

Store explicit marks by song, stable track and written bar. Count repeated bars once and omit silent bars and excluded tracks. Aggregate the same units across the chosen practice scope. Map route marks to source bars. After an edit, retain unaffected marks and flag changed or ambiguously mapped bars for review. Persist locally and include compatible project and account transfers.

## Acceptance checks

- Mark guitar 1–2 learned and jump to 3.
- Switch to bass and verify independent progress.
- Edit guitar 2, insert a bar before 1 and verify that only the affected mark needs review.
- Reset a range, reload offline and check totals after export and import.

## Decision for review

Decide whether to wrap to the start when unfinished bars remain before the cursor.
