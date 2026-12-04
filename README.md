# My Spotify Wrapped

I created this project because a good friend of mine was not satisfied with the content of 2022's Spotify Wrapped.
It turns the data Spotify gathers about you into your own Wrapped, whenever you like. There are two apps:

- **The web app** runs in any browser on your phone, tablet or laptop, and can be installed like an app. Nothing to set up: open it and choose the ZIP file Spotify sent you.
- **The terminal app** is a desktop client for people who live in the terminal.

Both use the personal data export you can request from Spotify on your [privacy page](https://www.spotify.com/account/privacy/) at any time (thanks to the European GDPR), and both compute exactly the same statistics with the same code.

**Your data stays on your device.** The web app has no server: the statistics are computed by Python running *inside your browser* (WebAssembly). Your export is never uploaded anywhere.

| Web app | On your phone | Terminal app |
| --- | --- | --- |
| ![Web app: start page](docs/web-start.png) | ![Web app on a phone](docs/web-phone.png) | ![Terminal UI](docs/tui-overview.png) |
| ![Web app: overview](docs/web-overview.png) | ![Web app on a phone: habits](docs/web-phone-habits.png) | ![Terminal UI, habits](docs/tui-habits.png) |

![Web app: taste in dark mode](docs/web-taste.png)

## What you get

- Totals: streams, listening time, artists, tracks, active days and your longest daily streak
- Highlights: top artist and track, biggest day, your "listening personality" and more
- Rankings: top artists, tracks and albums by streams or by listening time, plus the least streamed artists
- Timeline: streams per week and month and your biggest days
- Habits: hour of day, day of week and a weekday × hour heatmap
- Taste (optional genre lookup): a genre pie chart, your *atzig / fotzig / mausig* holy trinity as a radar chart, a mood (happy ↔ sad) heatmap by weekday and hour, and which genres you play at which hour
- A view for all time and for every single year

## Get your data

1. Open your [Spotify privacy settings](https://www.spotify.com/account/privacy/) and request your data.
2. **Account data** covers the last year and arrives within a few days. **Extended streaming history** covers your whole Spotify life and takes up to 30 days. Both work.
3. Spotify emails you a ZIP file (`my_spotify_data.zip`). You don't need to unpack it.

## The web app

Open the app, choose the ZIP and press **Show my Wrapped**. Or press **Try it with demo data** to look around first.

- **Private.** Python and pandas run inside your browser. The app only ever contacts its own website (to load itself) and, if you turn on the genre lookup, MusicBrainz; the page's Content Security Policy enforces this for the page.
- **Works offline.** After the first visit (which downloads about 20 MB of Python runtime, cached afterwards) the app also works without a connection.
- **Installable** (PWA): use *Install* in Chrome or Edge, or *Share → Add to Home Screen* on iPhone and iPad. When installed, you can open an export directly from your files ("Open with") or share the ZIP to the app on Android.
- **Phone, tablet and laptop.**
  - Phones get a tab bar at the bottom and charts that fit the narrow screen.
  - Laptops get the navigation at the top.
  - The site follows your light/dark setting and your "reduce motion" setting.
- **Keep or forget.** By default nothing is stored; close the tab and it's gone. With *Keep this report on this device*, the computed statistics (never your export) are saved in your browser so you can open them again later.

The app is published with GitHub Pages (see [Deployment](#deployment)). You can also run it locally; see [Development](#development).

## The terminal app

1. [Install uv](https://docs.astral.sh/uv/getting-started/installation/) and clone this repository.
2. Run it with your export. `--data` takes the ZIP, the unpacked folder or a single JSON file:

```bash
cd tui
```

```bash
uv run spotify-wrapped tui --data ~/Downloads/my_spotify_data.zip
```

Replace `--data …` with `--demo` to use a generated, fictional history.

| Command | What it does |
| --- | --- |
| `spotify-wrapped tui` | Interactive terminal UI. Keys: `1`–`6` switch tabs (replaying their animations), `[` / `]` switch the year, `t` toggles light/dark, `q` quits. |
| `spotify-wrapped tui --serve` | The same terminal UI, served in your browser (via textual-serve) on port 8000. |
| `spotify-wrapped json` | Prints (or with `-o` writes) the raw statistics as JSON. |

Options:

| Option | Effect |
| --- | --- |
| `--year 2024` | Opens a specific year. |
| `--top 20` | Changes the length of the rankings. |
| `--timezone Europe/Berlin` | Sets the timezone used for hours and days. The default is your computer's timezone. |

Charts grow in and numbers count up. To turn the motion off, set `TEXTUAL_ANIMATIONS=none`.

## Genres, mood and the holy trinity

Spotify's export contains no genres, so the Taste statistics need them from somewhere else. Both apps can look up the genres of your most played artists on [MusicBrainz](https://musicbrainz.org), a free music encyclopedia.

- **Opt-in only:**
  - In the web app, turn on **Look up genres**.
  - In the terminal, add `--genres` (`--genre-artists N` sets how many artists, 250 by default).
- **Only artist names are sent.**
- **Rate limited and cached.** MusicBrainz allows one request per second, so the first lookup takes a few minutes. Results are cached in your browser or in `~/.cache/spotify-wrapped/`, so later runs are instant. In the web app you can skip the rest of a running lookup.
- **Bring your own genres (terminal app):** `--genres my_genres.json` with `{"Artist": "Hip-Hop & Rap", "Other artist": ["dream pop", "sad"]}`. Each artist gets a genre name or a list of tags.

The tags are folded into 13 genres (see `core/src/spotify_wrapped_core/genres.py`). Each genre has a typical *happiness* (valence) and a profile for the trinity of [atzigfotzigmausig.de](https://atzigfotzigmausig.de/):

- **atzig**: rowdy party energy (Techno, Schlager, Metal …), plus a bonus for listening on Friday and Saturday nights
- **fotzig**: sassy, self-confident attitude (Rap, R&B, Reggaeton, diva pop …), plus a bonus for impatiently skipping songs
- **mausig**: soft, cosy and dreamy (Indie, singer-songwriter, classical …), plus a bonus for Sundays and early mornings

These are estimates per artist genre, not per song.

## How it is built

One Python core holds all the business logic. The terminal app runs it natively. The web app runs the very same code in the browser with [Pyodide](https://pyodide.org) (CPython and pandas compiled to WebAssembly) inside a Web Worker.

```
core/                       spotify-wrapped-core: the shared business logic (Python, pandas)
├── src/spotify_wrapped_core/
│   ├── loader.py           reads both Spotify export formats (JSON files or the ZIP)
│   ├── statistics.py       ALL processing: builds a Report (plain dataclasses, JSON serializable)
│   ├── genres.py           genre taxonomy with mood and atzig/fotzig/mausig profiles
│   ├── enrich.py           genre lookup per artist (MusicBrainz or a JSON file)
│   ├── sample.py           the fictional demo history
│   └── browser.py          the small JSON-in/JSON-out API the web app calls
└── tests/
tui/                        my-spotify-wrapped: the terminal app (Textual) + `spotify-wrapped` CLI
web/                        the web app: React, Meta Astryx, TanStack Router + Charts, PWA
├── scripts/prepare-python.mjs   builds the core wheel, self-hosts Pyodide + pandas in public/
└── src/
    ├── engine/             Web Worker running Pyodide + the core, and its typed client
    ├── pages/              start, progress and report pages (routes in router.tsx)
    ├── report/             the report sections
    └── sw.ts               service worker (offline, share target)
```

Both apps only display what `statistics.py` computed, so they always show the same numbers. CI checks this: it runs the core in Pyodide and compares the report with native Python. `web/src/types.ts` mirrors the Python dataclasses.

### Development

Python (from `core/` and from `tui/`):

```bash
uv run pytest
```

```bash
uv run mypy
```

Web app (needs Node.js 22+ and uv):

```bash
cd web && npm install
```

```bash
npm run dev
```

`npm run dev` and `npm run build` first run `prepare-python`. It builds the core as a wheel and copies the Pyodide runtime with pandas into `web/public/`, downloading the packages once. Then `npm run test:python` runs the core in Pyodide (Node) and checks that it matches native Python.

### Deployment

`.github/workflows/pages.yml` builds the web app and publishes it to GitHub Pages on every push to `main`. Enable it once under *Settings → Pages → Source: GitHub Actions*. The site is fully static, so any static host works: run `BASE_PATH=/your/path/ npm run build` and upload `web/dist`.

## Upcoming
- [ ] Executable of the terminal app for every major operating system
