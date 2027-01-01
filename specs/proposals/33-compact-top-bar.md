# Compact top bar

[Issue #33](https://github.com/JorgeRuizDev/tabula/issues/33) · Design · [Index](README.md) · [Preview](previews/33.png) · [HTML](mocks.html#33)

References · N08, R68 · 02-flujos.md · TopBar.vue · #23.

## Goal

Reduce header actions and recover score space in landscape while keeping direct access to practice controls.

## Workflow

Option A keeps Library, search, Tuner and Settings in the header. Move Recent, Favorites, lists, Community and Add a tab to a visible navigation row on the library and a direct-link strip in the song header. Option B keeps Add a tab in the header and moves Community, Recent, Favorites and lists to the same strip. On short screens keep a single row for the main actions and integrate the direct links into the song title row. Allow horizontal scrolling for long lists.

![Proposed layout for Compact top bar](previews/33.png)

## Rules

Keep 44 px targets, accessible labels, logical focus and the active underline. Reuse the logo as the Library link in compact mode. Include safe-area insets. Keep all links directly actionable without opening a menu. Avoid an extra navigation row competing with the score by integrating links into the existing song header.

## Acceptance checks

- Compare visible header counts with the current layout at wide and narrow widths.
- Test 667×375 and 844×390, portrait rotation during playback, 200% zoom and bottom controls open.
- Check score visibility, direct actions, keyboard traversal and retention of loop, cursor and track.
- Verify the reported regression on a physical browser before finalizing.
- Update the catalog and affected flow text with implementation.

## Decision for review

Choose A for the fewest header buttons or B for direct access to import in the header. Validate available song-header space before locking either option. The mock shows the link strip separately to make its contents visible. Confirm that the final layout saves height against the current header.
