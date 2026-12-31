# The soundfont of the synthesizer

`sonivox.sf3` holds the General MIDI instruments the synthesizer plays when a song has no
recording, or when the musician chooses it over the recording. It is a single bank with the
128 instruments and the drum kit, in SoundFont 3: the samples are compressed with Ogg Vorbis,
which alphaTab reads, so the bank stays small enough to keep offline.

## Where it comes from

- The sounds are those of **Sonivox EAS**, the synthesizer of the Android Open Source Project,
  © Sonic Network Inc. 2006: <https://android.googlesource.com/platform/external/sonivox/>.
- The bank was published at <https://musical-artifacts.com/artifacts/1517>, made from the EAS
  presets over the whole range of keys and without reverb.

Its license is the Apache License 2.0, in [LICENSE](LICENSE). The list of what Tabula uses from
others, with their licenses, is in [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md).
