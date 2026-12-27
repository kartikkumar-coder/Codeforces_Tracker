"""Privacy, abuse limits and retention for voluntary product feedback."""
from __future__ import annotations

import asyncio
import logging
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import backend.routes.feedback as routes
from backend.services.product_feedback import (
    GLOBAL_LIMIT, GLOBAL_WINDOW, LOCAL_LIMIT, MAX_BODY_BYTES, MAX_LOCAL_BUCKETS,
    FeedbackInput, FeedbackService, LocalFeedbackLimiter,
)
from d1_fakes import d1_environment, migrated_connection
from main import app

VALID = {"area": "practice", "category": "confusing", "message": "The next step was unclear.", "consent": True}
NOW = 1_800_000_000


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
        attempts = await asyncio.gather(*(service.reserve_global(NOW) for _ in range(GLOBAL_LIMIT + 3)))
        assert sum(attempts) == GLOBAL_LIMIT
        assert await service.reserve_global(NOW + GLOBAL_WINDOW)
        await service.submit(FeedbackInput.model_validate(VALID), NOW - 92 * 86400)
        await service.submit(FeedbackInput.model_validate(VALID), NOW)
        rows = await service.database.fetch_all("SELECT * FROM product_feedback ORDER BY id")
        assert len(rows) == 2
        await service.prune(NOW)
        rows = await service.database.fetch_all("SELECT area,category,message,consent_version,created_day FROM product_feedback")
        assert len(rows) == 1
        assert rows[0]["message"] == VALID["message"]
        assert rows[0]["consent_version"] == 1
        assert rows[0]["created_day"] == NOW // 86400

    await exercise(FeedbackService(SqliteDatabase(str(tmp_path / "feedback.db"))))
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
