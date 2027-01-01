# Keep practicing across library views

[Issue #32](https://github.com/JorgeRuizDev/tabula/issues/32) · Feature portion · [Index](README.md) · [Preview](previews/32.png) · [HTML](mocks.html#32)

References · src/features/library/LibraryPage.vue · KeepPracticing.vue.

## Goal

Make the existing practice card available across library views. The current last-song lookup is gated by All tabs and an empty filter.

## Workflow

Show one card above the results in All tabs, Recent, Favorites, My creations and each list. Start with the most recently opened available song. Preview another row on pointer hover or keyboard focus and restore the default when leaving the results.

![Proposed layout for Keep practicing across library views](previews/32.png)

## Rules

Use the current library’s last access information, excluding trash. Keep the card outside the filtered results and label the song clearly. Keep practicing opens its song directly. Preserve the existing preview, loop and tempo summary. Hide the card until there is an eligible song.

## Acceptance checks

- Open a song, switch through all five views, search and visit an empty list.
- Verify the default and focused preview, then open the card in one action.
- Trash the last song and check fallback.
- Test keyboard navigation and a fresh library.

## Decision for review

Confirm whether a list should show the global last song even when it belongs to another list. The proposal favors global continuity.
