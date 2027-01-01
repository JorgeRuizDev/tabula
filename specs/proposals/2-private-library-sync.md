# Private library sync

[Issue #2](https://github.com/JorgeRuizDev/tabula/issues/2) · Design · [Index](README.md) · [Preview](previews/2.png) · [HTML](mocks.html#2)

References · N01, N14 · src/data/sync · #34.

## Goal

Let a musician work locally on two devices and choose which songs to share with their own account.

## Workflow

In Settings, sign in, review local songs and attachments, then confirm the import. Show Pending, Synced, Failed or Conflict per song. Offer retry and a comparison of both versions. Signing out returns to the local workspace.

![Proposed layout for Private library sync](previews/2.png)

## Rules

Use the existing IndexedDB repository, Supabase Auth and configured public key. Partition local records, pending operations and cached media by owner. Link imports by stable ID and content, never title alone. Queue offline edits with parent revision and operation ID. Upload authorized files before publishing references. Sync metadata, folders, favorites, ordered lists, cues, alignment, practice settings, trash and restoration. Enforce owner policies for rows and storage objects.

## Acceptance checks

- Without configuration, import and edit offline.
- Sign in twice and import the same selection once.
- Disconnect, edit on two devices, reconnect in reverse order and recover both versions.
- Interrupt an upload and retry.
- Switch accounts with pending changes and attempt cross-owner reads and writes.
- Verify sign-in, recovery, logout, migrations and deployment on a disposable project.

## Decision for review

Choose the authentication method and whether to retain a locked offline account cache after logout.
