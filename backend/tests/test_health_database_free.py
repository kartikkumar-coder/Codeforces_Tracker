"""Regression test proving the health endpoint is database-free."""
import pytest
from fastapi.testclient import TestClient

from main import app


class RaisingDatabase:
    """Database double that fails if the health endpoint touches persistence."""

    def execute(self, *args: str, **kwargs: str) -> None:
        raise AssertionError("the health endpoint must not access the database")

    def fetch_one(self, *args: str, **kwargs: str) -> None:
        raise AssertionError("the health endpoint must not access the database")

    def fetch_all(self, *args: str, **kwargs: str) -> None:
        raise AssertionError("the health endpoint must not access the database")


def test_health_endpoint_does_not_access_the_database(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The health endpoint answers successfully with an unusable database."""
    monkeypatch.setattr(app.state, "database", RaisingDatabase(), raising=False)

    with TestClient(app) as client:
        response = client.get("/api/general/health")

    assert response.status_code == 200
