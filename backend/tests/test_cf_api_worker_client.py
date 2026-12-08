"""Tests for the upstream client the Codeforces service selects per runtime."""
from __future__ import annotations

import sys

import anyio
import httpx
import pytest

import backend.services.cf_api as cf_api_module
from backend.models import CFUser
from backend.services.cache import CacheService
from backend.services.worker_upstream import WorkerUpstreamClient


def test_the_service_uses_httpx_natively() -> None:
    """A native runtime reaches the upstream over a normal socket."""
    service = cf_api_module.CodeforcesAPIService()

    client = anyio.run(service._get_client)

    assert isinstance(client, httpx.AsyncClient)
    anyio.run(service.close)


def test_the_service_uses_the_durable_object_client_on_the_worker_runtime(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The Worker runtime has no TLS sockets, so the object runs the request."""
    monkeypatch.setattr(sys, "platform", "emscripten")
    service = cf_api_module.CodeforcesAPIService()

    client = anyio.run(service._get_client)

    assert isinstance(client, WorkerUpstreamClient)


def test_the_client_is_created_once() -> None:
    """One service reuses the client it already built."""
    service = cf_api_module.CodeforcesAPIService()

    async def both_clients() -> tuple[object, object]:
        first = await service._get_client()
        second = await service._get_client()
        return first, second

    first, second = anyio.run(both_clients)

    assert first is second
    anyio.run(service.close)


def test_the_native_upstream_path_still_works(
    monkeypatch: pytest.MonkeyPatch,
    cache_service: CacheService,
) -> None:
    """A native lookup still travels over httpx and still returns the profile."""
    monkeypatch.setattr(cf_api_module, "cache_service", cache_service)
    service = cf_api_module.CodeforcesAPIService()

    def handle_request(request: httpx.Request) -> httpx.Response:
        """Answer the user.info lookup with one profile."""
        return httpx.Response(
            200,
            json={
                "status": "OK",
                "result": [{"handle": request.url.params["handles"], "rating": 3800}],
            },
        )

    async def look_up() -> CFUser:
        service.client = httpx.AsyncClient(
            transport=httpx.MockTransport(handle_request),
        )
        try:
            return await service.get_user_info("tourist")
        finally:
            await service.close()

    user = anyio.run(look_up)

    assert isinstance(user, CFUser)
    assert user.handle == "tourist"
    assert user.rating == 3800
