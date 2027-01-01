# Offline preparation

[Issue #10](https://github.com/JorgeRuizDev/tabula/issues/10) · Design · [Index](README.md) · [Preview](previews/10.png) · [HTML](mocks.html#10)

References · N01, N14, R66, N13 · #23.

## Goal

Prepare a song or repertoire for a rehearsal without connectivity.

## Workflow

Select songs and inspect readiness by playback source. Show expected size, storage available and missing items. Prepare, retry or free optional resources. Offer local recording or synth when video requires a connection.

![Proposed layout for Offline preparation](previews/10.png)

## Rules

Inventory the app shell, score, authorized local attachments, banks, samples, engine, voice runtime and selected cue voices. Deduplicate shared assets. Check versions and availability before declaring Ready. Distinguish Missing, Preparing, Failed and Online only. Recheck after eviction or configuration changes. Keep project files safe on quota errors and offer export.

## Acceptance checks

- Prepare two songs sharing a bank.
- Close every window, disconnect, reopen, search, play, loop, edit and save with cues.
- Remove one resource and verify the affected readiness state.
- Interrupt a download and exhaust quota, then retry.
- Test video offline with no waiting loop.
- Record browser limits.

## Decision for review

Choose whether shared resources are pinned until the last prepared song releases them.
