# Space after a loop pause

[Issue #5](https://github.com/JorgeRuizDev/tabula/issues/5) · Verify existing work · [Index](README.md) · [Preview](previews/5.png) · [HTML](mocks.html#5)

References · #37 · src/app/settings.ts · src/features/player/page/playback.js.

## Goal

Verify the existing Space preference against the rehearsal controls and media sources. The local checkout already defaults to Continue from the pause.

## Workflow

In Settings, choose Continue from the pause or Restart the loop. Pause inside a loop, then press Space. Apply the choice on the next resume.

![Proposed layout for Space after a loop pause](previews/5.png)

## Rules

Use the existing transport and exact playback range. Restart uses the configured count-in. Space while playing pauses and during count-in cancels. Preserve text entry, focused buttons, toolbar actions and independent shortcuts. Store the preference per browser.

## Acceptance checks

- With a loop beginning mid-bar, pause on a later note.
- Verify each mode on synth, local media and supported video.
- Repeat with count-in, no loop, a focused input and a deliberately focused button.
- Reload offline and open another song.
- Check legacy preferences and existing unit and browser coverage.

## Decision for review

Keep the current Settings entry as the sole configuration point unless rehearsal testing shows a need for a shortcut.
