# Pitch analyzer

Finds the beats of a tab in a recording, and measures how the notes of a tab were really played in a recording: bend curves, vibrato, tremolo and tuning. The tab says which note to look for and when;
the audio says the rest.

Rust, no dependencies, no allocator. The WASM module is about 31 KB (15 KB gzipped).

## Build and test

```bash
rustup target add wasm32-unknown-unknown

cargo test             # synthetic sounds with known curves
cargo wasm             # target/wasm32-unknown-unknown/release/pitch_analyzer.wasm
deno test -A wasm_test.ts

# After a change. The app uses this copy, so that building it does not need Rust.
cp target/wasm32-unknown-unknown/release/pitch_analyzer.wasm ../../src/audio/wasm/
```

`cargo wasm` is an alias from `.cargo/config.toml`, so run it from this folder. The module uses WASM SIMD.

## Use

```ts
import { analyze } from "./pitch.ts";

const module = await WebAssembly.compileStreaming(fetch("pitch_analyzer.wasm"));
const { tuning, notes } = await analyze(module, pcm, sampleRate, [
    { start: 12.31, end: 13.05, midi: 67, bend: [0, 200, 200], vibrato: true },
]);
```

`pcm` is mono. `sync` finds the beats: give it one or more pieces of the recording, the notes of all the tracks and the times of the beats in the tab. Each beat comes with its time in the recording
and a confidence, and those above 0.5 can be used. Run it in a worker: it blocks while it works.

## When the tab is wrong

Written bends are never used to measure, only to compare afterwards. All notes are searched from 4 semitones below to 5.6 above the written one, and `flags` tells what does not match:

| Flag                                 | Meaning                                                  |
| ------------------------------------ | -------------------------------------------------------- |
| `bendMissing`, `bendUnwritten`       | Written but not played, or the opposite                  |
| `bendHeight`                         | Bends more than 60 cents away from the written height    |
| `bendShape`                          | Starts or ends elsewhere, e.g. an unwritten release      |
| `otherPitch`                         | Steady, but it is another note                           |
| `vibratoMissing`, `vibratoUnwritten` | Same as for bends                                        |
| `tremoloMissing`                     | Written but not found                                    |
| `jumps`                              | The pitch jumps: legato, a fretted slide, another player |
| `noAttack`                           | Legato start, so the written time is used                |
| `unreliable`                         | Do not use the measurements                              |

## How it syncs

Each instant of the recording and of the tab becomes a list of 12 numbers: how much of each note there is. The place, tempo and transposition where both lists look most alike come first. Then each
beat moves a little to where the attacks are. Nothing is learned or random: the same input gives the same result.

It needs harmony that changes. A long drone, or a video with another arrangement, gives low confidence and no beats.

## Limits

- One note at a time. In a chord, or with two guitars at a similar volume, it may follow the wrong one with good confidence. Even at half the volume, a second guitar a few semitones above moved a
  synthetic bend by about 30 cents without any flag. Separate the guitar first.
- Notes must be within about 0.12 s of their written time.
- A pre-bend held all along sounds the same as the target note fretted, so they cannot be told apart.
- Timing matters most. A tab that is one beat off gives nothing useful, so check the sync first.
- Echo and other instruments leave short gaps in the curve. Pieces not connected to the main line are dropped.
- Checked with synthetic sounds and one real solo in a full mix, where a stereo channel with less organ worked better than mono.
