# Private library sync

[Issue #2](https://github.com/JorgeRuizDev/tabula/issues/2) · Design · [Index](README.md) · [Earlier preview](previews/2.png) · [HTML](mocks.html#2)

References · N01, N14, R37, R38, R71 · src/data/sync · #34.

## Goal

Let a musician work locally on multiple devices and opt individual songs into private, Steam Cloud–style synchronization. The IndexedDB copy remains the working copy; sync must be automatic when safe and require an explicit choice when versions diverge. Keep a browsable, restorable revision history, including both sides of conflicts.

## Workflow

- In Settings, sign in with optional Supabase Auth. Review existing local songs and authorized attachments; explicitly select songs to associate with the account.
- Each song has a **Cloud sync** toggle in the library/song settings. New local songs default to Off until explicitly enabled. Enabling sync starts reconciliation; it must never blindly overwrite an existing version. Songs already in the account's cloud library are discovered and downloaded automatically on a newly signed-in device, unless disabled there.
- The toggle is persisted per song, account and device. Off pauses that device's uploads and downloads (including attachments, metadata and history), keeps both existing copies and the last agreed revision, and does not delete the cloud copy or change the toggle on other devices. Turning it back on reconciles against the retained base.
- Show a per-song state: Local only / Sync off, Pending, Syncing, Synced, Offline, Failed or Conflict. Offer retry and a way to open an unresolved conflict. Display the last successful sync when available.
- Reconcile on sign-in, application start/focus, reconnect, enabling sync, and after saved edits (debounced). A remote-only update is downloaded automatically; a local-only update is uploaded automatically. Neither should prompt the user.
- When divergent edits are detected, stop automatic head synchronization **for that song only** and prompt: **Upload local copy** (make it current in the cloud), **Download cloud copy** (make it current locally), or **Decide later**. Show both versions' revision identifiers, last-edit dates and device labels when available, what will become current, and that both versions remain in history. Allow opening/comparing the versions before choosing. Do not silently select a winner or create a duplicate library song.
- Provide a per-song revision history where the user can browse, inspect and compare earlier revisions and conflict branches, and restore any available revision as a new revision without deleting subsequent history. Signing out returns to the local workspace without mixing accounts.

> The earlier visual preview predates per-song toggles, explicit conflict choices and integrated history. The written workflow is authoritative pending an updated mockup.

![Earlier layout for Private library sync](previews/2.png)

## Rules

### Reconciliation

Use the stable song ID and owner to identify the two copies. Let **L** be the local current revision, **C** the cloud current revision, and **B** the last mutually acknowledged revision (local `base`).

| State (sync enabled) | Action |
| --- | --- |
| L = C | Already in sync; acknowledge the shared revision if needed. |
| L = B, C differs from B | Automatic download; local is behind. |
| C = B, L differs from B | Automatic upload; cloud is behind. |
| L and C both differ from B and from each other | If trustworthy revision ancestry proves one is a descendant of the other, fast-forward the older copy; otherwise treat as a conflict. |
| Local only, never synced | Upload after opt-in. |
| Cloud only, no local copy | Download into the account workspace (unless disabled on this device). |
| Both copies exist but no reliable common base | Link only if identity and matching content can be established safely; otherwise prompt for a conflict choice. |

The default comparison is against the last agreed revision; if full-song ancestry is available, use it to identify fast-forwards, not device timestamps. Equal, verified content may be safely reconciled without a prompt. An absent row or failed download is not evidence that a previously synced song should be recreated or deleted; distinguish never-synced songs from explicit deletion/tombstones. Trash, restoration and purge must use revision-aware semantics; concurrent deletion and editing is a conflict, not a silent data loss.

### Conflict handling and history

- Preserve both complete candidate versions, their lineage, manifests and authorized files before changing the current version. Persist the unresolved conflict across refresh, offline use and sign-out; other songs continue syncing.
- Upload local copy publishes the chosen local content as the agreed current version, conditional on the cloud revision shown to the user. Download cloud copy applies the chosen cloud content transactionally, conditional on the local revision still being the one shown. Advance the base only after the chosen operation succeeds. If either head changes meanwhile, reevaluate and prompt again if necessary.
- Keep the non-selected version as a recoverable branch in the same song's history, not an automatically uploaded duplicate song. For an enabled song, sync history branches and their authorized files once the user resolves the conflict; if history synchronization fails, retain the recoverable local branch, show pending/failed state and retry without losing either version.
- Build on the existing R71 file history and `supabase/migrations/0002_song_history.sql` in develop. Extend it as needed to cover complete recoverable song states, including metadata, cues, alignment, patterns, recordings, mix and relevant practice settings; group rapid edits rather than snapshotting every UI action. Preserve revision IDs/parentage and file references across devices. A restoration produces a new current revision and follows the same sync/conflict rules; it never rewrites older history. Keep fine-grained comparisons and existing history checks aligned with #34, not excluded from this feature.
- Verify that all referenced files are available before marking a revision restorable or the current song synced. Keep historical files until an explicit, permitted cleanup or permanent purge; do not delete blobs still referenced by live history. Surface unavailable legacy fields and purged revisions rather than claiming they can be fully restored.

### Persistence, privacy and reliability

Use the existing IndexedDB repository, Supabase Auth and configured publishable key. Partition local records, pending operations, cached media, sync settings and history by owner. Link imports by stable ID and verified content, never title alone. Persist pending edits, bases and operation IDs, and retry idempotently; upload authorized files before publishing references and use revision-conditional writes (compare-and-swap) to prevent races. Verify local revisions at apply time, so editing during downloads or prompts cannot lose work. Preserve offline editing, and do not block startup or opening a locally available song on sync.

Sync enabled songs' scores, authorized attached recordings, metadata, folders, favorites, ordered lists, cues, alignment and relevant practice settings. Shared folder/list synchronization must not implicitly upload a disabled song or disclose its private metadata or attachments; preserve local-only references locally. Enforce owner policies for rows, history and storage objects. Never expose privileged server credentials to clients.

## Acceptance checks

- Without Supabase configuration or an account, import, edit, browse history and restore offline.
- Sign in twice, select the same local songs and confirm no duplicate entries. New local-only songs are not uploaded until enabled; another opted-in device automatically obtains the cloud copies.
- Toggle one song Off, edit it and sync a different song. Verify the paused song sends and receives no updates or history, both copies survive, and re-enabling uses the last agreed base.
- Edit locally while the cloud remains at the base: verify automatic push, no prompt. Edit on another device while local is unchanged: verify automatic pull, no prompt. Matching revisions require neither transfer nor prompt.
- Disconnect two devices, edit the same song independently, then reconnect in either order. The divergent device must show a conflict before replacing either head. Test both resolution choices and Decide later; both branch versions are recoverable from the same song's history and no duplicate library song is created. Verify a proven fast-forward does not prompt even if both revision IDs differ from an older base.
- Browse history on both devices, compare revisions, restore the losing branch as a new revision, and verify both branches and their required files survive. Cover score, metadata, cues, synchronization and practice-setting changes, including grouped edits.
- Interrupt upload/download/history transfer, edit during synchronization, race two devices during conflict resolution, reload with an unresolved conflict and retry. Confirm local state and bases are not falsely advanced, and history remains recoverable.
- Exercise trash, restore and permanent purge across devices, including concurrent edit versus delete, and verify referenced historical files are protected until permitted cleanup.
- Switch accounts or sign out with pending edits/conflicts and attempt cross-owner song, history and file reads/writes; no private data crosses accounts.
- Check sign-in, recovery, logout, migrations (including history), deployment on a disposable Supabase project, and the applicable revision/history tests in #34.

## Implementation plan

1. Extend the existing repository/schema for persisted per-song sync settings, pending conflict state, revision lineage and recoverable history; migrate existing records without discarding local work.
2. Refactor the sync provider into deterministic per-song reconciliation, conditional push/pull and conflict resolution with idempotent transfers.
3. Add the song toggle, sync indicators, conflict prompt and history/restore workflow; keep the local library usable offline.
4. Verify integration, migration and access-isolation tests in a disposable Supabase project and cover multi-device/offline/concurrent-edit scenarios.

## Decision for review

Choose the authentication method and whether to retain a locked offline account cache after logout. Confirm a retention policy for revision history and how to group metadata/settings edits alongside score-file history (#34). The proposed default for sync is opt-in for new local songs and a device-local, non-destructive pause for songs already in the cloud.
