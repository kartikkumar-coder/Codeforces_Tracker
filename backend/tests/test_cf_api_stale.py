"""Regression tests for the stale Codeforces fallback and upstream refusals."""
from typing import Any

import anyio
import httpx
import pytest

import backend.services.cf_api as cf_api_module
from backend.models import CFUser
from backend.services.cache import CacheService
from backend.services.cf_api import CodeforcesAPIService
from backend.services.pacing import Pacer, PacerQuotaExhausted


HANDLE = "Tourist"
STALE_PAYLOAD: list[dict[str, Any]] = [{"handle": HANDLE, "rating": 3000}]


class ExhaustedPacer:
    """A pacer whose shared upstream budget is spent."""

    async def acquire(self) -> None:
        raise PacerQuotaExhausted("the shared upstream budget is spent")


def _service(
    monkeypatch: pytest.MonkeyPatch,
    cache_service: CacheService,
    pacer: Pacer | None = None,
) -> CodeforcesAPIService:
    """Build an isolated service bound to the isolated cache."""
    monkeypatch.setattr(cf_api_module, "cache_service", cache_service)
    return CodeforcesAPIService(pacer=pacer) if pacer is not None else CodeforcesAPIService()


def test_expired_row_is_served_when_the_upstream_times_out(
    monkeypatch: pytest.MonkeyPatch,
    cache_service: CacheService,
) -> None:
    """A timeout is a refusal: the expired row is served and marked stale."""
    def handle_request(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("upstream timed out", request=request)

    service = _service(monkeypatch, cache_service)

    async def exercise() -> tuple[CFUser, bool]:
        service.client = httpx.AsyncClient(transport=httpx.MockTransport(handle_request))
        try:
            await cache_service.set(
                service._build_cache_key("user.info", {"handles": HANDLE}),
                STALE_PAYLOAD,
                ttl=-1,
            )
            user = await service.get_user_info(HANDLE)
            return user, service.is_stale_response()
        finally:
            await service.close()

    user, stale = anyio.run(exercise)

    assert user.handle == HANDLE
    assert user.rating == 3000
    assert stale is True


def test_expired_row_is_served_when_the_upstream_returns_429(
    monkeypatch: pytest.MonkeyPatch,
    cache_service: CacheService,
) -> None:
    """A 429 is a refusal: the expired row is served and marked stale."""
    def handle_request(request: httpx.Request) -> httpx.Response:
        return httpx.Response(429, json={"comment": "x"})

    service = _service(monkeypatch, cache_service)

    async def exercise() -> tuple[CFUser, bool]:
        service.client = httpx.AsyncClient(transport=httpx.MockTransport(handle_request))
        try:
            await cache_service.set(
                service._build_cache_key("user.info", {"handles": HANDLE}),
                STALE_PAYLOAD,
                ttl=-1,
            )
            user = await service.get_user_info(HANDLE)
            return user, service.is_stale_response()
        finally:
            await service.close()

    user, stale = anyio.run(exercise)

    assert user.handle == HANDLE
    assert user.rating == 3000
    assert stale is True


def test_failed_envelope_serves_the_expired_row(
    monkeypatch: pytest.MonkeyPatch,
    cache_service: CacheService,
) -> None:
    """A FAILED call-limit envelope is a refusal: the expired row is served."""
    def handle_request(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={"status": "FAILED", "comment": "Call limit exceeded"},
        )

    service = _service(monkeypatch, cache_service)

    async def exercise() -> tuple[CFUser, bool]:
        service.client = httpx.AsyncClient(transport=httpx.MockTransport(handle_request))
        try:
            await cache_service.set(
                service._build_cache_key("user.info", {"handles": HANDLE}),
                STALE_PAYLOAD,
                ttl=-1,
            )
            user = await service.get_user_info(HANDLE)
            return user, service.is_stale_response()
        finally:
            await service.close()

    user, stale = anyio.run(exercise)

    assert user.handle == HANDLE
    assert user.rating == 3000
    assert stale is True


def test_challenge_page_with_a_200_status_serves_the_expired_row(
    monkeypatch: pytest.MonkeyPatch,
    cache_service: CacheService,
) -> None:
    """A 200 HTML challenge page is a refusal detected by its content type."""
    def handle_request(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            headers={"content-type": "text/html"},
            content=b"<html>Just a moment...</html>",
        )

    service = _service(monkeypatch, cache_service)

    async def exercise() -> tuple[CFUser, bool]:
        service.client = httpx.AsyncClient(transport=httpx.MockTransport(handle_request))
        try:
            await cache_service.set(
                service._build_cache_key("user.info", {"handles": HANDLE}),
                STALE_PAYLOAD,
                ttl=-1,
            )
            user = await service.get_user_info(HANDLE)
            return user, service.is_stale_response()
        finally:
            await service.close()

    user, stale = anyio.run(exercise)

    assert user.handle == HANDLE
    assert user.rating == 3000
    assert stale is True


def test_challenge_page_with_a_200_status_and_no_cached_row_raises_502(
    monkeypatch: pytest.MonkeyPatch,
    cache_service: CacheService,
) -> None:
    """Without a cached row the challenge page becomes a 502 refusal error."""
    def handle_request(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            headers={"content-type": "text/html"},
            content=b"<html>Just a moment...</html>",
        )

    service = _service(monkeypatch, cache_service)

    async def exercise() -> None:
        service.client = httpx.AsyncClient(transport=httpx.MockTransport(handle_request))
        try:
            await service.get_user_info(HANDLE)
        finally:
            await service.close()

    with pytest.raises(cf_api_module.CodeforcesAPIError) as excinfo:
        anyio.run(exercise)

    assert excinfo.value.status_code == 502
    assert excinfo.value.upstream_refusal is True


def test_genuine_miss_still_raises_the_mapped_error(
    monkeypatch: pytest.MonkeyPatch,
    cache_service: CacheService,
) -> None:
    """A 404 is a definitive answer, so no stale row may replace it."""
    def handle_request(request: httpx.Request) -> httpx.Response:
        return httpx.Response(404, json={"comment": "x"})

    service = _service(monkeypatch, cache_service)

    async def exercise() -> None:
        service.client = httpx.AsyncClient(transport=httpx.MockTransport(handle_request))
        try:
            await service.get_user_info(HANDLE)
        finally:
            await service.close()

    with pytest.raises(cf_api_module.CodeforcesAPIError) as excinfo:
        anyio.run(exercise)

    assert excinfo.value.status_code == 404
    assert excinfo.value.upstream_refusal is False


def test_quota_exhaustion_serves_stale_data_and_issues_no_upstream_call(
    monkeypatch: pytest.MonkeyPatch,
    cache_service: CacheService,
) -> None:
    """A spent upstream budget serves the expired row without any request."""
    request_count = 0

    def handle_request(request: httpx.Request) -> httpx.Response:
        nonlocal request_count
        request_count += 1
        return httpx.Response(200, json={"status": "OK", "result": []})

    service = _service(monkeypatch, cache_service, pacer=ExhaustedPacer())

    async def exercise() -> tuple[CFUser, bool]:
        service.client = httpx.AsyncClient(transport=httpx.MockTransport(handle_request))
        try:
            await cache_service.set(
                service._build_cache_key("user.info", {"handles": HANDLE}),
                STALE_PAYLOAD,
                ttl=-1,
            )
            user = await service.get_user_info(HANDLE)
            return user, service.is_stale_response()
        finally:
            await service.close()

    user, stale = anyio.run(exercise)

    assert user.handle == HANDLE
    assert user.rating == 3000
    assert stale is True
    assert request_count == 0


def test_quota_exhaustion_without_a_cached_row_is_a_retryable_error(
    monkeypatch: pytest.MonkeyPatch,
    cache_service: CacheService,
) -> None:
    """An exhausted budget without a fallback becomes a mapped service error."""
    service = _service(monkeypatch, cache_service, pacer=ExhaustedPacer())

    async def exercise() -> None:
        service.client = httpx.AsyncClient(transport=httpx.MockTransport(
            lambda request: pytest.fail("No upstream request should be made")
        ))
        try:
            await service.get_user_info(HANDLE)
        finally:
            await service.close()

    with pytest.raises(cf_api_module.CodeforcesAPIError) as error:
        anyio.run(exercise)
    assert error.value.status_code == 503
    assert error.value.upstream_refusal is True


def test_fresh_response_carries_no_stale_marker_and_a_cache_miss_marker(
    monkeypatch: pytest.MonkeyPatch,
    cache_service: CacheService,
) -> None:
    """A fresh upstream answer is not stale, and the second call is a cache hit."""
    def handle_request(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"status": "OK", "result": [{"handle": HANDLE}]})

    service = _service(monkeypatch, cache_service)

    async def exercise() -> tuple[bool, str, str]:
        service.client = httpx.AsyncClient(transport=httpx.MockTransport(handle_request))
        try:
            await service.get_user_info(HANDLE)
            first_state = service.cache_state()
            stale = service.is_stale_response()
            await service.get_user_info(HANDLE)
            return stale, first_state, service.cache_state()
        finally:
            await service.close()

    stale, first_state, second_state = anyio.run(exercise)

    assert stale is False
    assert first_state == "miss"
    assert second_state == "hit"


def test_batch_lookup_serves_the_expired_batch_row_without_refreshing_its_ttl(
    monkeypatch: pytest.MonkeyPatch,
    cache_service: CacheService,
) -> None:
    """The batch lookup degrades to the expired batch row and keeps it expired."""
    handles = ["Tourist", "Petr"]

    def handle_request(request: httpx.Request) -> httpx.Response:
        return httpx.Response(429, json={"comment": "x"})

    service = _service(monkeypatch, cache_service)

    async def exercise() -> tuple[dict[str, CFUser | None], bool, bool]:
        service.client = httpx.AsyncClient(transport=httpx.MockTransport(handle_request))
        try:
            batch_key = service._build_cache_key(
                "user.info.batch",
                {"handles": ";".join(handle.lower() for handle in handles)},
            )
            await cache_service.set(
                batch_key,
                {"users": [{"handle": "Tourist"}, {"handle": "Petr"}]},
                ttl=-1,
            )
            users = await service.get_users_info(handles)
            stale = service.is_stale_response()
            still_expired = (await cache_service.get(batch_key)) is None
            return users, stale, still_expired
        finally:
            await service.close()

    users, stale, still_expired = anyio.run(exercise)

    assert users["tourist"] is not None
    assert users["tourist"].handle == "Tourist"
    assert users["petr"] is not None
    assert users["petr"].handle == "Petr"
    assert stale is True
    assert still_expired is True
