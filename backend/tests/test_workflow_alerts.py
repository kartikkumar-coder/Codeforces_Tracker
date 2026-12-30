"""Verify opt-in incident delivery without contacting an email provider."""
import asyncio
import json
import logging
from pathlib import Path

import pytest

from backend.services import workflow_alerts as alerts
from backend.services.workflow_schema import WORKFLOW_SCHEMA
from backend.services.workflow_watchdog import (
    INCIDENT_RETENTION_SECONDS, record_workflow_incidents,
)
from backend.storage import Database, D1Database, SqliteDatabase
from backend.tests.d1_fakes import FakeD1Binding, migrated_connection


def test_alert_configuration_is_explicit(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("WORKFLOW_ALERT_EMAIL", raising=False)
    monkeypatch.setattr(alerts, "email_configured", lambda: True)
    assert alerts.alert_recipient() is None
    for address in ("", "not-an-email", "a@example.com,b@example.com", "A <a@example.com>", "a@example.com\\nBcc:b@example.com"):
        monkeypatch.setenv("WORKFLOW_ALERT_EMAIL", address)
        assert alerts.alert_recipient() is None
    monkeypatch.setenv("WORKFLOW_ALERT_EMAIL", "operator@example.com")
    assert alerts.alert_recipient() == "operator@example.com"
    monkeypatch.setattr(alerts, "email_configured", lambda: False)
    assert alerts.alert_recipient() is None


@pytest.mark.anyio
@pytest.mark.parametrize("backend", ["sqlite", "d1"])
async def test_delivery_retries_deduplicates_and_cleans_up(
    backend: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture,
) -> None:
    connection = migrated_connection() if backend == "d1" else None
    database: Database = D1Database(FakeD1Binding(connection)) if connection else SqliteDatabase(str(tmp_path / "alerts.db"))
    if not connection:
        await database.init_schema(WORKFLOW_SCHEMA)
    calls: list[tuple[str, str]] = []
    fail = True

    async def send(recipient: str, subject: str, text: str, key: str) -> None:
        calls.append((recipient, key))
        if fail:
            raise RuntimeError("private provider response")

    monkeypatch.setattr(alerts, "alert_recipient", lambda: "operator@example.com")
    monkeypatch.setattr(alerts, "send_email", send)

    async def observe(at: int, outcome: str) -> None:
        await record_workflow_incidents(database, [{"workflow": "operational", "outcome": outcome}], at)

    try:
        with caplog.at_level(logging.INFO, logger="cf_tracker.operations"):
            await observe(1000, "overdue")
            await asyncio.gather(alerts.deliver_workflow_alerts(database, 1000),
                                 alerts.deliver_workflow_alerts(database, 1000))
            assert len(calls) == 1
            await alerts.deliver_workflow_alerts(database, 1899)
            assert len(calls) == 1
            await alerts.deliver_workflow_alerts(database, 1900)
            assert len(calls) == 2 and calls[0] == calls[1]
            fail = False
            await alerts.deliver_workflow_alerts(database, 3699)
            assert len(calls) == 2
            await alerts.deliver_workflow_alerts(database, 3700)
            await alerts.deliver_workflow_alerts(database, 10000)
            assert len(calls) == 3 and calls[0] == calls[2]
            await observe(11000, "fresh")
            await alerts.deliver_workflow_alerts(database, 11000)
            assert len(calls) == 3
            await observe(12000, "unavailable")
            await alerts.deliver_workflow_alerts(database, 12000)
            assert len(calls) == 4 and calls[3][1] != calls[0][1]
            await observe(INCIDENT_RETENTION_SECONDS + 11001, "fresh")
        rows = await database.fetch_all("SELECT started_at FROM workflow_alert_deliveries ORDER BY started_at")
        assert [r["started_at"] for r in rows] == [12000]
        events = [json.loads(record.message) for record in caplog.records]
        assert [event["outcome"] for event in events if event["event"] == "workflow_alert"] == [
            "delivery_error", "delivery_error", "sent", "sent",
        ]
        assert "operator@example.com" not in caplog.text and "private provider response" not in caplog.text
    finally:
        if connection:
            connection.close()


@pytest.mark.anyio
async def test_disabled_and_storage_failure_do_not_send(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    database = SqliteDatabase(str(tmp_path / "missing.db"))

    async def forbidden(*args: object) -> None:
        pytest.fail("Unexpected email")

    monkeypatch.setattr(alerts, "send_email", forbidden)
    monkeypatch.setattr(alerts, "alert_recipient", lambda: None)
    await alerts.deliver_workflow_alerts(database, 1000)
    monkeypatch.setattr(alerts, "alert_recipient", lambda: "operator@example.com")
    await alerts.deliver_workflow_alerts(database, 1000)
