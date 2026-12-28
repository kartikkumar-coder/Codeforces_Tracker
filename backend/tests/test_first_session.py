"""Consent, deduplication, retention and adapter parity for Practice measurement."""
from __future__ import annotations

import asyncio
import hashlib
import logging
import runpy
import sqlite3
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import backend.routes.first_session as routes
import backend.services.first_session as service_module
from backend.services.first_session import (
    CLOCK_SKEW_SECONDS, LOCAL_LIMIT, MAX_BODY, RETENTION_SECONDS, SESSION_SECONDS, FirstSessionService,
    LocalMeasurementLimiter, MeasurementInput,
)
from backend.storage import SqliteDatabase
from d1_fakes import d1_environment, migrated_connection
from main import app

NOW = 1_800_000_000
def token_at(now: int, suffix: str = "a") -> str:
    return "v2" + f"{now:08x}" + suffix * 56


TOKEN = token_at(NOW)
URL = "/api/general/first-session"
VALID = {"session": TOKEN, "event": "started", "consent": True}


def event(name: str, token: str = TOKEN) -> MeasurementInput:
    return MeasurementInput.model_validate({**VALID, "event": name, "session": token})


@pytest.mark.anyio
async def test_sqlite_d1_dedup_revocation_expiry_and_retention(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(service_module, "GLOBAL_LIMIT", 3)

    async def exercise(service: FirstSessionService) -> None:
        assert await service.record(event("started"), NOW)
        assert await service.record(event("started"), NOW + 1)
        assert await service.record(event("completed"), NOW + 2)
        assert await service.record(event("completed"), NOW + 3)
        assert not await service.record(event("completed", token_at(NOW, "b")), NOW + 3)
        assert not await service.record(event("completed"), NOW + SESSION_SECONDS + 1)
        assert await service.record(event("revoked", token_at(NOW, "b")), NOW + 4)
        assert not await service.record(event("started", token_at(NOW, "b")), NOW + 5)
        assert await service.record(event("revoked"), NOW + 6)
        assert not await service.record(event("completed"), NOW + 7)
        rows = await service.database.fetch_all("SELECT * FROM practice_first_sessions ORDER BY session_hash")
        assert len(rows) == 2
        assert all(row["revoked"] == 1 and row["completed"] == 0 for row in rows)
        assert all(row["session_hash"] != TOKEN for row in rows)
        assert sum(await asyncio.gather(*(service.reserve(NOW) for _ in range(8)))) == 3
        assert await service.reserve(NOW + 3600)
        assert await service.record(event("started", token_at(NOW + RETENTION_SECONDS + 10, "c")), NOW + RETENTION_SECONDS + 10)
        await service.prune(NOW + RETENTION_SECONDS + 10)
        remaining = await service.database.fetch_all("SELECT * FROM practice_first_sessions")
        assert len(remaining) == 1 and remaining[0]["revoked"] == 0
        assert await service.database.fetch_all("SELECT * FROM practice_measurement_windows") == []

    await exercise(FirstSessionService(SqliteDatabase(str(tmp_path / "first.db"))))
    async with d1_environment(migrated_connection()) as d1:
        await exercise(FirstSessionService(d1))


@pytest.mark.anyio
async def test_expired_revocation_cannot_be_replayed_after_pruning(tmp_path: Path) -> None:
    async def exercise(service: FirstSessionService) -> None:
        future = token_at(NOW + CLOCK_SKEW_SECONDS, "b")
        legacy = "d" * 64
        assert not await service.record(event("started", legacy), NOW)
        await service.database.execute(
            "INSERT INTO practice_first_sessions(session_hash,started_at,completed,revoked) VALUES (?,?,0,0)",
            (hashlib.sha256(legacy.encode()).hexdigest(), NOW),
        )
        assert await service.record(event("started", legacy), NOW)
        assert await service.revoke_existing(legacy)
        assert await service.record(event("revoked", future), NOW)
        await service.prune(NOW + SESSION_SECONDS + CLOCK_SKEW_SECONDS + 1)
        assert await service.database.fetch_all("SELECT * FROM practice_first_sessions") == []
        assert not await service.record(event("started", future), NOW + SESSION_SECONDS + CLOCK_SKEW_SECONDS + 1)
        assert not await service.record(event("started", legacy), NOW + SESSION_SECONDS + CLOCK_SKEW_SECONDS + 1)
        assert not await service.record(event("started", token_at(NOW + CLOCK_SKEW_SECONDS + 2)), NOW)
        assert await service.database.fetch_all("SELECT * FROM practice_first_sessions") == []

    await exercise(FirstSessionService(SqliteDatabase(str(tmp_path / "replay.db"))))
    async with d1_environment(migrated_connection()) as d1:
        await exercise(FirstSessionService(d1))


@pytest.fixture
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    service = FirstSessionService(SqliteDatabase(str(tmp_path / "api.db")))
    monkeypatch.setattr(routes, "first_session_service", service)
    monkeypatch.setattr(routes, "local_measurement_limiter", LocalMeasurementLimiter())
    monkeypatch.setattr(routes, "measurement_now", lambda: NOW)
    # Do not start the application lifespan against the configured database.
    client = TestClient(app, raise_server_exceptions=True)
    try:
        yield client, service
    finally:
        client.close()


def test_consent_privacy_and_limits(client, caplog: pytest.LogCaptureFixture) -> None:
    http, service = client
    caplog.set_level(logging.INFO, logger="backend.middleware")
    response = http.post(URL, json=VALID, headers={"Cookie": "private-cookie", "Referer": "https://example.test/private"})
    assert response.status_code == 204 and response.headers["cache-control"] == "no-store"
    assert "private-cookie" not in caplog.text and "private" not in caplog.text
    assert "Request: POST " + URL not in caplog.text
    rows = asyncio.run(service.database.fetch_all("SELECT * FROM practice_first_sessions"))
    assert len(rows) == 1 and rows[0]["completed"] == 0
    for change in ({"consent": False}, {"consent": 1}, {"event": "unknown"}, {"session": "bad"},
                   {"account_id": "private"}, {"handle": "private"}, {"code": "private"}):
        rejected = http.post(URL, json={**VALID, **change})
        assert rejected.status_code == 422 and "private" not in rejected.text
    assert http.post(URL + "?handle=private", json=VALID).status_code == 415
    assert http.post(URL, content=b"x" * (MAX_BODY + 1), headers={"Content-Type": "application/json"}).status_code == 413
    assert http.post(URL, content="text").status_code == 415
    assert http.post(URL, json={**VALID, "event": "revoked"}).status_code == 204
    assert http.post(URL, json=VALID).status_code == 409


def test_known_withdrawal_works_when_creation_quota_is_full(client, monkeypatch: pytest.MonkeyPatch) -> None:
    http, service = client
    monkeypatch.setattr(service_module, "GLOBAL_LIMIT", 1)
    assert http.post(URL, json=VALID).status_code == 204
    assert http.post(URL, json={**VALID, "event": "completed"}).status_code == 429
    assert http.post(URL, json={**VALID, "event": "revoked"}).status_code == 204
    assert http.post(URL, json={**VALID, "event": "revoked"}).status_code == 204
    assert http.post(URL, json={**VALID, "session": token_at(NOW, "b"), "event": "revoked"}).status_code == 429
    rows = asyncio.run(service.database.fetch_all("SELECT completed,revoked FROM practice_first_sessions"))
    assert len(rows) == 1 and rows[0]["completed"] == 0 and rows[0]["revoked"] == 1


def test_local_limit_expires_and_is_bounded() -> None:
    limiter = LocalMeasurementLimiter()
    assert all(limiter.allow("one", NOW) for _ in range(LOCAL_LIMIT))
    assert not limiter.allow("one", NOW)
    assert limiter.allow("one", NOW + 3600)


def test_report_uses_closed_cohorts_and_suppresses_small_groups() -> None:
    report = runpy.run_path(str(Path(__file__).resolve().parents[2] / "scripts/report-first-session.py"))
    start, end = report["report_window"](NOW, 7)
    assert end % 86400 == 0 and end <= NOW - SESSION_SECONDS and end - start == 7 * 86400
    with sqlite3.connect(":memory:") as db:
        db.executescript((Path(__file__).resolve().parents[2] / "migrations/0014_first_session.sql").read_text())
        rows = [(f"a{i}", start + 1, int(i < 4), 0) for i in range(10)]
        rows += [(f"b{i}", start + 86401, 1, 0) for i in range(9)]
        rows += [("revoked", start + 1, 1, 1), ("open", end, 1, 0)]
        db.executemany("INSERT INTO practice_first_sessions VALUES (?,?,?,?)", rows)
        result = db.execute(report["QUERY"], (start, end)).fetchall()
    assert len(result) == 1 and result[0][1:] == (10, 4, 40.0)
