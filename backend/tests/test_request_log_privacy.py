"""Request diagnostics must not retain client-supplied identifiers."""

import logging
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from httpx import ASGITransport, AsyncClient

from backend import middleware


@pytest.mark.anyio
async def test_experiment_requests_are_excluded_from_application_logs(caplog):
    app = FastAPI()

    @app.get("/api/general/practice-experiment")
    async def experiment():
        return {"available": False}

    app.add_middleware(middleware.LoggingMiddleware)
    transport = ASGITransport(app=app)  # type: ignore[arg-type]
    caplog.set_level(logging.INFO, logger="backend.middleware")
    async with AsyncClient(transport=transport, base_url="http://fixture.test") as client:
        assert (await client.get("/api/general/practice-experiment?private=value")).status_code == 200
    assert not [record for record in caplog.records if record.name == "backend.middleware"]


def test_request_logs_use_route_patterns_and_hide_client_values(monkeypatch, caplog):
    settings = SimpleNamespace(
        rate_limit_enabled=True, rate_limit_window=60, rate_limit_requests=2
    )
    monkeypatch.setattr(middleware, "get_settings", lambda: settings)
    app = FastAPI()

    @app.get("/profiles/{handle}")
    def profile(handle: str):
        return {"ok": True}

    @app.get("/failure/{value}")
    def failure(value: str):
        raise ValueError("private-exception-value")

    app.add_middleware(middleware.ErrorHandlingMiddleware)
    app.add_middleware(middleware.RateLimitMiddleware)
    app.add_middleware(middleware.LoggingMiddleware)
    client = TestClient(app)
    headers = {"cf-connecting-ip": "192.0.2.123", "user-agent": "private-agent"}
    caplog.set_level(logging.INFO, logger="backend.middleware")

    assert client.get("/profiles/private-handle?token=private-query", headers=headers).status_code == 200
    assert client.get("/failure/private-path", headers=headers).status_code == 500
    assert client.get("/unknown/private-unknown", headers=headers).status_code == 429
    assert client.get("/unknown/private-unknown").status_code == 404

    records = [record for record in caplog.records if record.name == "backend.middleware"]
    assert any(getattr(record, "path", None) == "/profiles/{handle}" for record in records)
    assert any(getattr(record, "path", None) == "/failure/{value}" for record in records)
    assert any(record.getMessage() == "Rate limit exceeded" for record in records)
    assert any(getattr(record, "path", None) == "<unmatched>" for record in records)
    for record in records:
        serialized = repr(record.__dict__)
        for private in (
            "private-handle", "private-query", "private-path", "private-unknown",
            "private-exception-value", "private-agent", "192.0.2.123",
        ):
            assert private not in serialized
