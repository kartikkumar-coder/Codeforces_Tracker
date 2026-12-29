"""Retention batches and lag agree on SQLite and the D1 adapter."""
from contextlib import closing
from pathlib import Path

import anyio
import pytest

import backend.services.notification_retention as retention
from backend.services.notifications import NotificationService
from backend.services.support_conversations import prune_support_conversations
from backend.services.support_schema import SUPPORT_SCHEMA
from backend.storage import Database, SqliteDatabase
from d1_fakes import d1_environment, migrated_connection, seed_accounts

NOW = 2_000_000_000


async def exercise(database: Database) -> None:
    await seed_accounts(database, "owner")
    await NotificationService(database).init_db()
    await database.init_schema(SUPPORT_SCHEMA)
    cutoff = NOW - retention.NOTIFICATION_RETENTION_SECONDS
    await database.execute_many(
        "INSERT INTO notifications(id,user_id,kind,title,body,href,created_at,email_state) VALUES (?,?,?,?,?,?,?,?)",
        [(f"n-{i:04}", "owner", "test", "Title", "Body", "/", cutoff - 1000 + i, "none") for i in range(503)]
        + [("pending", "owner", "test", "Title", "Body", "/", cutoff - 2000, "pending"),
           ("feature", "owner", "new_features", "Title", "Body", "/", cutoff - 2000, "none"),
           ("boundary", "owner", "test", "Title", "Body", "/", cutoff, "none")],
    )
    assert await retention.prune_notifications(database, NOW) == 500
    assert await database.fetch_one("SELECT 1 FROM notifications WHERE id='n-0499'") is None
    assert await database.fetch_one("SELECT 1 FROM notifications WHERE id='n-0500'") is not None
    assert await retention.prune_notifications(database, NOW) == 3
    assert await retention.prune_notifications(database, NOW) == 0
    assert len(await database.fetch_all("SELECT id FROM notifications")) == 3

    await database.execute_many(
        "INSERT INTO support_conversations VALUES (?,?,?,?,?,?,?,?,?,?)",
        [(f"s-{i}", "owner", f"request-{i}", "hash", "other", "Subject", "closed", 1, 1,
          NOW - retention.SUPPORT_RETENTION_SECONDS - 60) for i in range(26)],
    )
    assert await prune_support_conversations(database, NOW) == 25
    await retention.report_support_retention(database, NOW, 25)
    assert await prune_support_conversations(database, NOW) == 1
    await retention.report_support_retention(database, NOW, 1)


def test_bounded_cleanup_and_lag_on_both_adapters(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    events: list[tuple[str, int, int | None]] = []
    monkeypatch.setattr(retention, "retention_event", lambda *args: events.append(args))

    async def run() -> None:
        await exercise(SqliteDatabase(str(tmp_path / "retention.db")))
        with closing(migrated_connection()) as connection:
            async with d1_environment(connection) as database:
                await exercise(database)

    anyio.run(run)
    assert events == [("notifications", 500, 500), ("notifications", 3, None), ("notifications", 0, None),
                      ("support", 25, 60), ("support", 1, None)] * 2
