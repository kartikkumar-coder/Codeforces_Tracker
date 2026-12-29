"""The support report reads only aggregate timing from a synthetic snapshot."""
import sqlite3
from contextlib import closing
from pathlib import Path

import pytest

from scripts.report_support_objectives import report


def test_support_objectives_excludes_immature_and_future_replies(tmp_path: Path) -> None:
    path = tmp_path / "snapshot.db"
    with closing(sqlite3.connect(path)) as db:
        db.executescript("""CREATE TABLE support_conversations(id TEXT, created_at INTEGER);
            CREATE TABLE support_messages(conversation_id TEXT, author TEXT, created_at INTEGER);
            INSERT INTO support_conversations VALUES ('a',0),('b',10),('c',172790),('outside',200000);
            INSERT INTO support_messages VALUES ('a','support',60),('a','support',120),
              ('b','user',20),('b','support',300000),('c','support',172795);""")
    result = report(path, "1970-01-01T00:00:00Z", "1970-01-03T04:00:00Z", "1970-01-03T04:00:00Z")
    assert result["conversations"] == 3
    assert result["answered"] == 2
    assert result["unanswered"] == 1
    assert result["matureConversations"] == 2
    assert result["matureWithin48Hours"] == 1
    assert result["within48HoursFraction"] == .5
    assert result["answeredP95Seconds"] == 60
    assert result["oldestUnansweredSeconds"] == 187190
    assert "outside" not in str(result)


def test_support_report_rejects_bad_windows_and_missing_snapshot(tmp_path: Path) -> None:
    with pytest.raises(ValueError):
        report(tmp_path / "missing.db", "2026-01-01", "2026-01-02", "2026-01-03")
    with pytest.raises(FileNotFoundError):
        report(tmp_path / "missing.db", "2026-01-01T00:00:00Z", "2026-01-02T00:00:00Z", "2026-01-03T00:00:00Z")
    assert not (tmp_path / "missing.db").exists()
