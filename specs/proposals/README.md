# Tabula backlog proposals

Snapshot of open issues reviewed against local develop at `925b867`. Each draft describes a proposed behavior, acceptance checks and an open decision. The five validation protocols define targets for future runs.

[Browse the visual proposals](mocks.html) · [Component catalog](../11-visual-design.html) · [Requirements](../03-requisitos.md) · [Acceptance criteria](../05-criterios-aceptacion.md) · [Implementation status](../08-seguimiento.md)

## Review order

- Resolve the header options in #33 alongside #36 and #37. Check the combined space available for the score before implementation.
- Agree on the shared analysis outcome in #40 before adding the Pitch entry point in #39. Use #22 to verify video timing and #20 to measure live input before extending feedback in #9.
- Share musical naming across #26, #28 and #13 through #27. Establish chord provenance in #13 before consuming estimates in #12.
- Verify #5, #6 and #25 in the local checkout. Use #2 and #34 to establish account ownership and revision rules before enabling remote writes in #4.
- Pair #19 with #24 for recovery limits and #10 with #23 for offline verification.

## Scope

The 39 open issues include four defect-only reports excluded here. [#35](https://github.com/JorgeRuizDev/tabula/issues/35) covers cursor reset, [#38](https://github.com/JorgeRuizDev/tabula/issues/38) covers Sync & Video selection and preview, [#41](https://github.com/JorgeRuizDev/tabula/issues/41) covers slowdown and [#42](https://github.com/JorgeRuizDev/tabula/issues/42) covers continued YouTube playback.

For #32 the draft covers the practice card. For #37 it covers compact video and technique labels. The chord clipping, Space focus and lyric alignment reports remain in their original issues. #39 covers the new Pitch entry point. Investigate any underlying analyzer fault separately. Closed issues are outside this snapshot.

Issue #43 opened during review and is included in this revision.

## Common checks

Use original, synthetic or authorized fixtures. Exercise normal entry points, keyboard and touch, light and dark themes, narrow layouts and 200% zoom where applicable. Check existing project formats, local persistence and interrupted operations. Record physical tests separately from automated tests. For validation runs, retain the build, environment, method, raw results, exclusions and reproducible failures.

Each illustrated proposal includes a preview. The static mocks reuse the catalog styles and embedded typeface. Use the issue selector and theme buttons to explore them. Controls inside the examples illustrate proposed states. Download the HTML file and open it in a browser to see the layouts.

## Library and projects

| Issue | Proposal | Scope | Visual |
| --- | --- | --- | --- |
| [#2](https://github.com/JorgeRuizDev/tabula/issues/2) | [Private library sync](2-private-library-sync.md) | Design | [Preview](previews/2.png) · [HTML](mocks.html#2) |
| [#4](https://github.com/JorgeRuizDev/tabula/issues/4) | [Assistant access through MCP](4-assistant-access-through-mcp.md) | Design | [Preview](previews/4.png) · [HTML](mocks.html#4) |
| [#10](https://github.com/JorgeRuizDev/tabula/issues/10) | [Offline preparation](10-offline-preparation.md) | Design | [Preview](previews/10.png) · [HTML](mocks.html#10) |
| [#25](https://github.com/JorgeRuizDev/tabula/issues/25) | [Named backing videos](25-named-backing-videos.md) | Verify existing work | [Preview](previews/25.png) · [HTML](mocks.html#25) |
| [#32](https://github.com/JorgeRuizDev/tabula/issues/32) | [Keep practicing across library views](32-keep-practicing-across-library-views.md) | Feature portion | [Preview](previews/32.png) · [HTML](mocks.html#32) |
| [#34](https://github.com/JorgeRuizDev/tabula/issues/34) | [Revision comparison](34-revision-comparison.md) | Extension and validation | [Preview](previews/34.png) · [HTML](mocks.html#34) |

## Rehearsal and feedback

| Issue | Proposal | Scope | Visual |
| --- | --- | --- | --- |
| [#5](https://github.com/JorgeRuizDev/tabula/issues/5) | [Space after a loop pause](5-space-after-a-loop-pause.md) | Verify existing work | [Preview](previews/5.png) · [HTML](mocks.html#5) |
| [#6](https://github.com/JorgeRuizDev/tabula/issues/6) | [Practice routes and handovers](6-practice-routes-and-handovers.md) | Verify existing work | [Preview](previews/6.png) · [HTML](mocks.html#6) |
| [#8](https://github.com/JorgeRuizDev/tabula/issues/8) | [Learning progress](8-learning-progress.md) | Design | [Preview](previews/8.png) · [HTML](mocks.html#8) |
| [#9](https://github.com/JorgeRuizDev/tabula/issues/9) | [Reference performance](9-reference-performance.md) | Design | [Preview](previews/9.png) · [HTML](mocks.html#9) |
| [#11](https://github.com/JorgeRuizDev/tabula/issues/11) | [Practice history](11-practice-history.md) | Design | [Preview](previews/11.png) · [HTML](mocks.html#11) |
| [#15](https://github.com/JorgeRuizDev/tabula/issues/15) | [Cue generation](15-cue-generation.md) | Design | [Preview](previews/15.png) · [HTML](mocks.html#15) |
| [#37](https://github.com/JorgeRuizDev/tabula/issues/37) | [Compact video and technique labels](37-compact-video-and-technique-labels.md) | Feature portion | [Preview](previews/37.png) · [HTML](mocks.html#37) |
| [#39](https://github.com/JorgeRuizDev/tabula/issues/39) | [Pitch measurement in the editor](39-pitch-measurement-in-the-editor.md) | Design | [Preview](previews/39.png) · [HTML](mocks.html#39) |
| [#40](https://github.com/JorgeRuizDev/tabula/issues/40) | [Analysis notifications](40-analysis-notifications.md) | Design | [Preview](previews/40.png) · [HTML](mocks.html#40) |

## Reading and theory

| Issue | Proposal | Scope | Visual |
| --- | --- | --- | --- |
| [#12](https://github.com/JorgeRuizDev/tabula/issues/12) | [Chords and lyrics](12-chords-and-lyrics.md) | Design | [Preview](previews/12.png) · [HTML](mocks.html#12) |
| [#13](https://github.com/JorgeRuizDev/tabula/issues/13) | [Chord and strumming estimates](13-chord-and-strumming-estimates.md) | Design | [Preview](previews/13.png) · [HTML](mocks.html#13) |
| [#14](https://github.com/JorgeRuizDev/tabula/issues/14) | [Transposition and fingering](14-transposition-and-fingering.md) | Design | [Preview](previews/14.png) · [HTML](mocks.html#14) |
| [#26](https://github.com/JorgeRuizDev/tabula/issues/26) | [Sounding pitch inspection](26-sounding-pitch-inspection.md) | Design | [Preview](previews/26.png) · [HTML](mocks.html#26) |
| [#27](https://github.com/JorgeRuizDev/tabula/issues/27) | [Note names](27-note-names.md) | Design | [Preview](previews/27.png) · [HTML](mocks.html#27) |
| [#28](https://github.com/JorgeRuizDev/tabula/issues/28) | [Circle of fifths](28-circle-of-fifths.md) | Design | [Preview](previews/28.png) · [HTML](mocks.html#28) |

## Audio and export

| Issue | Proposal | Scope | Visual |
| --- | --- | --- | --- |
| [#7](https://github.com/JorgeRuizDev/tabula/issues/7) | [Faithful Guitar Pro export](7-faithful-guitar-pro-export.md) | Design |  |
| [#16](https://github.com/JorgeRuizDev/tabula/issues/16) | [Instrument catalog](16-instrument-catalog.md) | Design | [Preview](previews/16.png) · [HTML](mocks.html#16) |
| [#17](https://github.com/JorgeRuizDev/tabula/issues/17) | [Score export and printing](17-score-export-and-printing.md) | Design | [Preview](previews/17.png) · [HTML](mocks.html#17) |
| [#18](https://github.com/JorgeRuizDev/tabula/issues/18) | [Backing track export](18-backing-track-export.md) | Design | [Preview](previews/18.png) · [HTML](mocks.html#18) |
| [#19](https://github.com/JorgeRuizDev/tabula/issues/19) | [Audio fallback](19-audio-fallback.md) | Design | [Preview](previews/19.png) · [HTML](mocks.html#19) |

## Interface

| Issue | Proposal | Scope | Visual |
| --- | --- | --- | --- |
| [#29](https://github.com/JorgeRuizDev/tabula/issues/29) | [Interface language](29-interface-language.md) | Design | [Preview](previews/29.png) · [HTML](mocks.html#29) |
| [#33](https://github.com/JorgeRuizDev/tabula/issues/33) | [Compact top bar](33-compact-top-bar.md) | Design | [Preview](previews/33.png) · [HTML](mocks.html#33) |
| [#36](https://github.com/JorgeRuizDev/tabula/issues/36) | [Track selection](36-track-selection.md) | Design | [Preview](previews/36.png) · [HTML](mocks.html#36) |
| [#43](https://github.com/JorgeRuizDev/tabula/issues/43) | [Public discovery and SEO](43-public-discovery-and-seo.md) | Design | [Preview](previews/43.png) · [HTML](mocks.html#43) |

## Validation protocols

| Issue | Proposal | Scope | Visual |
| --- | --- | --- | --- |
| [#20](https://github.com/JorgeRuizDev/tabula/issues/20) | [Microphone latency and accuracy](20-microphone-latency-and-accuracy.md) | Validation |  |
| [#21](https://github.com/JorgeRuizDev/tabula/issues/21) | [Cursor alignment and loop drift](21-cursor-alignment-and-loop-drift.md) | Validation |  |
| [#22](https://github.com/JorgeRuizDev/tabula/issues/22) | [Embedded video synchronization](22-embedded-video-synchronization.md) | Validation |  |
| [#23](https://github.com/JorgeRuizDev/tabula/issues/23) | [Browser compatibility](23-browser-compatibility.md) | Validation |  |
| [#24](https://github.com/JorgeRuizDev/tabula/issues/24) | [Large-score performance](24-large-score-performance.md) | Validation |  |
