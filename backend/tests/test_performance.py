"""Anonymous performance consent, bounds, storage and retention."""
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import backend.routes.performance as routes
import backend.services.performance as performance
from backend.services.performance import PerformanceSample, PerformanceService
from backend.services.product_feedback import LocalFeedbackLimiter
from backend.storage import SqliteDatabase
from d1_fakes import d1_environment, migrated_connection
from main import app

SAMPLE = {"route": "practice", "device": "small", "consent": True,
          "metrics": {"LCP": 2200, "INP": 190, "CLS": 0.08}}


@pytest.mark.anyio
async def test_histogram_limits_and_pruning_in_both_databases(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(performance, "DAILY_LIMIT", 2)
    connection = migrated_connection()
    try:
        async def exercise(database) -> None:
            service = PerformanceService(database)
            sample = PerformanceSample.model_validate(SAMPLE)
            assert await service.record(sample, 50)
            assert await service.record(sample, 50)
            assert not await service.record(sample, 50)
            rows = await database.fetch_all("SELECT metric, count FROM performance_histograms ORDER BY metric")
            assert [(row["metric"], row["count"]) for row in rows] == [("CLS", 2), ("INP", 2), ("LCP", 2)]
            await service.prune(81)
            assert not await database.fetch_all("SELECT * FROM performance_histograms")
            assert not await database.fetch_all("SELECT * FROM performance_budgets")
        await exercise(SqliteDatabase(str(tmp_path / "performance.db")))
        async with d1_environment(connection) as database:
            await exercise(database)
    finally:
        connection.close()


def test_endpoint_rejects_private_or_invalid_fields_and_requires_consent(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    service = PerformanceService(SqliteDatabase(str(tmp_path / "performance.db")))
    monkeypatch.setattr(routes, "performance_service", service)
    monkeypatch.setattr(routes, "limiter", LocalFeedbackLimiter())
    with TestClient(app, raise_server_exceptions=True) as client:
        assert client.post("/api/general/performance", json=SAMPLE).status_code == 204
        assert client.post("/api/general/performance", json={**SAMPLE, "consent": False}).status_code == 422
        assert client.post("/api/general/performance", json={**SAMPLE, "handle": "private"}).status_code == 422
        assert client.post("/api/general/performance", json={**SAMPLE, "metrics": {"LCP": -1}}).status_code == 422
        assert client.post("/api/general/performance", content="x" * 513,
                           headers={"Content-Type": "application/json"}).status_code == 413


@pytest.mark.anyio
async def test_practice_task_histograms_in_both_databases(tmp_path: Path) -> None:
    sample = PerformanceSample.model_validate({
        "route": "practice", "device": "small", "consent": True, "task_consent": True,
        "metrics": {"PRACTICE_READY": 720},
    })
    connection = migrated_connection()
    try:
        async def exercise(database) -> None:
            service = PerformanceService(database)
            assert await service.record(sample, 50)
            rows = await database.fetch_all("SELECT route,device,metric,bucket,count FROM performance_histograms")
            assert [(r["route"], r["device"], r["metric"], r["bucket"], r["count"]) for r in rows] == [
                ("practice", "small", "PRACTICE_READY", 2, 1)
            ]
            await service.prune(81)
            assert not await database.fetch_all("SELECT * FROM performance_histograms")
        await exercise(SqliteDatabase(str(tmp_path / "task-performance.db")))
        async with d1_environment(connection) as database:
            await exercise(database)
    finally:
        connection.close()


def test_practice_task_endpoint_requires_separate_consent(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    service = PerformanceService(SqliteDatabase(str(tmp_path / "task-endpoint.db")))
    monkeypatch.setattr(routes, "performance_service", service)
    monkeypatch.setattr(routes, "limiter", LocalFeedbackLimiter())
    monkeypatch.setattr(LocalFeedbackLimiter, "allow", lambda *_args: True)
    task = {"route": "practice", "device": "small", "consent": True, "metrics": {"PRACTICE_READY": 720}}
    with TestClient(app, raise_server_exceptions=True) as client:
        endpoint = "/api/general/performance"
        assert client.post(endpoint, json=task).status_code == 422
        assert client.post(endpoint, json={**task, "task_consent": False}).status_code == 422
        assert client.post(endpoint, json={**task, "task_consent": True, "route": "solve"}).status_code == 422
        assert client.post(endpoint, json={**task, "task_consent": True, "metrics": {"PRACTICE_READY": 1, "LCP": 2}}).status_code == 422
        assert client.post(endpoint, json={**task, "task_consent": True, "metrics": {"PRACTICE_READY": 60001}}).status_code == 422
        assert client.post(endpoint, json={**SAMPLE, "task_consent": True}).status_code == 422
        assert client.post(endpoint, json={**task, "task_consent": True}).status_code == 204
        assert client.post(endpoint, json={**task, "task_consent": True, "metrics": {"PRACTICE_UNAVAILABLE": 1500}}).status_code == 204
