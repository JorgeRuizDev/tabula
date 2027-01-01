# Practice history

[Issue #11](https://github.com/JorgeRuizDev/tabula/issues/11) · Design · [Index](README.md) · [Preview](previews/11.png) · [HTML](mocks.html#11)

References · R50, N10 · Q30 · #8, #9.

## Goal

Let musicians opt in to a history of comparable rehearsal results.

## Workflow

Enable Save practice summaries. Review sessions by song, part or route, section and date. Compare matching laps and open a difficult passage. Disable future saving or delete individual sessions or all summaries.

![Proposed layout for Practice history](previews/11.png)

## Rules

Store the revision, range, tempo, guide, evaluated and excluded targets, timing and pitch summaries, misses, extras and reliable technique metrics. Keep unavailable metrics empty. Separate incompatible revisions, guides, speeds and tracks with a visible reason. Store summaries locally without raw microphone audio. Require separate consent for account sync.

## Acceptance checks

- For ten targets with one excluded and seven hits, show coverage 9/10 and hits 7/9.
- Change the guide and tempo and verify separate groups.
- Reopen offline, follow a passage link, disable collection and delete the saved session.
- Check that the summary store has no recordings.

## Decision for review

Choose a retention limit and whether to offer automatic expiry.
