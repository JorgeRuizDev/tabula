# Faithful Guitar Pro export

[Issue #7](https://github.com/JorgeRuizDev/tabula/issues/7) · Design · [Index](README.md)

References · R61, R62, R73 · phase 6 ter.

## Goal

Export cues to a faithful copy of a supported GP7 or GP8 archive.

## Workflow

Choose Export with cues. Preview the intended destinations and any affected archive entries. Offer a clearly labeled conversion with explicit confirmation for legacy formats or unsupported changes.

## Rules

Start with cue annotations. Patch only the required content in a copy of the original archive. Match by track, bar, beat and occurrence. Preserve other entries byte for byte where possible. Validate the output before download. Report every transformation, including any loss of effects, programs, mixing, lyrics, layout or notation. Keep the faithful path disabled for unrecognised archive layouts.

## Acceptance checks

- Use two identical adjacent bars and target only the second.
- Reimport twice and verify a single cue.
- Compare untouched entry hashes and semantic score data.
- Cancel or fail the export and check the original hash.
- Open, save and reopen authorized fixtures in GP7 and GP8, recording exact versions.
- Test the GP5 warning separately.

## Decision for review

Decide whether a silent guide track can be added after the annotation round trip passes.
