"""Scheduled throttle cleanup is bounded and equivalent on SQLite and D1."""
from __future__ import annotations

from contextlib import closing
from pathlib import Path
from unittest.mock import AsyncMock

import anyio
import pytest

import backend.notification_job as job
from backend.services.auth_retention import BATCH_SIZE, RETENTION_SECONDS, prune_auth_limits
from backend.services.notifications import NotificationService
from backend.storage import Database, SqliteDatabase
from d1_fakes import d1_environment, migrated_connection

NOW = 1_800_000_000


async def exercise(database: Database) -> None:
    assert await prune_auth_limits(database, NOW) == (0, 0)
    for table in ("login_attempt_limits", "password_reset_limits"):
        await database.execute_many(
            f"INSERT INTO {table}(bucket,window_start,hits) VALUES (?,?,1)",
            [(f"old-{i}", NOW - RETENTION_SECONDS - 1) for i in range(BATCH_SIZE + 5)]
            + [("boundary", NOW - RETENTION_SECONDS), ("recent", NOW - 1)],
        )
    assert await prune_auth_limits(database, NOW) == (BATCH_SIZE, BATCH_SIZE)
    assert await prune_auth_limits(database, NOW) == (5, 5)
    assert await prune_auth_limits(database, NOW) == (0, 0)
    for table in ("login_attempt_limits", "password_reset_limits"):
        rows = await database.fetch_all(f"SELECT bucket FROM {table} ORDER BY bucket")
        assert [row["bucket"] for row in rows] == ["boundary", "recent"]


def test_bounded_throttle_cleanup_on_sqlite_and_d1(tmp_path: Path) -> None:
    async def run() -> None:
        await exercise(SqliteDatabase(str(tmp_path / "retention.db")))
        with closing(migrated_connection()) as connection:
            async with d1_environment(connection) as database:
                await exercise(database)
    anyio.run(run)


@pytest.mark.anyio
async def test_scheduled_cleanup_failure_does_not_stop_notifications(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    service = NotificationService(SqliteDatabase(str(tmp_path / "notifications.db")))
    await service.init_db()
    cleanup = AsyncMock(side_effect=RuntimeError("fixture failure"))
    monkeypatch.setattr(job, "notification_service", service)
    monkeypatch.setattr(job, "prune_auth_limits", cleanup)
    monkeypatch.setattr(job, "email_configured", lambda: False)
    monkeypatch.setattr(job, "now_seconds", lambda: NOW)
    await job.run_notifications()
    cleanup.assert_awaited_once_with(service.database, NOW)
    assert await service.database.fetch_one("SELECT cursor FROM notification_scan WHERE id=1") is not None
