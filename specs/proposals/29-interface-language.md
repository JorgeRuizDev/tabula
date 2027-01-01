# Interface language

[Issue #29](https://github.com/JorgeRuizDev/tabula/issues/29) · Design · [Index](README.md) · [Preview](previews/29.png) · [HTML](mocks.html#29)

References · Q42 · #27 · src/app/settings.ts.

## Goal

Let musicians choose the interface language independently of musical naming and cue voices.

## Workflow

Offer Auto, English and Spanish in Settings. Resolve browser language by supported base locale, falling back to English. Apply changes in place and persist the choice across songs and offline reloads.

![Proposed layout for Interface language](previews/29.png)

## Rules

Use shared message IDs, plural forms and locale-aware dates, times and numbers. Cover library, player, writer, settings, dialogs, help, errors, notifications, accessibility labels and empty states. Keep authored text, musical data, export content and voice settings intact. Package both catalogs for offline use. Document adding a locale. Use locale resource files for translations and keep source identifiers and documentation in English.

## Acceptance checks

- Change language with an open draft and active practice state.
- Verify fallback for an unsupported locale and a missing key.
- Check both catalogs for missing messages and placeholder mismatches.
- Test longer labels, screen readers, offline cold start and bundle budgets.

## Decision for review

Evaluate vue-i18n against a small local formatter using pluralization, type checking and bundle cost. The dependency is absent from the current package.
