# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Turns the Spotify GDPR data export into listening statistics. There are three parts:

| Part | What it is |
|---|---|
| `core/` | The shared business logic: Python ≥3.12 with pandas, managed with **uv**. |
| `tui/` | The desktop client: a Textual terminal UI and the `spotify-wrapped` CLI. |
| `web/` | The web app: a React PWA that runs `core` **in the browser** via Pyodide. It has no backend, and no user data ever leaves the device. |

Two export formats are supported:
- **"Account data"**: `StreamingHistory*.json`, with records `{endTime: "YYYY-MM-DD HH:MM", artistName, trackName, msPlayed}`.
- **"Extended streaming history"**: `Streaming_History_Audio_*.json`, with records that have `ts`, `ms_played` and `master_metadata_*`.

Both arrive as a ZIP, which the loader reads directly.

## Commands

```bash
cd core && uv run pytest && uv run mypy             # core tests + types
cd tui && uv run pytest && uv run mypy              # TUI/CLI tests + types
cd tui && uv run spotify-wrapped tui --demo         # terminal UI with fictional data (--data <zip|dir|json>)
cd tui && uv run spotify-wrapped json --demo        # raw statistics as JSON
cd web && npm install && npm run dev                # web app dev server (runs prepare-python first)
cd web && npm run build                             # type-check + static build into web/dist (BASE_PATH=/sub/path/ for Pages)
cd web && npm run test:python                       # run core in Pyodide (Node) and compare with native Python
```

`npm run prepare-python` (`web/scripts/prepare-python.mjs`):
- Builds the core wheel into `web/public/py/<hash>/`.
- Copies Pyodide and the wheels of pandas and its dependencies into `web/public/pyodide/<version>/`. It verifies them against `pyodide-lock.json`, downloading from the jsdelivr CDN or else from the GitHub release tarball; `PYODIDE_TARBALL=<file>` uses a local tarball.
- Writes `web/public/py/manifest.json`, which `vite.config.ts` turns into `__CORE_WHEEL__`, `__PYODIDE_DIR__` and `__PY_PACKAGES__`.

Both output directories are gitignored.

## Architecture

All processing lives in `core`; the UIs only display its result. **Add new statistics in `core/src/spotify_wrapped_core/statistics.py`, then display them in both UIs.**

### `core/src/spotify_wrapped_core/`
- `loader.py`:
  - `load_export(files: [(name, bytes)], timezone)` reads JSON files and ZIP archives, keeping only files in a known export format.
  - `load_streams(path, timezone)` is the on-disk wrapper.
  - The result is a DataFrame with `played_at` (tz-aware), `artist`, `track`, `album` and `ms_played`. Podcasts, zero-length plays and duplicates are dropped.
- `enrich.py`: adds the `genre`, `valence` and `energy` columns per artist.
  - The pure helpers `musicbrainz_query_url`, `tags_from_search` and `genres_from_tags` are shared with the browser.
  - `MusicBrainzLookup` (urllib, rate limited, cached in `~/.cache/spotify-wrapped/`) is used by the TUI only.
  - `genres.py` folds tags into 13 genres with valence/energy and atzig/fotzig/mausig profiles.
  - **Tests must never hit the network:** pass a fake `fetch`.
- `statistics.py`: `build_report(frame, top_n, year)` returns a `Report` of frozen dataclasses, one `WrappedStatistics` per view (`"all"` plus one per year), including the `highlights` and the optional `taste` (`None` without genre columns).
- `browser.py`: `Session`, the JSON-in/JSON-out facade the web worker calls (`load_path`, `load_demo`, `top_artists`, `report(top_n, tags_json)`). Keep its surface to strings.
- `sample.py`: the fictional demo history used by `--demo`, the web demo and the tests.
- **pandas versions:** the browser runs Pyodide's pandas (3.0.x). Keep the code compatible with pandas 2.2+ and 3.x, and avoid deprecated APIs.

### `tui/src/spotify_wrapped/`
Textual app (`tui/app.py`, widgets in `tui/widgets.py`, styles in `tui/wrapped.tcss`) and `cli.py`.
- Each tab is a `ViewPane` with its own accent (`accent_variable`).
- Charts subclass `ThemedWidget`. They get `progress` (0→1, animated on mount and on tab switch) and `accent()`.
- Respect `app.animation_level == "none"`.
- `tui` depends on `core` through a uv path source.

### `web/src/`
- `engine/worker.ts` loads Pyodide from the same origin, installs the core wheel, writes the uploaded files into Pyodide's file system and calls `Session`. It also runs the MusicBrainz lookup (opt-in, 1.1 s rate limit, Cache Storage `musicbrainz-v1`).
- `engine/client.ts` is the typed promise API. It waits for service-worker control on the first visit, so the runtime gets cached for offline use.
- `store.ts` holds the job, report and keep-on-device state (IndexedDB via `storage.ts`).
- `router.tsx` defines the TanStack Router routes over hash history:
  - `/` is the start page.
  - `/analyzing` shows the progress.
  - `/report/$section` shows one section, with `?view=<year>`.
- `report/sections.tsx` holds the sections. Each one sets its accent via a `tone-*` class (`--wrapped-accent`). Charts use `AnimatedChart` (`motion.tsx`).
- `sw.ts` (vite-plugin-pwa, injectManifest) does three things:
  - Precaches the app shell.
  - Serves `/pyodide/` and `/py/` cache-first.
  - Handles the Android share target.
- **Responsiveness:**
  - `useIsWide` (≥900px) switches between the top nav and the bottom tab bar.
  - `useIsNarrow` (<640px) switches heatmaps to their compact layout and charts to single-column grids.
  - All motion must respect `prefers-reduced-motion`.
- `types.ts` mirrors the Python dataclasses; keep both in sync.

## Data

Never commit personal streaming data; use the demo data (`--demo`, `spotify_wrapped_core.sample`, the web app's demo button) for examples, tests and screenshots. `*.json`, `my_spotify_data/`, `data/` and `out/` are gitignored. The web app must never send user data anywhere; the only allowed outbound requests are the opt-in MusicBrainz lookups of artist names.
