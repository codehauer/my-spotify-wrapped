import json

from spotify_wrapped.cli import main
from spotify_wrapped_core.sample import write_sample_export

MIN = 60_000


def stream(end, artist, ms=4 * MIN):
    return {"endTime": end, "artistName": artist, "trackName": f"{artist} song", "msPlayed": ms}


def test_cli_with_genre_file(tmp_path, capsys):
    streams = [stream(f"2024-03-0{d} {h:02d}:30", "Raver") for d in (1, 2) for h in (22, 23, 0, 1)]
    (tmp_path / "StreamingHistory0.json").write_text(json.dumps(streams))
    (tmp_path / "genres.json").write_text(json.dumps({"Raver": ["techno"]}))
    assert main(["json", "--data", str(tmp_path / "StreamingHistory0.json"), "--timezone", "UTC",
                 "--genres", str(tmp_path / "genres.json")]) == 0
    data = json.loads(capsys.readouterr().out)
    assert data["views"]["all"]["taste"]["trinity"]["dominant"] == "atzig"


def test_cli_json_from_export_folder(tmp_path, capsys):
    write_sample_export(tmp_path, days=30)
    assert main(["json", "--data", str(tmp_path), "--timezone", "UTC"]) == 0
    assert json.loads(capsys.readouterr().out)["views"]["all"]["overview"]["total_streams"] > 0


def test_cli_reports_missing_data(tmp_path, capsys):
    assert main(["json", "--data", str(tmp_path / "missing")]) == 1
    assert "error:" in capsys.readouterr().err
