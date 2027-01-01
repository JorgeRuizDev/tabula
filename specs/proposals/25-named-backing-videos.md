# Named backing videos

[Issue #25](https://github.com/JorgeRuizDev/tabula/issues/25) · Verify existing work · [Index](README.md) · [Preview](previews/25.png) · [HTML](mocks.html#25)

References · N13 · src/features/library/videos.ts · #39.

## Goal

Verify the existing named-video implementation across projects and independent alignments.

## Workflow

Add a full performance and an instrumental backing track. Rename, select and remove entries individually. Show the title in selectors and identify legacy untitled entries by video ID.

![Proposed layout for Named backing videos](previews/25.png)

## Rules

Keep the video ID as identity and the title as display text. Scope alignment and measurements to the source. Activate only one external source at a time. Preserve the existing embedded player and migrate a single-video project on read.

## Acceptance checks

- Give each video different anchors, rename one and switch twice.
- Check the right map each time.
- Save, reopen and round-trip GPC.
- Remove the active entry and verify safe playback and the other entry’s alignment.
- Test duplicate titles, unsupported videos and legacy files.

## Decision for review

Use a short distinguishing ID suffix when two titles match. Verify whether the current selector already disambiguates them.
