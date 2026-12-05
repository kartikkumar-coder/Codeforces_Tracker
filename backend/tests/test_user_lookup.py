"""Regression tests for Codeforces user lookup error mapping."""
from collections.abc import Iterator, Mapping
from contextlib import contextmanager

import anyio
import httpx
import pytest
from fastapi.testclient import TestClient

import backend.services.cf_api as cf_api_module
from backend.services.cache import CacheService
from backend.services.cf_api import CodeforcesAPIError, cf_api_service
from main import app

MISSING_HANDLE = "zzz_missing_9931"
MISSING_COMMENT = f"handles: User with handle {MISSING_HANDLE} not found"


@contextmanager
def _mock_codeforces_failure(comment: str) -> Iterator[None]:
    """Serve the HTTP 400 shape Codeforces returns for an unusable lookup."""
    original_client = cf_api_service.client

    def handle_request(request: httpx.Request) -> httpx.Response:
        return httpx.Response(400, json={"status": "FAILED", "comment": comment})

    client = httpx.AsyncClient(transport=httpx.MockTransport(handle_request))
    cf_api_service.client = client
    try:
        yield
    finally:
        anyio.run(client.aclose)
        cf_api_service.client = original_client


@contextmanager
def _mock_codeforces_users(known: Mapping[str, str]) -> Iterator[list[str]]:
    """Serve batched user lookups, rejecting unknown handles like Codeforces does."""
    requests: list[str] = []
    original_client = cf_api_service.client

    def handle_request(request: httpx.Request) -> httpx.Response:
        requested = request.url.params.get("handles", "").lower()
        requests.append(requested)
        missing = next((handle for handle in requested.split(";") if handle not in known), None)
        if missing is not None:
            return httpx.Response(
                400,
                json={
                    "status": "FAILED",
                    "comment": f"handles: User with handle {missing} not found",
                },
            )
        result = [{"handle": known[handle]} for handle in requested.split(";")]
        return httpx.Response(200, json={"status": "OK", "result": result})

    client = httpx.AsyncClient(transport=httpx.MockTransport(handle_request))
    cf_api_service.client = client
    try:
        yield requests
    finally:
        anyio.run(client.aclose)
        cf_api_service.client = original_client


def test_user_route_returns_404_for_a_missing_handle(
    monkeypatch: pytest.MonkeyPatch,
    cache_service: CacheService,
) -> None:
    """A Codeforces 400 naming an unknown handle surfaces as HTTP 404."""
    monkeypatch.setattr(cf_api_module, "cache_service", cache_service)

    with _mock_codeforces_failure(MISSING_COMMENT):
        client = TestClient(app)
        try:
            response = client.get(f"/api/user/{MISSING_HANDLE}")
        finally:
            client.close()

    assert response.status_code == 404
    assert "not found" in response.json()["detail"].lower()


def test_user_info_maps_a_missing_handle_comment_to_404(
    monkeypatch: pytest.MonkeyPatch,
    cache_service: CacheService,
) -> None:
    """The service raises a 404 error that keeps Codeforces' original comment."""
    monkeypatch.setattr(cf_api_module, "cache_service", cache_service)

    with _mock_codeforces_failure(MISSING_COMMENT):
        with pytest.raises(CodeforcesAPIError) as excinfo:
            anyio.run(cf_api_service.get_user_info, MISSING_HANDLE)

    error = excinfo.value
    assert error.status_code == 404
    assert error.detail is not None
    assert MISSING_COMMENT in error.detail


def test_user_route_keeps_other_bad_requests_as_400(
    monkeypatch: pytest.MonkeyPatch,
    cache_service: CacheService,
) -> None:
    """A Codeforces 400 with another comment stays an HTTP 400."""
    monkeypatch.setattr(cf_api_module, "cache_service", cache_service)

    with _mock_codeforces_failure("handles: too many handles"):
        client = TestClient(app)
        try:
            response = client.get(f"/api/user/{MISSING_HANDLE}")
        finally:
            client.close()

    assert response.status_code == 400
    assert "400" in response.json()["detail"]
    assert "not found" not in response.json()["detail"].lower()


def test_user_info_keeps_other_bad_requests_as_400(
    monkeypatch: pytest.MonkeyPatch,
    cache_service: CacheService,
) -> None:
    """A Codeforces 400 with another comment keeps the 400 status and message."""
    monkeypatch.setattr(cf_api_module, "cache_service", cache_service)

    with _mock_codeforces_failure("handles: too many handles"):
        with pytest.raises(CodeforcesAPIError) as excinfo:
            anyio.run(cf_api_service.get_user_info, MISSING_HANDLE)

    error = excinfo.value
    assert error.status_code == 400
    assert error.args[0] == "API error: 400"


def test_get_users_info_marks_an_unknown_handle_unresolved(
    monkeypatch: pytest.MonkeyPatch,
    cache_service: CacheService,
) -> None:
    """The batch resolver isolates the unknown handle and still resolves the known one."""
    monkeypatch.setattr(cf_api_module, "cache_service", cache_service)

    with _mock_codeforces_users({"known": "Known"}) as requests:
        users = anyio.run(cf_api_service.get_users_info, ["Known", MISSING_HANDLE])

    resolved = users["known"]
    assert resolved is not None
    assert resolved.handle == "Known"
    assert users[MISSING_HANDLE] is None
    assert len(requests) == 2
    assert MISSING_HANDLE in requests[0].split(";")
    assert MISSING_HANDLE not in requests[1].split(";")
