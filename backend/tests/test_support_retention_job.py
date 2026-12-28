"""Scheduled support retention must not interrupt notification delivery."""
from pathlib import Path
from unittest.mock import AsyncMock

import pytest

from backend import notification_job as job
from backend.services.notifications import NotificationService
from backend.storage import SqliteDatabase


@pytest.mark.anyio
async def test_support_cleanup_failure_does_not_stop_notifications(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    service = NotificationService(SqliteDatabase(str(tmp_path / "notifications.db")))
    await service.init_db()
    cleanup = AsyncMock(side_effect=RuntimeError("fixture failure"))
    monkeypatch.setattr(job, "notification_service", service)
    monkeypatch.setattr(job, "prune_support_conversations", cleanup)
    monkeypatch.setattr(job, "email_configured", lambda: False)
    monkeypatch.setattr(job, "now_seconds", lambda: 2_000_000_000)
    await job.run_notifications()
    cleanup.assert_awaited_once_with(service.database, 2_000_000_000)
    assert await service.database.fetch_one("SELECT cursor FROM notification_scan WHERE id=1") is not None
