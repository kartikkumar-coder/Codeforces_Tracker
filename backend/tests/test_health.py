"""Regression tests for application health reporting."""
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.services import cache_service
from main import app

#: An elapsed duration is never anywhere near a UNIX timestamp. The deployed
#: Worker once reported the current epoch because the startup baseline was
#: captured from the wall clock while the deployment snapshot was frozen.
MAX_SANE_UPTIME_SECONDS = 1_000_000_000


@pytest.mark.parametrize("path", ("/health", "/api/general/health"))
def test_health_reports_elapsed_time_since_startup(
    path: str,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The health endpoints report elapsed time, not an epoch timestamp."""
    monkeypatch.setattr(cache_service, "db_path", str(tmp_path / "health-cache.db"))

    # Reproduce the Worker snapshot state: the deployment captured zero.
    monkeypatch.setattr(app.state, "startup_time", 0, raising=False)

    with TestClient(app) as client:
        response = client.get(path)

    assert response.status_code == 200
    uptime_seconds = response.json()["uptime_seconds"]
    assert uptime_seconds >= 0
    assert uptime_seconds < MAX_SANE_UPTIME_SECONDS


@pytest.mark.parametrize("path", ("/health", "/api/general/health"))
def test_health_uptime_does_not_depend_on_a_frozen_wall_clock(
    path: str,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A frozen startup baseline still yields a small elapsed duration."""
    monkeypatch.setattr(cache_service, "db_path", str(tmp_path / "health-cache.db"))

    # A Worker isolate starts its clock at zero. The elapsed duration must
    # come from a monotonic baseline, so it stays small even when the stored
    # wall-clock baseline is zero.
    monkeypatch.setattr(app.state, "startup_time", 0, raising=False)

    with TestClient(app) as client:
        response = client.get(path)

    assert response.status_code == 200
    uptime_seconds = response.json()["uptime_seconds"]
    assert 0 <= uptime_seconds < MAX_SANE_UPTIME_SECONDS
