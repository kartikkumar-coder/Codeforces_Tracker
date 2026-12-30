"""Exercise schedule heartbeats with isolated SQLite and D1 fixtures."""
import json
import logging
import time
from io import BytesIO
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest

from backend.services.workflow_schema import WORKFLOW_SCHEMA
from backend.services.workflow_watchdog import (
    INCIDENT_RETENTION_SECONDS, check_heartbeats, read_heartbeat_status, read_workflow_incidents,
    record_workflow_incidents, workflow_outcome,
)
from backend.storage import Database, D1Database, SqliteDatabase
from backend.tests.d1_fakes import FakeD1Binding, migrated_connection
from scripts.check_operational_alerts import evaluate
from scripts.record_workflow_heartbeat import (
    FRESH_OPERATIONAL_SQL, HEARTBEAT_SQL, MAX_OPERATIONAL_AGE_SECONDS, NoRedirect,
    ScheduleNotFresh, check, database_id, record, verify_operational,
)

@pytest.mark.parametrize(("stamp", "expected"), [
    (None, "overdue"), (100, "fresh"), (99, "overdue"), (501, "unavailable"),
    (-1, "unavailable"), (True, "unavailable"), ("100", "unavailable"),
])
def test_schedule_age(stamp: object, expected: str) -> None:
    assert workflow_outcome(stamp, now=200, max_age=100) == expected


@pytest.mark.anyio
@pytest.mark.parametrize("backend", ["sqlite", "d1"])
async def test_heartbeat_storage_and_expiry(backend: str, tmp_path: Path, caplog: pytest.LogCaptureFixture) -> None:
    database: Database
    if backend == "d1":
        connection = migrated_connection()
        database = D1Database(FakeD1Binding(connection))
    else:
        connection = None
        database = SqliteDatabase(str(tmp_path / "heartbeat.db"))
        await database.init_schema(WORKFLOW_SCHEMA)
    try:
        now = int(time.time())
        await database.execute(HEARTBEAT_SQL, ("operational",))
        await database.execute(HEARTBEAT_SQL, ("availability",))
        # Repeated and delayed writes cannot move the marker backwards.
        await database.execute("UPDATE workflow_heartbeats SET scheduled_at=? WHERE workflow=?", (now + 10, "operational"))
        await database.execute(HEARTBEAT_SQL, ("operational",))
        row = await database.fetch_one("SELECT scheduled_at FROM workflow_heartbeats WHERE workflow=?", ("operational",))
        assert row is not None and row["scheduled_at"] == now + 10
        await database.execute("UPDATE workflow_heartbeats SET scheduled_at=? WHERE workflow=?", (now - 70000, "availability"))
        statuses = await read_heartbeat_status(database, now + 10)
        assert [(row["workflow"], row["outcome"]) for row in statuses] == [
            ("operational", "fresh"), ("availability", "overdue"),
        ]
        with caplog.at_level(logging.INFO, logger="cf_tracker.operations"):
            await check_heartbeats(database, now + 10)
        events = [json.loads(r.message) for r in caplog.records]
        assert [(e["workflow"], e["outcome"]) for e in events] == [("operational", "fresh"), ("availability", "overdue")]
        alerts, _ = evaluate([events, events])
        assert "availability workflow schedule not confirmed fresh" in alerts
    finally:
        if connection is not None:
            connection.close()


@pytest.mark.anyio
async def test_storage_failure_is_bounded(tmp_path: Path, caplog: pytest.LogCaptureFixture) -> None:
    database = SqliteDatabase(str(tmp_path / "missing-schema.db"))
    with caplog.at_level(logging.INFO, logger="cf_tracker.operations"):
        await check_heartbeats(database, 100)
    events = [json.loads(r.message) for r in caplog.records]
    assert len(events) == 2
    assert all(e["outcome"] == "unavailable" and e["reason"] == "storage_error" for e in events)
    assert "no such table" not in caplog.text


@pytest.mark.anyio
@pytest.mark.parametrize("backend", ["sqlite", "d1"])
async def test_incident_transitions_ignore_replays_and_bound_retention(backend: str, tmp_path: Path) -> None:
    connection = migrated_connection() if backend == "d1" else None
    database: Database = D1Database(FakeD1Binding(connection)) if connection else SqliteDatabase(str(tmp_path / "incidents.db"))
    if not connection:
        await database.init_schema(WORKFLOW_SCHEMA)

    async def observe(at: int, outcome: str) -> None:
        await record_workflow_incidents(database, [{"workflow": "operational", "outcome": outcome}], at)

    try:
        await observe(100, "fresh")
        await observe(200, "overdue")
        await observe(200, "fresh")  # Same observation time cannot rewrite the first result.
        await observe(150, "fresh")  # Delayed reads cannot close a newer incident.
        assert await read_workflow_incidents(database) == [
            {"workflow": "operational", "startedAt": 200, "initialOutcome": "overdue", "recoveredAt": None},
        ]
        await observe(300, "fresh")
        await observe(250, "overdue")  # Delayed failures cannot reopen a recovered incident.
        await observe(400, "unavailable")
        assert await read_workflow_incidents(database) == [
            {"workflow": "operational", "startedAt": 400, "initialOutcome": "unavailable", "recoveredAt": None},
            {"workflow": "operational", "startedAt": 200, "initialOutcome": "overdue", "recoveredAt": 300},
        ]
        await observe(INCIDENT_RETENTION_SECONDS + 301, "unavailable")
        assert await read_workflow_incidents(database) == [
            {"workflow": "operational", "startedAt": 400, "initialOutcome": "unavailable", "recoveredAt": None},
        ]
        with pytest.raises(ValueError, match="Unknown workflow"):
            await record_workflow_incidents(database, [{"workflow": "other", "outcome": "fresh"}], 500)
    finally:
        if connection:
            connection.close()


def test_record_uses_fixed_bound_query_and_redacts_failures() -> None:
    response = MagicMock()
    response.__enter__.return_value = BytesIO(b'{"success":true,"result":[{"success":true}]}')
    opener = MagicMock()
    opener.open.return_value = response
    with patch("scripts.record_workflow_heartbeat.urllib.request.build_opener", return_value=opener):
        record("operational", "a" * 32, "fake-token", "00000000-0000-4000-8000-000000000001")
    request = opener.open.call_args.args[0]
    assert json.loads(request.data) == {"sql": HEARTBEAT_SQL, "params": ["operational"]}
    assert request.get_method() == "POST"
    response.__enter__.return_value.seek(0)
    with patch("scripts.record_workflow_heartbeat.urllib.request.build_opener", return_value=opener):
        check("a" * 32, "fake-token", "00000000-0000-4000-8000-000000000001")
    read_request = opener.open.call_args.args[0]
    assert json.loads(read_request.data) == {"sql": "SELECT workflow FROM workflow_heartbeats LIMIT 2", "params": []}
    assert NoRedirect().redirect_request(None, None, 302, "", {}, "https://example.test") is None
    with pytest.raises(ValueError, match="configuration"):
        record("other", "a" * 32, "fake-token", "00000000-0000-4000-8000-000000000001")
    opener.open.side_effect = OSError("private response")
    with patch("scripts.record_workflow_heartbeat.urllib.request.build_opener", return_value=opener):
        with pytest.raises(ValueError, match="Heartbeat query failed") as exc:
            record("operational", "a" * 32, "fake-token", "00000000-0000-4000-8000-000000000001")
    assert "private" not in str(exc.value)


def test_independent_operational_check_uses_the_same_age_policy() -> None:
    import sqlite3
    import time

    from backend.services.workflow_watchdog import WORKFLOW_MAX_AGE

    assert MAX_OPERATIONAL_AGE_SECONDS == WORKFLOW_MAX_AGE["operational"]
    with sqlite3.connect(":memory:") as database:
        database.execute("CREATE TABLE workflow_heartbeats (workflow TEXT PRIMARY KEY, scheduled_at INTEGER)")
        now = int(time.time())
        for stamp, expected in [(now, True), (now - 100, True), (now - 10810, False),
                                (now + 400, False), (None, False), ("invalid", False)]:
            database.execute("DELETE FROM workflow_heartbeats")
            database.execute("INSERT INTO workflow_heartbeats VALUES ('operational', ?)", (stamp,))
            assert bool(database.execute(FRESH_OPERATIONAL_SQL, ("operational",)).fetchall()) is expected
        assert not database.execute(FRESH_OPERATIONAL_SQL, ("availability",)).fetchall()


def test_independent_operational_check_requires_confirmed_read_result() -> None:
    with patch("scripts.record_workflow_heartbeat.query", return_value=[{"results": [{"fresh": 1}]}]) as query:
        verify_operational("a" * 32, "fake-token", "00000000-0000-4000-8000-000000000001")
        assert query.call_args.args[:2] == (FRESH_OPERATIONAL_SQL, ["operational"])
    results: tuple[list[dict[str, object]], ...] = ([], [{"results": []}], [{"results": None}], [{"results": [{"fresh": 0}]}])
    for result in results:
        with patch("scripts.record_workflow_heartbeat.query", return_value=result), pytest.raises(ScheduleNotFresh):
            verify_operational("a" * 32, "fake-token", "00000000-0000-4000-8000-000000000001")


def test_database_binding_resolution(tmp_path: Path) -> None:
    config = tmp_path / "wrangler.toml"
    config.write_text('[[d1_databases]]\nbinding="DB"\ndatabase_id="00000000-0000-4000-8000-000000000001"\n')
    assert database_id(config) == "00000000-0000-4000-8000-000000000001"
    config.write_text('[[d1_databases]]\nbinding="OTHER"\ndatabase_id="00000000-0000-4000-8000-000000000001"\n')
    with pytest.raises(ValueError):
        database_id(config)
