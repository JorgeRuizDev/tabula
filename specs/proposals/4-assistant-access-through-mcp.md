# Assistant access through MCP

[Issue #4](https://github.com/JorgeRuizDev/tabula/issues/4) · Design · [Index](README.md) · [Preview](previews/4.png) · [HTML](mocks.html#4)

References · N18, Q34 · #2, #34 · src/features/library/commands.ts.

## Goal

Connect a remote assistant to an authorized library with reviewable changes and bounded reads.

## Workflow

Authorize an account and specific scopes. Discover versioned tools over Streamable HTTP. Search songs, select a fragment, preview an edit, then commit against the revision read. Confirm destructive or bulk edits against the exact proposed changes. Revoke access from Settings.

![Proposed layout for Assistant access through MCP](previews/4.png)

## Rules

Use a separate optional MCP service backed by #2. Share command schemas and validation with the UI. Separate list, content, write, media, export and destructive permissions. Return only requested tracks, measures, beats, notes and relevant tuning, tempo, timing and techniques, with stable IDs, revision, omissions and pagination. Propose a maximum of 32 bars and 2,000 notes per response. Exclude paths, recordings and unrelated data. Validate authorized imports and original scores. Support arrangement, tuning, technique, media, markers, cues, practice, folders, lists, favorites, trash, restore and history operations. Log actor, scope, revision and outcome. Bind retries to operation ID and payload.

## Acceptance checks

- Try a cross-account read, oversized fragment, malformed edit, stale revision, revoked grant and replayed confirmation.
- Each must fail without partial writes.
- Create an original score, edit a passage, set a cue and sync marker, reopen it in Tabula and export it.
- Retry a successful write and verify a single revision.
- Document setup and observed support for ChatGPT, Claude, Gemini and Meta’s available assistant with dated official references and client smoke tests.

## Decision for review

Confirm the hosting and identity provider. Start with read-only tools before enabling writes.
