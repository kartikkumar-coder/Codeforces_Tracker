"""Tests for the stale and cache markers on the general routes."""
from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager

import anyio
import httpx
import pytest
from fastapi.testclient import TestClient

import backend.services.cf_api as cf_api_module
from backend.services.cache import CacheService
from backend.services.pacing import PacerQuotaExhausted
from main import app


class ExhaustedPacer:
    """Simulate a spent upstream budget without issuing a network request."""

    async def acquire(self) -> None:
        raise PacerQuotaExhausted("budget spent")


def test_uncached_budget_exhaustion_returns_503(
    cache_service: CacheService, monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A cache miss during exhaustion is a service error rather than a 500."""
    monkeypatch.setattr(cf_api_module, "cache_service", cache_service)
    monkeypatch.setattr(cf_api_module.cf_api_service, "pacer", ExhaustedPacer())
    def unexpected_request(request: httpx.Request) -> httpx.Response:
        raise AssertionError("No upstream request should be made")
    mock = httpx.AsyncClient(transport=httpx.MockTransport(unexpected_request))
    monkeypatch.setattr(cf_api_module.cf_api_service, "client", mock)
    client = TestClient(app)
    try:
        response = client.get("/api/general/problems")
    finally:
        client.close()
        anyio.run(mock.aclose)
    assert response.status_code == 503
    assert "budget" in response.json()["detail"]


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


def test_contests_route_reports_a_cache_miss_then_a_cache_hit(
    cache_service: CacheService,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The first lookup missed the cache and the second one hit it."""
    monkeypatch.setattr(cf_api_module, "cache_service", cache_service)
    client = TestClient(app)
    try:
        with mock_upstream(httpx.Response(200, json={"status": "OK", "result": []})):
            first = client.get("/api/general/contests")
            second = client.get("/api/general/contests")
    finally:
        client.close()

    assert first.headers["x-cf-cache"] == "MISS"
    assert second.headers["x-cf-cache"] == "HIT"


def test_problems_route_reports_a_stale_response(
    cache_service: CacheService,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """An upstream refusal serves the expired problemset and says it is stale."""
    monkeypatch.setattr(cf_api_module, "cache_service", cache_service)
    client = TestClient(app)
    key = cf_api_module.cf_api_service._build_cache_key("problemset.problems", {})
    anyio.run(cache_service.set, key, {"problems": []}, -1)
    try:
        with mock_upstream_refusing():
            response = client.get("/api/general/problems")
    finally:
        client.close()

    assert response.status_code == 200
    assert response.headers["x-cf-stale"] == "1"


def test_health_route_has_no_cache_header() -> None:
    """The health check touches no database and carries no cache marker."""
    client = TestClient(app)
    try:
        response = client.get("/api/general/health")
    finally:
        client.close()

    assert response.status_code == 200
    assert "x-cf-cache" not in response.headers
    assert "x-cf-stale" not in response.headers


def test_cache_admin_routes_still_answer_404_without_an_admin() -> None:
    """The marker change did not disturb the admin lockdown."""
    client = TestClient(app)
    try:
        response = client.post("/api/general/cache/clear")
    finally:
        client.close()

    assert response.status_code == 404
