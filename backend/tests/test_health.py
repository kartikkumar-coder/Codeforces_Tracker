"""Regression tests for application health reporting."""
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.services import cache_service
from main import app


def test_health_reports_non_zero_uptime(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The ASGI health endpoint reports elapsed uptime after startup."""
    monkeypatch.setattr(cache_service, "db_path", str(tmp_path / "health-cache.db"))

    with TestClient(app) as client:
        response = client.get("/health")

    assert response.status_code == 200
    assert response.json()["uptime_seconds"] > 0
