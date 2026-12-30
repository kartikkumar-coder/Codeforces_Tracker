"""The operator report reads only bounded categories and UTC day counts."""
import sqlite3
from contextlib import closing
from pathlib import Path
from typing import get_args

import pytest

from backend.services.product_feedback import Area, Category
from d1_fakes import d1_environment, migrated_connection
from scripts.report_feedback_themes import AREAS, CATEGORIES, day_number, report, theme_query

ROWS = [
    ("practice", "confusing", "private first", 1, day_number("2026-12-01")),
    ("practice", "confusing", "private second", 1, day_number("2026-12-02")),
    ("solve", "bug", "private third", 1, day_number("2026-12-02")),
    ("untrusted area", "untrusted category", "private fourth", 1, day_number("2026-12-02")),
    ("another untrusted area", "another untrusted category", "private fifth", 1, day_number("2026-12-02")),
    ("account", "missing", "outside range", 1, day_number("2026-12-03")),
    ("other", "other", "before range", 1, day_number("2026-11-30")),
]
INSERT = "INSERT INTO product_feedback(area,category,message,consent_version,created_day) VALUES (?,?,?,?,?)"


def test_report_is_read_only_and_does_not_read_text(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    assert set(AREAS) == set(get_args(Area))
    assert set(CATEGORIES) == set(get_args(Category))
    path = tmp_path / "snapshot.db"
    with closing(sqlite3.connect(path)) as db:
        db.execute("CREATE TABLE product_feedback(area TEXT,category TEXT,message TEXT,consent_version INTEGER,created_day INTEGER)")
        db.executemany(INSERT, ROWS)
        db.commit()
    original = path.read_bytes()
    connect = sqlite3.connect

    def guarded_connect(*args, **kwargs):
        db = connect(*args, **kwargs)
        db.set_authorizer(lambda action, table, column, *_: sqlite3.SQLITE_DENY
                          if action == sqlite3.SQLITE_READ and table == "product_feedback" and column == "message"
                          else sqlite3.SQLITE_OK)
        return db

    monkeypatch.setattr(sqlite3, "connect", guarded_connect)
    result = report(path, "2026-12-01", "2026-12-03")
    assert result["submissions"] == 5
    assert result["themes"] == [
        {"area": "practice", "category": "confusing", "submissions": 2},
        {"area": "unknown", "category": "unknown", "submissions": 2},
        {"area": "solve", "category": "bug", "submissions": 1},
    ]
    assert "private" not in str(result) and "untrusted" not in str(result)
    assert path.read_bytes() == original
    assert report(path, "2026-12-04", "2026-12-05")["themes"] == []
    with pytest.raises(FileNotFoundError):
        report(tmp_path / "missing.db", "2026-12-01", "2026-12-03")
    assert not (tmp_path / "missing.db").exists()


@pytest.mark.anyio
async def test_d1_query_matches_sqlite_and_groups_unknown_values() -> None:
    async with d1_environment(migrated_connection()) as db:
        for row in ROWS:
            await db.execute(INSERT, row)
        rows = await db.fetch_all(theme_query("2026-12-01", "2026-12-03"))
        assert [(row["area"], row["category"], row["submissions"]) for row in rows] == [
            ("practice", "confusing", 2), ("unknown", "unknown", 2), ("solve", "bug", 1),
        ]


@pytest.mark.parametrize(("start", "end"), [
    ("2026-12-03", "2026-12-03"), ("2026-12-04", "2026-12-03"),
    ("20261201", "2026-12-03"), ("1969-12-31", "2026-12-03"),
    ("2026-12-01'; DROP TABLE product_feedback;--", "2026-12-03"),
])
def test_query_rejects_invalid_bounds(start: str, end: str) -> None:
    with pytest.raises(ValueError):
        theme_query(start, end)
