# Tabula test songbook

**15 original compositions and 54 files ready to import** · 38 GP and 16 GPC, created by Tabula and GPT Astra 6.3. Every score carries that credit as its artist and composer. The [file index](INDEX.md) has the links, the form of each song, the chords per bar, the guide patterns and the specific checks.

**On the development server** (`deno task dev`) the library adds the whole songbook on its own, under the **Songbook** folder, the first time each file is seen in that browser. A song you delete does not come back. To add them all again, remove `tabula.devSongbook` from the site's local storage and reload. A build leaves out both this step and the files.

Elsewhere, open Tabula, drag a file onto the page and confirm **Import** and **Add to library**. The scores are self-contained. The only audio outside the score is the backing track inside E01. To play, the numbered files are all you need.

## A first pass in five minutes

1. Open [South Windows with patterns](03-patterns/01-windows.gpc). Choose **Rhythm**, turn on **Strumming** and open **View fingering**. Going from bar 3 to bar 4 the diagram must change from G to D with F♯ in the bass.
2. In bars 3–6 play the verse while switching between Rhythm, Melody, Bass and Drums. The guide follows the chosen track. Go back to Rhythm and try the same passage at 50 % with the metronome.
3. Import [the automatic GP](01-automatic/01-windows.gp) and [the GP with directions](02-picking-gp/01-windows.gp). Compare bar 3 with the table below. Both GP files have the same file name in different folders and different titles in the library.
4. Open [E04 · Mango Pier](05-practice/E04-editor.gpc) and press **Patterns…**. Bars 1, 2 and 3 hold the result of **Empty**, **From the beats** and **Extract from bar**. The first pattern leaves eight gaps, the second marks four beats and the third plays on the offbeats. In bar 3, Bass has its own pattern.
5. Finish with [E01 · Play-along backing](05-practice/E01-backing.gpc). Play the Melody track over the included MP3. When you choose **Synth** the reference melody comes back.

### Control pattern for bar 3

Each cell is an eighth note. **↓** is down, **↑** is up, **·** lets the hand pass and **>** marks the accent.

| South Windows version | Guide message | 1 | & | 2 | & | 3 | & | 4 | & |
|---|---|---|---|---|---|---|---|---|---|
| 01-automatic | By alternation | >↓ | · | ↓ | ↑ | · | ↑ | >↓ | ↑ |
| 02-picking-gp | From Guitar Pro | >↓ | · | ↓ | ↓ | · | ↑ | >↓ | ↑ |
| 03-patterns | Pattern “Breeze” | >↓ | · | >↓ | ↑ | · | ↑ | ↓ | >↑ |

The first difference in direction is on the **“&” of 2**. In the GPC also look at the accents on 2 and on the last offbeat. In the editor, remove the assignment of bar 3 and save. The guide must switch to the second row, while bar 4 keeps Breeze. To get back to the initial state, import another copy of the project.

## How the folder is organised

| Folder | Count | What it holds |
|---|---:|---|
| [01-automatic](01-automatic/) | 12 GP | No pick directions in Rhythm. Written mutes and accents are kept. |
| [02-picking-gp](02-picking-gp/) | 12 GP | The same songs, with pick directions and brush strokes in the score. |
| [03-patterns](03-patterns/) | 12 GPC | Each project holds the GP from the second folder, section cues and editable patterns assigned to Rhythm. The last bar is left free. |
| [04-other-songs](04-other-songs/) | 3 GP | Fingerstyle with capo and two voices, voice with lyrics and two-staff piano, a dance with repeats and two endings. |
| [05-practice](05-practice/) | 4 GPC | Accompaniment, a loop at 75 %, a pattern adapted to different meters and three ways to create a pattern. |
| [06-lab](06-lab/) | 11 GP | Ten short pieces to isolate techniques and a 204-bar scrolling test. |

The projects are saved under **Songbook** in the **Patterns** and **Practice** subfolders. The track levels are test data for the library filters. The inner GP carries the title of the picking version, while the GPC names the arrangement in the library. Some guide rows match musically between versions; the source message tells them apart.

## What to open for what you want to test

| Goal | Starting point | What to look at or listen to |
|---|---|---|
| Rendering and cursor | [Pocket Magnet](03-patterns/06-magnet.gpc), [Marathon](06-lab/L11-marathon.gp) | Change the width, the zoom and the visible tracks during playback. The cursor must follow the beat and the bar numbers. Check collisions between section, chord symbol and accent. |
| Harmonics | [Paper Eclipse](02-picking-gp/12-eclipse.gp), [Six Reflections](06-lab/L01-harmonics.gp) | Compare the opening motif with the closing one. The lab piece separates the six types alphaTab stores. |
| Expression | [Copper Kettle](02-picking-gp/02-kettle.gp), L02, L03 and L10 | Solo Melody. Listen to the arrival and return of the bend, the length of the tie and the attacks of each hand. |
| Positions and chord symbols | [Blue Tile](03-patterns/05-tile.gpc), L04 and L07 | Tell apart diagram, written frets, usual position and unknown name. In L07 the silence is intended. |
| Patterns and tracks | [E04](05-practice/E04-editor.gpc), L05 and L06 | Check priority, rests, mutes, text arrows, triplets and fine subdivisions. |
| Meter and tempo | [Breath on the Glass](03-patterns/03-breath.gpc), [The Heath Map](03-patterns/07-heath.gpc), [Odd Prism](03-patterns/09-prism.gpc), E03 | Compare 3/4, 6/8 and 7/8. Follow how the pattern is cut and repeated when the meter changes. |
| Tuning and range | [Orbital Rust](03-patterns/04-rust.gpc), L08 and L09 | Check Drop D, five and seven strings, high frets and low notes. |
| Practice and persistence | [E02](05-practice/E02-loop.gpc), [E03](05-practice/E03-endings.gpc) | Tell a loop lap apart from a written pass. Export the project, import it again and compare cues, range, speed and assignments. |

In sound tests, tell what is written apart from how the engine plays it. The MIDI programs, the guitar model and the sound bank can give different timbres. The Voice track of **January Ink** plays a melodic line with visible lyrics, without a recorded voice.

## Verify and modify

From the root of the repository, with the project dependencies installed, run the read-only check.

```sh
deno run --allow-read tools/samples/songbook/sources/generate.ts
```

The verifier opens the ZIP files, validates the manifests with Tabula, compares the inner GP files, checks the bars, generates the MIDI route and renders at 390 px with one track and at 1280 px with all of them. It also checks the diagrams, the attack positions, specific techniques and the index. Visual legibility and the sound need a human review.

To **overwrite the 54 files and the index** after changing the sources, use the command below. Regenerating needs FFmpeg on the PATH, plus the project's synth and sound bank, to create the E01 MP3.

```sh
deno run -A tools/samples/songbook/sources/generate.ts --write
```

- [album-1.ts](sources/album-1.ts) and [album-2.ts](sources/album-2.ts) hold the twelve band songs. Each section gives a name, chords, melody, accompaniment and an optional tempo.
- [arrangement.ts](sources/arrangement.ts) turns the music into AlphaTex and Tabula patterns. In the melody, lower case is octave 3 and upper case octave 4. The number gives eighths, `r` is a rest, `!` introduces a technique and `@` sets fret and string. In the accompaniment, a dash extends the previous event and a dot marks a rest. In the **index** the dash means a step without a stroke.
- [others.ts](sources/others.ts) holds the three special arrangements and the lab pieces. [generate.ts](sources/generate.ts) builds the projects, the marathon and the index. [checks.ts](sources/checks.ts) gathers the score, MIDI and rendering checks.
