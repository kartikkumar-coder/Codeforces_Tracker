"""Tests for the stale and cache markers on the user routes."""
from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager

import anyio
import httpx
import pytest
from fastapi.testclient import TestClient

import backend.services.cf_api as cf_api_module
from backend.services.cache import CacheService
from main import app

HANDLE = "tourist"


@contextmanager
def mock_upstream(response: httpx.Response) -> Iterator[None]:
    """Answer every upstream request with one response."""
    original_client = cf_api_module.cf_api_service.client
    mock = httpx.AsyncClient(
        transport=httpx.MockTransport(lambda request: response),
    )
    cf_api_module.cf_api_service.client = mock
    try:
        yield
    finally:
        anyio.run(mock.aclose)
        cf_api_module.cf_api_service.client = original_client


@contextmanager
def mock_upstream_refusing() -> Iterator[None]:
    """Refuse every upstream request with a timeout."""
    original_client = cf_api_module.cf_api_service.client

    def handle_request(request: httpx.Request) -> httpx.Response:
        """Never answer."""
        raise httpx.ReadTimeout("the upstream did not answer")

    mock = httpx.AsyncClient(transport=httpx.MockTransport(handle_request))
    cf_api_module.cf_api_service.client = mock
    try:
        yield
    finally:
        anyio.run(mock.aclose)
        cf_api_module.cf_api_service.client = original_client


def _seed_row(
    cache_service: CacheService,
    endpoint: str,
    params: dict[str, str],
    ttl: int,
) -> None:
    """Store one cache row for the given lookup with the given lifetime."""
    key = cf_api_module.cf_api_service._build_cache_key(endpoint, params)
    anyio.run(cache_service.set, key, [{"handle": HANDLE}], ttl)


def test_user_route_reports_a_cache_miss_then_a_cache_hit(
    cache_service: CacheService,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The first lookup missed the cache and the second one hit it."""
    monkeypatch.setattr(cf_api_module, "cache_service", cache_service)
    client = TestClient(app)
    try:
        with mock_upstream(
            httpx.Response(200, json={"status": "OK", "result": [{"handle": HANDLE}]})
        ):
            first = client.get(f"/api/user/{HANDLE}")
            second = client.get(f"/api/user/{HANDLE}")
    finally:
        client.close()

    assert first.headers["x-cf-cache"] == "MISS"
    assert "x-cf-stale" not in first.headers
    assert second.headers["x-cf-cache"] == "HIT"
    assert "x-cf-stale" not in second.headers


def test_user_route_reports_a_stale_response(
    cache_service: CacheService,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """An upstream refusal serves the expired row and says it is stale."""
    monkeypatch.setattr(cf_api_module, "cache_service", cache_service)
    client = TestClient(app)
    _seed_row(cache_service, "user.info", {"handles": HANDLE}, -1)
    key = cf_api_module.cf_api_service._build_cache_key("user.info", {"handles": HANDLE})
    anyio.run(cache_service.database.execute, "UPDATE cache SET expires_at = ? WHERE key = ?", (1_700_000_000.25, key))
    try:
        with mock_upstream_refusing():
            response = client.get(f"/api/user/{HANDLE}")
    finally:
        client.close()

    assert response.status_code == 200
    assert response.headers["x-cf-stale"] == "1"
    assert response.headers["x-cf-cache-expired-at"] == "1700000000250"


def test_user_route_does_not_change_the_response_body(
    cache_service: CacheService,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The markers do not alter the response envelope."""
    monkeypatch.setattr(cf_api_module, "cache_service", cache_service)
    client = TestClient(app)
    try:
        with mock_upstream(
            httpx.Response(200, json={"status": "OK", "result": [{"handle": HANDLE}]})
        ):
            response = client.get(f"/api/user/{HANDLE}")
    finally:
        client.close()

    body = response.json()
    assert body["success"] is True
    assert body["data"]["handle"] == HANDLE
