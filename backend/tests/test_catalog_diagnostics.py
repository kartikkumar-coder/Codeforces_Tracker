"""Catalog diagnostics consent, state validation and histogram parity."""
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

import backend.routes.performance as routes
from backend.services.performance import PerformanceSample, PerformanceService
from backend.services.product_feedback import LocalFeedbackLimiter
from backend.storage import SqliteDatabase
from d1_fakes import d1_environment, migrated_connection
from main import app
from scripts.report_performance import catalog_outcomes, report

BASE = {"route": "practice", "device": "small", "consent": True, "catalog_consent": True}
METRICS = {"CATALOG_BYTES": 24000, "CATALOG_PARSE_MS": 3, "CATALOG_REQUEST_MS": 120, "CATALOG_CACHE_HIT": 1}


@pytest.mark.parametrize("payload", [
    {**BASE, "catalog_consent": None, "metrics": METRICS},
    {**BASE, "route": "solve", "metrics": METRICS},
    {**BASE, "task_consent": True, "metrics": METRICS},
    {**BASE, "metrics": {"CATALOG_BYTES": 20}},
    {**BASE, "metrics": {"CATALOG_CACHE_HIT": 1, "CATALOG_CACHE_MISS": 1}},
    {**BASE, "metrics": {"CATALOG_FAILURE": 1, "CATALOG_BYTES": 20}},
    {**BASE, "metrics": {"CATALOG_CACHE_CLIENT": 2}},
    {**BASE, "metrics": {"CATALOG_CACHE_HIT": 1, "CATALOG_BYTES": 10000001}},
    {**BASE, "metrics": {"LCP": 1}},
    {**BASE, "metrics": {"CATALOG_CACHE_HIT": 1, "LCP": 1}},
])
def test_rejects_invalid_catalog_samples(payload: dict) -> None:
    with pytest.raises(ValidationError):
        PerformanceSample.model_validate(payload)


@pytest.mark.anyio
async def test_catalog_histograms_in_sqlite_and_d1(tmp_path: Path) -> None:
    connection = migrated_connection()
    try:
        async def exercise(database) -> None:
            service = PerformanceService(database)
            assert await service.record(PerformanceSample.model_validate({**BASE, "metrics": METRICS}), 50)
            assert await service.record(PerformanceSample.model_validate({**BASE, "metrics": {"CATALOG_FAILURE": 1}}), 50)
            rows = await database.fetch_all("SELECT metric,count FROM performance_histograms ORDER BY metric")
            assert {row["metric"]: row["count"] for row in rows} == {**dict.fromkeys(METRICS, 1), "CATALOG_FAILURE": 1}
        await exercise(SqliteDatabase(str(tmp_path / "catalog.db")))
        async with d1_environment(connection) as database:
            await exercise(database)
    finally:
        connection.close()


def test_catalog_endpoint_requires_consent(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(routes, "performance_service", PerformanceService(SqliteDatabase(str(tmp_path / "endpoint.db"))))
    monkeypatch.setattr(routes, "limiter", LocalFeedbackLimiter())
    monkeypatch.setattr(LocalFeedbackLimiter, "allow", lambda *_args: True)
    with TestClient(app) as client:
        path = "/api/general/performance"
        assert client.post(path, json={**BASE, "catalog_consent": None, "metrics": METRICS}).status_code == 422
        assert client.post(path, json={**BASE, "metrics": METRICS}).status_code == 204


@pytest.mark.anyio
async def test_catalog_report_uses_outcome_denominator_and_suppresses_small_groups(tmp_path: Path) -> None:
    path = tmp_path / "report.db"
    service = PerformanceService(SqliteDatabase(str(path)))
    for metrics in (METRICS, {"CATALOG_FAILURE": 1}, {"CATALOG_CACHE_CLIENT": 1}):
        await service.record(PerformanceSample.model_validate({**BASE, "metrics": metrics}), 50)
    assert catalog_outcomes(path, 4) == []
    assert catalog_outcomes(path, 3) == [("small", 3, {
        "CATALOG_CACHE_CLIENT": 1, "CATALOG_CACHE_HIT": 1, "CATALOG_FAILURE": 1,
    })]
    assert {row[2] for row in report(path, 1)} == {"CATALOG_BYTES", "CATALOG_PARSE_MS", "CATALOG_REQUEST_MS"}
    assert catalog_outcomes(path, 1, 51, 52) == []
    assert catalog_outcomes(path, 1, 50, 51)[0][1] == 3
    assert report(path, 1, 51, 52) == []
    with pytest.raises(ValueError):
        catalog_outcomes(path, 1, 51, 50)
