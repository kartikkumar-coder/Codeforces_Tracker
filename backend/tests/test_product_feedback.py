"""Privacy, abuse limits and retention for voluntary product feedback."""
from __future__ import annotations

import asyncio
import logging
import sqlite3
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import backend.routes.feedback as routes
from backend.services.product_feedback import (
    GLOBAL_LIMIT, GLOBAL_WINDOW, LOCAL_LIMIT, MAX_BODY_BYTES, MAX_LOCAL_BUCKETS, RECEIPT_SECONDS,
    FeedbackInput, FeedbackService, LocalFeedbackLimiter,
)
from backend.storage import row_as_int
from d1_fakes import d1_environment, migrated_connection
from main import app

VALID = {"area": "practice", "category": "confusing", "message": "The next step was unclear.", "consent": True}
NOW = 1_800_000_000


def test_receipt_migration_preserves_existing_feedback() -> None:
    migrations = Path(__file__).resolve().parents[2] / "migrations"
    with sqlite3.connect(":memory:") as connection:
        connection.executescript((migrations / "0012_product_feedback.sql").read_text(encoding="utf-8"))
        connection.execute(
            "INSERT INTO product_feedback(area,category,message,consent_version,created_day) VALUES (?,?,?,1,?)",
            ("practice", "bug", "existing fixture", NOW // 86400),
        )
        migration = (migrations / "0016_feedback_receipts.sql").read_text(encoding="utf-8")
        connection.executescript(migration)
        connection.executescript(migration)
        assert connection.execute("SELECT message FROM product_feedback").fetchall() == [("existing fixture",)]
        columns = connection.execute("PRAGMA table_info(feedback_receipts)").fetchall()
        assert [column[1] for column in columns] == ["token_hash", "payload_mac", "operation_id", "created_at"]
        assert connection.execute("SELECT * FROM feedback_receipts").fetchall() == []


@pytest.fixture
def feedback_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    from backend.storage import SqliteDatabase

    service = FeedbackService(SqliteDatabase(str(tmp_path / "feedback.db")))
    monkeypatch.setattr(routes, "feedback_service", service)
    monkeypatch.setattr(routes, "local_feedback_limiter", LocalFeedbackLimiter())
    monkeypatch.setattr(routes, "feedback_now", lambda: NOW)
    asyncio.run(service.init_db())
    client = TestClient(app, raise_server_exceptions=True)
    try:
        # Do not enter the application lifespan, which uses the configured database.
        yield client, service
    finally:
        client.close()


@pytest.mark.anyio
async def test_storage_limits_and_retention_on_sqlite_and_d1(tmp_path: Path) -> None:
    from backend.storage import SqliteDatabase

    async def exercise(service: FeedbackService) -> None:
        feedback = FeedbackInput.model_validate(VALID)
        attempts = await asyncio.gather(*(
            service.accept(feedback, NOW, f"{i:064x}") for i in range(GLOBAL_LIMIT + 3)
        ))
        assert attempts.count("accepted") == GLOBAL_LIMIT
        assert attempts.count("full") == 3
        assert await service.accept(feedback, NOW, f"{0:064x}") == "duplicate"
        changed = FeedbackInput.model_validate({**VALID, "message": "Different"})
        assert await service.accept(changed, NOW, f"{0:064x}") == "conflict"
        assert await service.accept(feedback, NOW + GLOBAL_WINDOW, f"{1000:064x}") == "accepted"
        assert await service.accept(feedback, NOW - 92 * 86400, f"{1001:064x}") == "accepted"
        await service.database.execute("DELETE FROM product_feedback WHERE created_day=?", (NOW // 86400,))
        assert await service.accept(feedback, NOW, f"{1002:064x}") == "full"
        assert await service.accept(feedback, NOW + GLOBAL_WINDOW, f"{1003:064x}") == "accepted"
        rows = await service.database.fetch_all("SELECT * FROM product_feedback ORDER BY id")
        assert len(rows) == 2
        await service.prune(NOW)
        rows = await service.database.fetch_all("SELECT area,category,message,consent_version,created_day FROM product_feedback")
        assert len(rows) == 1
        assert rows[0]["message"] == VALID["message"]
        assert rows[0]["consent_version"] == 1
        assert rows[0]["created_day"] == NOW // 86400
        receipts = await service.database.fetch_all("SELECT token_hash,payload_mac,operation_id,created_at FROM feedback_receipts")
        assert len(receipts) == GLOBAL_LIMIT + 2
        assert all(row_as_int(row, "created_at") >= NOW - RECEIPT_SECONDS for row in receipts)
        assert all(feedback.message not in str(tuple(row[key] for key in
                   ("token_hash", "payload_mac", "operation_id"))) for row in receipts)

    await exercise(FeedbackService(SqliteDatabase(str(tmp_path / "feedback.db"))))
    async with d1_environment(migrated_connection()) as d1:
        await exercise(FeedbackService(d1))


def test_retries_are_idempotent_and_changed_payload_is_rejected(feedback_client) -> None:
    client, service = feedback_client
    headers = {"X-Feedback-Submission": "ab" * 32}
    for _ in range(2):
        assert client.post("/api/general/feedback", json=VALID, headers=headers).status_code == 201
    assert client.post("/api/general/feedback", json={**VALID, "message": "Changed"}, headers=headers).status_code == 409
    assert client.post("/api/general/feedback", json=VALID,
                       headers={"X-Feedback-Submission": "invalid"}).status_code == 400
    assert client.post("/api/general/feedback?private=example", json=VALID).status_code == 400
    rows = asyncio.run(service.database.fetch_all("SELECT * FROM product_feedback"))
    counts = asyncio.run(service.database.fetch_all("SELECT hits FROM feedback_rate_windows"))
    assert len(rows) == 1
    assert [row["hits"] for row in counts] == [1]


@pytest.mark.anyio
async def test_failed_feedback_insert_rolls_back_receipt_and_capacity(tmp_path: Path) -> None:
    from backend.storage import SqliteDatabase

    async def exercise(service: FeedbackService) -> None:
        await service.init_db()
        await service.database.execute("""CREATE TRIGGER reject_feedback BEFORE INSERT ON product_feedback
            BEGIN SELECT RAISE(ABORT, 'test failure'); END""")
        with pytest.raises(Exception, match="test failure"):
            await service.accept(FeedbackInput.model_validate(VALID), NOW, "ab" * 32)
        assert await service.database.fetch_all("SELECT * FROM feedback_receipts") == []
        assert await service.database.fetch_all("SELECT * FROM feedback_rate_windows") == []

    await exercise(FeedbackService(SqliteDatabase(str(tmp_path / "rollback.db"))))
    async with d1_environment(migrated_connection()) as d1:
        await exercise(FeedbackService(d1))


@pytest.mark.anyio
async def test_simultaneous_retries_store_and_charge_once(tmp_path: Path) -> None:
    from backend.storage import SqliteDatabase

    async def exercise(service: FeedbackService) -> None:
        data = FeedbackInput.model_validate(VALID)
        outcomes = await asyncio.gather(*(service.accept(data, NOW, "ab" * 32) for _ in range(20)))
        assert outcomes.count("accepted") == 1
        assert outcomes.count("duplicate") == 19
        assert len(await service.database.fetch_all("SELECT id FROM product_feedback")) == 1
        counts = await service.database.fetch_all("SELECT hits FROM feedback_rate_windows")
        assert [row["hits"] for row in counts] == [1]

    await exercise(FeedbackService(SqliteDatabase(str(tmp_path / "concurrent.db"))))
    async with d1_environment(migrated_connection()) as d1:
        await exercise(FeedbackService(d1))


def test_explicit_fields_only_and_no_request_metadata_in_logs(
    feedback_client, caplog: pytest.LogCaptureFixture,
) -> None:
    client, service = feedback_client
    caplog.set_level(logging.INFO, logger="backend.middleware")
    response = client.post("/api/general/feedback", json=VALID, headers={
        "Cookie": "cf_session=private-session", "Referer": "https://example.com/private-handle",
        "User-Agent": "private-agent", "X-Forwarded-For": "192.0.2.99",
    })
    assert response.status_code == 201
    assert response.headers["cache-control"] == "no-store"
    rows = asyncio.run(service.database.fetch_all("SELECT * FROM product_feedback"))
    assert len(rows) == 1
    assert rows[0]["area"] == "practice" and rows[0]["message"] == VALID["message"]
    assert set(rows[0].keys()) == {"id", "area", "category", "message", "consent_version", "created_day"}
    assert "private-session" not in caplog.text
    assert "private-handle" not in caplog.text
    assert "Request: POST /api/general/feedback" not in caplog.text


@pytest.mark.parametrize("change", [
    {"consent": False}, {"consent": 1}, {"area": "private-handle"}, {"category": "unknown"},
    {"message": "x" * 501}, {"message": "bad\x1b[31m"}, {"account_id": "private-account"},
])
def test_invalid_input_is_rejected_without_echo(feedback_client, change: dict) -> None:
    client, service = feedback_client
    response = client.post("/api/general/feedback", json={**VALID, **change})
    assert response.status_code == 422
    assert response.json() == {"detail": "Check the feedback fields and consent."}
    assert asyncio.run(service.database.fetch_all("SELECT * FROM product_feedback")) == []


def test_body_limits_and_local_rate_limit(feedback_client) -> None:
    client, _ = feedback_client
    assert client.post("/api/general/feedback", content="text").status_code == 415
    response = client.post("/api/general/feedback", content=b"x" * (MAX_BODY_BYTES + 1),
                           headers={"Content-Type": "application/json"})
    assert response.status_code == 413
    for _ in range(LOCAL_LIMIT - 2):
        assert client.post("/api/general/feedback", json=VALID).status_code == 201
    blocked = client.post("/api/general/feedback", json=VALID)
    assert blocked.status_code == 429
    assert 0 < int(blocked.headers["retry-after"]) <= 900


def test_local_buckets_are_bounded_and_expire() -> None:
    limiter = LocalFeedbackLimiter()
    for _ in range(LOCAL_LIMIT):
        assert limiter.allow("one", NOW)
    assert not limiter.allow("one", NOW)
    assert limiter.allow("one", NOW + 900)
    assert len(limiter._buckets) == 1
    for i in range(MAX_LOCAL_BUCKETS + 10):
        limiter.allow(str(i), NOW)
    assert len(limiter._buckets) == MAX_LOCAL_BUCKETS


def test_rejections_emit_only_bounded_categories(feedback_client, caplog, monkeypatch) -> None:
    import json
    from unittest.mock import AsyncMock
    from backend.services import operational_metrics

    client, service = feedback_client
    monkeypatch.setattr(operational_metrics, "_feedback_rejections", operational_metrics.FeedbackRejectionSampler())
    caplog.set_level(logging.INFO, logger="cf_tracker.operations")
    headers = {"X-Feedback-Submission": "ab" * 32}
    assert client.post("/api/general/feedback", json=VALID, headers=headers).status_code == 201
    assert client.post("/api/general/feedback", json={**VALID, "message": "private changed"}, headers=headers).status_code == 409
    assert client.post("/api/general/feedback?private=example", json=VALID).status_code == 400
    monkeypatch.setattr(service, "accept", AsyncMock(return_value="full"))
    assert client.post("/api/general/feedback", json=VALID).status_code == 429
    monkeypatch.setattr(service, "accept", AsyncMock(side_effect=RuntimeError("private database error")))
    assert client.post("/api/general/feedback", json=VALID).status_code == 503
    assert client.post("/api/general/feedback", json=VALID).status_code == 503
    assert client.post("/api/general/feedback", json=VALID).status_code == 429
    events = [json.loads(r.message) for r in caplog.records if r.name == "cf_tracker.operations"]
    assert events == [{"event": "feedback_rejection", "outcome": outcome}
                      for outcome in ("conflict", "invalid", "global_limit", "storage_error", "local_limit")]
    assert "private" not in caplog.text
