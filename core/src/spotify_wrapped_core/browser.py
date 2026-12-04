"""A small JSON-in / JSON-out facade for the web app.

The web app runs this package in the browser with Pyodide (WebAssembly), in a
Web Worker. Keeping the boundary to plain strings and bytes makes the
JavaScript side simple and avoids leaking Python objects (proxies) into it.

Typical flow::

    session = Session()
    session.load([("my_spotify_data.zip", b"...")], "Europe/Berlin")
    session.top_artists(250)             # -> JSON list, only if genres are wanted
    # ... the browser fetches each musicbrainz_url(artist) itself ...
    session.report(top_n=10, tags_json='{"Artist": [["techno", 3]]}')  # -> report JSON
"""

from __future__ import annotations

import json
from collections.abc import Iterable

import pandas as pd

from .enrich import apply_genres, genres_from_tags, musicbrainz_query_url, tags_from_search, top_artists
from .loader import ExportFile, load_export, load_streams
from .sample import demo_streams
from .statistics import build_report


class Session:
    """Holds the loaded streams between calls, so the export is parsed only once."""

    def __init__(self) -> None:
        self.frame: pd.DataFrame | None = None
        self.has_genres = False

    def load(self, files: Iterable[ExportFile], timezone: str | None = None) -> str:
        """Parse the export; returns a short JSON summary (number of streams, date range)."""
        self.frame = load_export(((str(n), bytes(c)) for n, c in files), timezone or None)
        self.has_genres = False
        return self._summary()

    def load_path(self, path: str, timezone: str | None = None) -> str:
        """Parse the export files the browser wrote into Pyodide's in-memory file system."""
        self.frame = load_streams(path, timezone or None)
        self.has_genres = False
        return self._summary()

    def load_demo(self, timezone: str | None = None) -> str:
        self.frame = demo_streams(timezone or "UTC")
        self.has_genres = True
        return self._summary()

    def _summary(self) -> str:
        frame = self._require()
        first = frame["played_at"].min() if len(frame) else None
        last = frame["played_at"].max() if len(frame) else None
        return json.dumps({
            "streams": int(len(frame)),
            "artists": int(frame["artist"].nunique()),
            "first": first.isoformat() if first is not None else None,
            "last": last.isoformat() if last is not None else None,
            "has_genres": self.has_genres,
        })

    def _require(self) -> pd.DataFrame:
        if self.frame is None:
            raise RuntimeError("No streaming history loaded")
        return self.frame

    def top_artists(self, limit: int) -> str:
        """The most played artists, whose genres are worth looking up (JSON list)."""
        return json.dumps(top_artists(self._require(), limit))

    def report(self, top_n: int = 10, tags_json: str | None = None) -> str:
        """Compute the report JSON; ``tags_json`` maps artists to fetched tags or ``null``."""
        frame = self._require()
        if tags_json and not self.has_genres:
            tags = json.loads(tags_json)
            frame = apply_genres(frame, genres_from_tags(tags))
        return build_report(frame, top_n=top_n).to_json()


def musicbrainz_url(artist: str) -> str:
    return musicbrainz_query_url(artist)


def parse_musicbrainz(artist: str, result_json: str) -> str:
    """The tags of ``artist`` from a MusicBrainz search response (JSON list or ``null``)."""
    return json.dumps(tags_from_search(artist, json.loads(result_json)))
