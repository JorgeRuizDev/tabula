# Revision comparison

[Issue #34](https://github.com/JorgeRuizDev/tabula/issues/34) · Extension and validation · [Index](README.md) · [Preview](previews/34.png) · [HTML](mocks.html#34)

References · R37, R38, R71 · 06b-historico-archivos.md §10 · #2.

## Goal

Compare two revisions before restoring a song and finish the outstanding file-history checks.

## Workflow

In File history, select two entries and choose Compare. Filter by track, bar or change type. Inspect before and after values and alternate listening at a shared anchor. Restore through the existing confirmation as a new entry.

![Proposed layout for Revision comparison](previews/34.png)

## Rules

Match stable track and bar IDs first. Use ordered musical content to align insertions and deletions when IDs are missing. Flag ambiguous repeated bars. Compare notes, tracks, cues, patterns, sync marks, mix, metadata and settings. Mark missing historical fields as unavailable. Group rapid changes within one editing session into a settings revision that references the existing score blob. Preserve branches and flush pending edits before compare, sync or restore. Keep file replacement history distinct from settings edits so the existing CA-R71.3 file-entry count stays valid.

## Acceptance checks

- Run CA-R38 with a changed bass note and an inserted bar.
- Confirm later unchanged bars remain aligned.
- Verify CA-R71.2 cue and pattern restoration, CA-R71.4 interrupted quota failure, CA-R71.6 two independently restorable branches, CA-R71.7 legacy sync, CA-R71.9 trash, restore and purge, and CA-R71.10 IndexedDB v2 upgrade.
- Exercise Firefox and WebKit and migration 0002 on a disposable Supabase project.

## Decision for review

Propose grouping successive edits to the same setting within two seconds. Confirm the retention policy and how to distinguish settings revisions from file replacements.
