# AGENTS.md

Guide for agents working on Tabula. It collects what cost the most time in earlier sessions.

# Language

**The whole project is in English**: code, comments, UI text, specs and docs, commit messages, branch names, issues and PRs.

- Some specs in `specs/` are still in Spanish. Write anything new or rewritten in English. Never add Spanish text to the repository.
- The user writes in Spanish. Answer in the chat in the user's language, but everything that goes into the repo or GitHub is in English.

# Factory

The repository lives on GitHub at **`JorgeRuizDev/tabula`**. Its issues are the backlog. Use `gh` to work with them.

- **Before starting**, check whether an issue already covers the request (`gh issue list --search "<words>"`, `gh issue view <n>`). If one does, reference it in the commit or PR (`#<n>`, `Closes #<n>`).
- **If you find a bug that this branch will not fix**, don't fix it in passing and don't ignore it. Propose adding it to the backlog, and create it once the user agrees: `gh issue create --label bug`, with steps to reproduce, expected and actual behaviour, and the branch or commit where you saw it.
- Out-of-scope improvements that come up are proposed the same way, with the `enhancement` label.
- Existing labels: `bug`, `enhancement`, `documentation`, `accessibility`, `question`, `good first issue`, `help wanted`, `duplicate`, `invalid`, `wontfix`. Don't invent new ones without asking.
- Keep issues short and reproducible. No personal data and no paths to the user's personal folders.

# Project

- **Tabula**: a PWA for learning songs from their tabs (play, loop, slow down, listen to yourself). It works offline. It is a static site built with Vite and has no backend. Heavy work runs in Rust/WASM (`crates/audio-engine`, `crates/pitch-analyzer`). The library lives in the browser (IndexedDB). The data layer is ready for Supabase and an MCP, but neither is integrated yet.
- **Stack**: Vue 3, Vite 7, TypeScript, alphaTab 1.8.4 (960 ticks per quarter note), zod and Playwright. Deno runs the tasks, tools and tests (`deno.jsonc`).
- **Philosophy**: everything runs in the frontend. Don't propose a server unless the user asks for one.

## Specs

They live in `specs/` and use IDs: requirements `R..`/`N..` (`03-requisitos.md`), acceptance criteria `CA-..` (`05-criterios-aceptacion.md`), phases (`09-plan-fases.md`) and the status of each requirement (`08-seguimiento.md`). If the user cites an ID ("N13", "phase 6"), look it up there before asking. When you finish something that covers a requirement, update `08-seguimiento.md`.

Before building a screen that already has a spec (the editor, for example, in `02b-editor-y-atajos.md`), read it and follow it.

The visual design (color tokens, type, icons and components) is `specs/11-visual-design.html`. See "Visual changes".

# Dev server

**Always use `http://localhost:<port>`** (or a `*.localhost` name of the gateway below), never `127.0.0.1` or the LAN IP. Each origin has its own IndexedDB: at another address the user's library shows up empty or a tab fails to load, and it looks like a bug when it isn't. Give the user URLs with `localhost`.

- Main checkout: `deno task dev` → `http://localhost:5173`, with the user's real library.
- Worktrees: **use the gateway, not a port of your own**. `deno task wt` (`tools/worktree-gateway.ts`) serves every worktree on one fixed port:
  - `http://localhost:5170` lists the worktrees, their branch and whether their server runs, with Stop and Log.
  - `http://<worktree>.localhost:5170` is that worktree. `<worktree>` is its folder under `.claude/worktrees`, in lower case. The first visit starts its Vite on a hidden internal port and shows a "Starting…" page; a cold start takes 20–30 s. A server with no open tab stops after 30 minutes.
  - Check whether it runs with `http://localhost:5170/__gateway/status` (JSON). If it doesn't, start it from the main checkout, in the background and outside the browser pane. Starting it twice only says that it's already running.
  - Each subdomain is its own origin with its own library, empty at first: import a song from `tests/e2e/fixtures`. A branch that changes the database never touches the user's real library.
  - It's shared by every session: don't stop it, or a worktree's server in it, while another session may be using it.
- **When you mention a worktree to the user, always give its gateway URL**, `http://<worktree>.localhost:5170`, never a bare port. Give it also when you hand over a branch for testing, even if the gateway isn't running yet (then say to run `deno task wt`).
- For any other server the user will use, start it in the background and outside the browser pane, because the pane can stop it. Check that it answers before saying it's ready.
- **After a build, restart the server that serves `dist`** (`deno task preview`). Otherwise it keeps serving the old `index.html` and you get "Expected a JavaScript module… MIME type text/html".
- Stop **only the servers you started**, by their task or process id. If others are running, say so and don't kill them without permission.
- The browser pane is a different profile with its own library. On the dev server every browser gets the songbook of `tools/samples/songbook` on its own, once (`src/features/library/dev-songbook.ts`); the build and the e2e tests do not. For other files, import one from `tests/e2e/fixtures` or from the test songs.

# Verifying

- **Try the flow you changed in the browser before calling it done**: clicks, keyboard, playback. Passing tests is not enough. If something can't be checked from here (microphone, Helix, Guitar Pro 8), say so explicitly.
- While developing: `deno task test` plus `deno task verify <file>`, which runs only the browser tests of those files (e.g. `deno task verify mixer listen`). It takes seconds.
- Run the full suite (`deno task verify`) at the end of a phase or before merging, always in the background, because it takes minutes.
- Before a commit: `deno task check` (format, lint, types and the 1000-line limit per file).
- To measure timing, prefer tests without a browser over the page's real clock.
- If the user says not to run the tests, don't. Update them and leave running them for the end.
- In e2e, Playwright uses its own server (`127.0.0.1:47779`) and its own browser. That is the only exception to the `localhost` rule. With `reuseExistingServer` it can reuse a stale server: if tests fail en masse after a build, stop that server.

# Visual changes

- **Design system**: `specs/11-visual-design.html` is a static component catalog (color tokens, type, spacing, icons, buttons, fields, dialogs, the rehearsal bar, marks on the score), with a light/dark switch. Open it straight from the disk. Read it before a visual change and reuse its tokens and components.
- Its styles are **copies** of the app's, and each block names the file it comes from. When you change a token, a size or a component pattern, update the catalog in the same branch. The code is the source of truth. Archivo is embedded in base64 and the icons are a sprite of `src/app/icon.ts`: a new icon needs its symbol added there too. Bravura only shows when the page is served, because browsers don't load fonts from `file://`.
- **Propose before changing.** For UI, start with a mock or 2–3 options (a separate prototype or an image) and wait for the user to choose. If the user says "don't make changes", don't touch the code.
- Check screenshots in both dark and light. If you send an image and the user says they can't see it, publish it as an artifact or open it in the browser pane.
- Product constraint: the user plays with a guitar in their hands. Practice controls are one click away, with no nested menus. Mobile is handled separately.

# Git

- Branches: `develop` is the integration branch; **don't touch `main`** unless asked. Each feature goes in its own branch or worktree, cut from `develop`.
- Commit, merge to `develop` and push **only when the user asks**. "Push it" means pushing the branch under discussion, usually `develop`. If you are asked to merge but not to push, ask before pushing.
- **Always end by stating the git status**: the branch, whether there are uncommitted changes, whether it's merged into `develop` and whether it's pushed. The user asks this often ("is this in develop?", "is it pushed?").
- If asked to bring branches or worktrees into `develop`, first summarise what each branch does so the user can decide.
- Multi-line commit messages: in PowerShell use a here-string `@'…'@`, or write the message to a file and use `git commit -F`. With `-m` and line breaks, git ends up reading the text as a `pathspec`.
- Never run a bare `git stash`: it gets mixed up with other worktrees' work.

# Worktrees

- Parallel sessions work in `.claude/worktrees/<name>`. **The shell's working directory goes back to the main checkout** between commands: use absolute paths, or start each command with `cd <worktree>`. Check where you are with `git rev-parse --show-toplevel` before editing or committing.
- Vite serves the folder live, including what other sessions haven't committed. When testing, be sure which worktree the server comes from: through the gateway, the subdomain says it.
- `vite.config.ts` allows `node_modules` resolved through `realpath`. If a worktree has no `node_modules` of its own, run `deno task install-deps` in it instead of serving files from another checkout (that ends in a 403).

# The user's files

They are test material and **read-only**. Don't modify, move or publish them. Anything you generate goes in the worktree or the scratchpad.

- Own recordings: `C:\Users\Jorge\Nextcloud\Guitarra\Canciones` (may have moved to drive E).
- Guitar Pro files and test songs: `F:\.Descargas Chrome` and `F:\.Descargas Chrome\test songs`.

# Environment (Windows)

- The main shell is PowerShell 5.1. Bash is Git Bash, where some `sed` expressions fail, so use the edit tool for non-trivial changes.
- The system Python has no `scipy`. For audio analysis use Deno/TS or the crates.
- Don't dump whole alphaTab objects from the browser console: getters such as `loadedMidiInfo` call themselves and blow the stack. Read specific fields only.

# Audio and Listen

- The user plays through a **Line 6 Helix** used as an audio interface, and its input can hear the computer's sound. Keep that in mind when measuring latency or judging notes.
- Listen and the tuner share the same input settings. Don't create separate ones.
- Synth sound is judged by ear. Before saying it sounds better, render a clip (`tools/render-synth.ts`) and compare it with a real recording.
