"""Tests for the stale and cache markers on the account's friend list."""
from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager

import anyio
import httpx
import pytest
from fastapi.testclient import TestClient

import backend.services.cf_api as cf_api_module
from backend.services.cache import CacheService
from friend_api_fakes import FriendEnv, account_id, signed_in_client
from main import app

FRIEND_HANDLE = "tourist"


@contextmanager
def mock_codeforces_refusing() -> Iterator[None]:
    """Refuse every upstream request with a timeout."""
    original_client = cf_api_module.cf_api_service.client

    def handle_request(request: httpx.Request) -> httpx.Response:
        """Never answer."""
        raise httpx.ReadTimeout("the upstream did not answer")

    client = httpx.AsyncClient(transport=httpx.MockTransport(handle_request))
    cf_api_module.cf_api_service.client = client
    try:
        yield
    finally:
        anyio.run(client.aclose)
        cf_api_module.cf_api_service.client = original_client


@contextmanager
def mock_codeforces_never_called() -> Iterator[None]:
    """Fail the test if any upstream request is made."""
    original_client = cf_api_module.cf_api_service.client

    def handle_request(request: httpx.Request) -> httpx.Response:
        """Refuse to answer, because no request may reach the upstream."""
        raise AssertionError(f"the upstream must not be called: {request.url}")

    client = httpx.AsyncClient(transport=httpx.MockTransport(handle_request))
    cf_api_module.cf_api_service.client = client
    try:
        yield
    finally:
        anyio.run(client.aclose)
        cf_api_module.cf_api_service.client = original_client


def _seed_batch_row(cache_service: CacheService, ttl: int) -> None:
    """Store one batch row for the friend's lookup with the given lifetime."""
    batch_key = cf_api_module.cf_api_service._build_cache_key(
        "user.info.batch", {"handles": FRIEND_HANDLE}
    )
    anyio.run(
        cache_service.set,
        batch_key,
        {"users": [{"handle": FRIEND_HANDLE}]},
        ttl,
    )


def test_friend_list_reports_a_stale_response(
    friend_env: FriendEnv,
    cache_service: CacheService,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A stale lookup still answers the friend list and says it is stale."""
    monkeypatch.setattr(cf_api_module, "cache_service", cache_service)
    with signed_in_client() as client:
        owner = account_id(client)
        anyio.run(friend_env.friends.add_friend, owner, FRIEND_HANDLE)
        _seed_batch_row(cache_service, -1)

        with mock_codeforces_refusing():
            response = client.get("/api/auth/friends")

    assert response.status_code == 200
    assert response.headers["x-cf-stale"] == "1"


def test_friend_list_reports_a_cache_hit_when_the_row_is_fresh(
    friend_env: FriendEnv,
    cache_service: CacheService,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A fresh cached lookup answers the friend list and says it is a hit."""
    monkeypatch.setattr(cf_api_module, "cache_service", cache_service)
    with signed_in_client() as client:
        owner = account_id(client)
        anyio.run(friend_env.friends.add_friend, owner, FRIEND_HANDLE)
        _seed_batch_row(cache_service, 3600)

        with mock_codeforces_never_called():
            response = client.get("/api/auth/friends")

    assert response.status_code == 200
    assert response.headers["x-cf-cache"] == "HIT"
    assert "x-cf-stale" not in response.headers


def test_friend_list_is_not_reachable_without_a_session(
    friend_env: FriendEnv,
) -> None:
    """The marker change did not break the session guard."""
    client = TestClient(app)
    try:
        response = client.get("/api/auth/friends")
    finally:
        client.close()

    assert response.status_code == 401
    assert "x-cf-stale" not in response.headers
    assert "x-cf-cache" not in response.headers


def test_the_marker_does_not_change_the_friend_list_envelope(
    friend_env: FriendEnv,
    cache_service: CacheService,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The headers do not alter the response body."""
    monkeypatch.setattr(cf_api_module, "cache_service", cache_service)
    with signed_in_client() as client:
        owner = account_id(client)
        anyio.run(friend_env.friends.add_friend, owner, FRIEND_HANDLE)
        _seed_batch_row(cache_service, 3600)

        with mock_codeforces_never_called():
            response = client.get("/api/auth/friends")

    body = response.json()
    assert body["success"] is True
    assert body["data"]["owner_handle"] == owner
    assert body["data"]["count"] == 1
    assert body["data"]["friends"][0]["handle"] == FRIEND_HANDLE
