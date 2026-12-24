from loglens.cli import main
from loglens.explain import Explanation
from loglens.parser import ErrorGroup
from loglens.report import to_markdown


def test_groups_without_ai_and_saves_report(tmp_path, capsys):
    log, report = tmp_path / "e.log", tmp_path / "r.md"
    log.write_text("ERROR a 1\nERROR a 2\n", encoding="utf-16")  # as PowerShell writes it
    assert main([str(log), "--no-ai", "-o", str(report)]) == 0
    assert "2x  a 1" in capsys.readouterr().out
    assert "Seen 2 times (log line 1, 2)." in report.read_text(encoding="utf-8")


def test_missing_file_and_missing_key(tmp_path, capsys, monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    assert main([str(tmp_path / "none.log")]) == 2
    log = tmp_path / "e.log"
    log.write_text("ERROR a")
    assert main([str(log)]) == 2
    assert "OPENAI_API_KEY" in capsys.readouterr().err


def test_report_escapes_log_and_model_text():
    group = ErrorGroup("Error: <img src=x> *hi*", "```\ninside", [1])
    text = to_markdown([group], [Explanation(explanation="a <b>", likely_cause="b", suggested_fix="c")])
    assert "\\<img src=x\\>" in text and "a \\<b\\>" in text
    assert "````text\n```\ninside\n````" in text
