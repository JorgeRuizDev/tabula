<div align="center">

<h1>
    <img src="./.github/logo.svg" width="440" alt="Tabula" />
</h1>

**Learn songs from their tabs: play, loop, slow down and listen to yourself. Also offline.**

</div>

Tabula is a web app for guitar and bass players. It opens Guitar Pro scores, plays them with a synthesizer or along a recording or a YouTube video, and helps practise them part by part. Everything
lives in the browser: there is no server and no account, and the library keeps working without a connection.

## What it does

- **Opens** Guitar Pro (.gp, .gpx, .gp3, .gp4, .gp5) and its own GPC projects. A file dropped anywhere on the page goes in.
- **Plays** the score with a General MIDI synthesizer and a guitar and bass engine written in Rust, with mute, solo, volume and pan per track.
- **Syncs** the score with an audio file (.mp3, .ogg, .flac, .m4a) or a YouTube video, also by listening to a few parts of the recording.
- **Loops** from any note to any other, with count-in, metronome and speed from 25 %.
- **Listens** to your instrument through the microphone and shows, under each note, whether it was early, late or out of tune, with a summary of each lap. The sound never leaves the browser.
- **Measures** bends, vibrato and tremolo of a recording and draws them as a line that moves with the tab.
- **Writes** and edits scores, with chords, techniques and a command palette.
- **Speaks** named cues at the bars where they are, with a voice that is downloaded only if you want it.
- **Tunes** your instrument.
- **Organizes** the library by folder, favorites and ordered lists, and finds songs by title, artist, arrangement, instrument, tuning or level.

## The library

Songs are kept in IndexedDB, for this browser profile and this site. Clearing the site's data removes them, so export what matters: **GP** downloads the score as it was imported, and **GPC** a ZIP
with `manifest.json` and the score and recordings under `files/<uuid>`. Version 1 of the manifest holds the title, artist, arrangement, folder, tracks and their levels, cues, sync, YouTube videos and
practice settings. A GPC goes up to 500 MiB, with a manifest of up to 1 MiB and a score of up to 16 MiB. Importing it makes a new song.

Deleted songs wait in **Trash** until they are deleted for good. **Duplicate** makes an independent copy. The player remembers the loop, count-in, speed, track, mix and source of each song.

### Data and sync

The library works fully offline: the browser's copy is the only one the app reads. The code for it is in `src/data`:

- `repository.ts`: what the app can do with the library. `indexeddb.ts` implements it.
- `sync/`: optional. A sync makes the browser's copy match a server. It runs after the first page and never blocks it. Without settings, the sync is `noSync`. With `VITE_SUPABASE_URL` and
  `VITE_SUPABASE_PUBLISHABLE_KEY` (see `.env.example`), `supabase.ts` is loaded and the account menu appears. The schema is in `supabase/migrations`: run the files in order. A project created before the file history needs
  `0002_song_history.sql`, which can be run more than once. Until then, earlier scores are kept only in the browser and the app says so.

The sync compares the state of each song; there is no log of changes. Every edit gives a song a new `revision`. A song whose revision differs from the one the server last accepted is waiting to be
sent. If two devices change the same song, the server's version is kept and the local one is saved as a copy marked "(conflict)".

Other programs can change the library with the commands in `src/features/library/commands.ts`, for example an MCP server or a tool registered by the page. The commands are plain data: a name and an
input checked with Zod. `describeCommands()` gives each command's JSON Schema, ready to list as MCP tools. `runCommand(library, name,
input)` runs a command through the same repository as the pages,
so it is checked the same way and synced like any other edit. A server-side MCP can instead write to the Supabase tables, if it follows the revision rules at the top of the migration.

## Keyboard

| Key   | In the player                                  |
| ----- | ---------------------------------------------- |
| Space | Play or pause                                  |
| ← / → | Previous or next bar                           |
| ↑     | From the start of the loop again               |
| S     | From the first bar with notes, two bars before |

## Development

Tabula is a static site built by [Vite](https://vite.dev). [Deno](https://deno.com) runs the tasks, the tools and the tests.

```sh
deno task install-deps   # once, and when package.json changes
deno task dev            # development server with hot reload
deno task wt             # every git worktree at http://<worktree>.localhost:5170, listed at http://localhost:5170
deno task build          # the site, in dist/
deno task preview        # dist/ served as a CDN would
deno task budget         # what each page downloads to open, against its limit
```

The site can be served by any static host that falls back to `index.html` for the routes of the app, over HTTPS or from localhost.

Once opened, Tabula installs as an app and works offline. The build makes a service worker (`vite-plugin-pwa`) that keeps the app, alphaTab, its workers, the soundfont and the WebAssembly engines. The
piano, strings and drum samples, and the voice runtime, are kept the first time they are used. A new version waits until you choose to reload, so a song that is playing is not cut off. The installed
app opens Guitar Pro files and GPC packages from the system. `public/_headers` tells Cloudflare Pages or Netlify which files may be cached for good.

Opening fast matters as much as working offline. Gzipped, the library opens with about 98 KB of JS and 28 KB of CSS, and the player adds about 480 KB, alphaTab included. The CI fails if either grows
past its limit in `tools/bundle-report.ts`. A few things keep it small:

- alphaTab is served once, from `/vendor/alphatab-<version>`, for the page and for all the workers that use it (`tools/vite-alphatab.ts`).
- The schema of a song, Zod included, only loads when a song is saved or imported.
- Only the parts of Bootstrap that the pages use are compiled in.
- The icons are drawn from their paths, without the Font Awesome runtime.
- The music font is in woff2 only. The soundfont is the compressed `.sf3`, and the `.sf2` stays in `tests/fixtures` for the unit tests.

### Tests

```sh
deno task test           # unit tests, tests/unit and the crates
deno task e2e            # browser tests, against the build
deno task verify         # build, unit and browser tests, in parallel where they can be
deno task check          # format, lint and types
```

Browser tests that measure time carry `{ tag: "@timing" }`: they run last, with less load.

### Rust

The two engines that run in the browser as WebAssembly are in `crates/`: `audio-engine`, the guitar and bass synthesizer, and `pitch-analyzer`, which finds the pitch of a recording. Their builds are
committed in `src/audio/wasm`, so working on the web needs no Rust. Each crate's README tells how to build it.

### Layout

```
src/app         start, router, layout and settings
src/features    one folder per part: library, player, rehearsal, sync, cues, strum, listen, pitch, voice, writer, tuner
src/audio       the sound engine, its worklets and the WebAssembly builds
src/data        the library in IndexedDB, the repository the app uses and the optional sync
src/shared      styles, components and helpers that several parts use
crates/         the Rust engines
supabase/       the schema for the sync
tests/          unit/ and e2e/
tools/          scripts for the samples, the icons, the reports and the checks
specs/          requirements and plans
```

## License

[Tabula License](LICENSE): you may read the code, change it and run it for yourself, but not redistribute it, publish a project based on it or use it commercially without permission. Tabula ships works of others under their own licenses: see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
