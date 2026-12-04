"""The facade the web app calls in the browser (via Pyodide)."""

import io
import json
import zipfile

import pytest

from spotify_wrapped_core.browser import Session, musicbrainz_url, parse_musicbrainz
from spotify_wrapped_core.sample import generate_records

MIN = 60_000


def zipped(records):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("MyData/StreamingHistory_music_0.json", json.dumps(records))
    return buffer.getvalue()


def test_session_from_zip_with_fetched_tags():
    records = [{"endTime": f"2024-03-0{d} 23:{m:02d}", "artistName": a, "trackName": f"{a} {m}", "msPlayed": 4 * MIN}
               for d in (1, 2) for m in range(10) for a in ("Raver", "Cosy")]
    session = Session()
    summary = json.loads(session.load([("my_spotify_data.zip", zipped(records))], "UTC"))
    assert summary["streams"] == 40 and summary["artists"] == 2 and not summary["has_genres"]
    assert json.loads(session.top_artists(1)) in (["Raver"], ["Cosy"])

    plain = json.loads(session.report(top_n=5))
    assert plain["views"]["all"]["taste"] is None
    tags = {"Raver": [["techno", 3]], "Cosy": [["folk", 1], ["sad", 1]], "Nobody": None}
    report = json.loads(session.report(top_n=5, tags_json=json.dumps(tags)))
    genres = [g["genre"] for g in report["views"]["all"]["taste"]["genres"]]
    assert sorted(genres) == ["Electronic & Dance", "Folk & Singer-Songwriter"]


def test_session_matches_native_numbers():
    from spotify_wrapped_core.loader import parse_records, normalize
    from spotify_wrapped_core.statistics import build_report

    records = generate_records(days=60)
    session = Session()
    session.load([("Streaming_History_Audio_0.json", json.dumps(records).encode())], "Europe/Berlin")
    native = build_report(normalize(parse_records(records), "Europe/Berlin")).to_json()
    assert session.report() == native


def test_demo_session_has_taste():
    session = Session()
    assert json.loads(session.load_demo("UTC"))["has_genres"]
    assert json.loads(session.report())["views"]["all"]["taste"] is not None


def test_report_before_load_fails():
    with pytest.raises(RuntimeError):
        Session().report()


def test_musicbrainz_helpers():
    assert musicbrainz_url("AC/DC").startswith("https://musicbrainz.org/ws/2/artist/?query=")
    result = {"artists": [{"name": "Alpha", "score": 90, "tags": [{"name": "dream pop", "count": 2}]}]}
    assert json.loads(parse_musicbrainz("alpha", json.dumps(result))) == [["dream pop", 2]]
    assert json.loads(parse_musicbrainz("Beta", json.dumps(result))) is None


def test_session_load_path(tmp_path):
    (tmp_path / "0-Streaming_History_Audio_0.json").write_text(json.dumps(generate_records(days=10)))
    (tmp_path / "1-cover.jpg").write_bytes(b"\xff\xd8")
    summary = json.loads(Session().load_path(str(tmp_path), "UTC"))
    assert summary["streams"] > 0
