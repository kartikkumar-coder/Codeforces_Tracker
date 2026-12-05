"""Regression tests for contained Codeforces upstream-request pacing."""
import asyncio
from pathlib import Path
from typing import Literal

import anyio
import httpx
import pytest

import backend.services.cf_api as cf_api_module
from backend.config import Settings
from backend.models import UserStatsResponse
from backend.services.cache import CacheService
from backend.services.cf_api import CodeforcesAPIService


PACING_INTERVAL = 0.05
TIME_TOLERANCE = 1e-9
CodeforcesValue = str | int | list[str] | dict[str, str | int | list[str]]


class FakeClock:
    """Mutable monotonic clock whose sleeps advance time deterministically."""

    def __init__(self) -> None:
        self.now = 0.0
        self.sleep_delays: list[float] = []

    def monotonic(self) -> float:
        """Return the current fake monotonic time."""
        return self.now

    async def sleep(self, delay: float) -> None:
        """Advance fake time by the requested delay."""
        self.now += delay
        self.sleep_delays.append(delay)
        await anyio.lowlevel.checkpoint()


class CodeforcesStub:
    """Serve Codeforces responses while recording upstream request starts."""

    def __init__(self, clock: FakeClock) -> None:
        self.clock = clock
        self.starts: list[tuple[str, float]] = []

    def install(self, service: CodeforcesAPIService) -> None:
        """Install an in-memory transport on the service."""
        def handle_request(request: httpx.Request) -> httpx.Response:
            endpoint = request.url.path.rsplit("/", 1)[-1]
            self.starts.append((endpoint, self.clock.monotonic()))
            result: list[dict[str, CodeforcesValue]] = []
            if endpoint == "user.info":
                result = [{"handle": request.url.params["handles"]}]
            elif endpoint == "user.status":
                result = [
                    {
                        "id": 1,
                        "contestId": 10,
                        "creationTimeSeconds": 1_700_000_000,
                        "relativeTimeSeconds": 100,
                        "problem": {
                            "contestId": 10,
                            "index": "A",
                            "name": "Problem",
                            "tags": ["implementation"],
                        },
                        "verdict": "OK",
                        "programmingLanguage": "Python",
                    }
                ]
            elif endpoint == "user.rating":
                result = [
                    {
                        "contestId": 10,
                        "contestName": "Contest",
                        "handle": request.url.params["handle"],
                        "rank": 100,
                        "ratingUpdateTimeSeconds": 1_700_000_000,
                        "oldRating": 1200,
                        "newRating": 1300,
                    }
                ]
            else:
                raise AssertionError(f"unexpected Codeforces endpoint: {endpoint}")
            return httpx.Response(200, json={"status": "OK", "result": result})

        service.client = httpx.AsyncClient(transport=httpx.MockTransport(handle_request))


@pytest.fixture
def fake_clock(monkeypatch: pytest.MonkeyPatch) -> FakeClock:
    """Replace the service clock and sleep with deterministic test doubles."""
    clock = FakeClock()
    monkeypatch.setattr(cf_api_module, "monotonic", clock.monotonic, raising=False)
    monkeypatch.setattr(cf_api_module, "sleep", clock.sleep, raising=False)
    return clock


@pytest.fixture
def codeforces_stub(fake_clock: FakeClock) -> CodeforcesStub:
    """Provide an in-memory Codeforces transport that records request starts."""
    return CodeforcesStub(fake_clock)


@pytest.fixture
def pacing_service(
    monkeypatch: pytest.MonkeyPatch,
    cache_service: CacheService,
) -> CodeforcesAPIService:
    """Create an isolated service with a short explicit pacing interval."""
    monkeypatch.setattr(cf_api_module, "cache_service", cache_service)
    service = cf_api_module.CodeforcesAPIService()
    service.settings = service.settings.model_copy(
        update={"cf_api_min_request_interval": PACING_INTERVAL}
    )
    return service


def test_get_user_stats_spaces_actual_upstream_requests(
    pacing_service: CodeforcesAPIService,
    codeforces_stub: CodeforcesStub,
    fake_clock: FakeClock,
) -> None:
    """Stats requests start no closer than the configured minimum interval."""
    async def exercise() -> UserStatsResponse:
        codeforces_stub.install(pacing_service)
        try:
            return await pacing_service.get_user_stats("Tourist")
        finally:
            await pacing_service.close()

    result = anyio.run(exercise)

    assert isinstance(result, UserStatsResponse)
    assert [endpoint for endpoint, _ in codeforces_stub.starts] == [
        "user.info",
        "user.status",
        "user.rating",
    ]
    starts = [started_at for _, started_at in codeforces_stub.starts]
    assert all(
        later - earlier >= PACING_INTERVAL - TIME_TOLERANCE
        for earlier, later in zip(starts, starts[1:])
    )
    assert fake_clock.sleep_delays == [PACING_INTERVAL, PACING_INTERVAL]


def test_cached_stats_result_does_not_consume_the_pacing_wait(
    pacing_service: CodeforcesAPIService,
    codeforces_stub: CodeforcesStub,
    fake_clock: FakeClock,
) -> None:
    """A cache hit returns immediately without delaying the next actual request."""
    async def exercise() -> None:
        codeforces_stub.install(pacing_service)
        try:
            await pacing_service.get_user_info("Tourist")
            codeforces_stub.starts.clear()
            await pacing_service.get_user_stats("Tourist")
        finally:
            await pacing_service.close()

    anyio.run(exercise)

    assert [endpoint for endpoint, _ in codeforces_stub.starts] == [
        "user.status",
        "user.rating",
    ]
    assert codeforces_stub.starts[0][1] == 0.0
    assert (
        codeforces_stub.starts[1][1] - codeforces_stub.starts[0][1]
        >= PACING_INTERVAL - TIME_TOLERANCE
    )
    assert fake_clock.sleep_delays == [PACING_INTERVAL]


@pytest.mark.parametrize(
    ("method_name", "expected_endpoint"),
    [
        pytest.param("get_user_info", "user.info", id="user-info"),
        pytest.param("get_user_rating_history", "user.rating", id="rating-history"),
        pytest.param("get_user_submissions", "user.status", id="submissions"),
    ],
)
def test_single_request_methods_are_not_paced(
    pacing_service: CodeforcesAPIService,
    codeforces_stub: CodeforcesStub,
    fake_clock: FakeClock,
    method_name: Literal["get_user_info", "get_user_rating_history", "get_user_submissions"],
    expected_endpoint: str,
) -> None:
    """Other service methods make one immediate upstream request each."""
    async def exercise() -> None:
        codeforces_stub.install(pacing_service)
        try:
            match method_name:
                case "get_user_info":
                    await pacing_service.get_user_info("Tourist")
                case "get_user_rating_history":
                    await pacing_service.get_user_rating_history("Tourist")
                case "get_user_submissions":
                    await pacing_service.get_user_submissions("Tourist")
                case unreachable:
                    raise AssertionError(f"unexpected method: {unreachable}")
        finally:
            await pacing_service.close()

    anyio.run(exercise)

    assert [endpoint for endpoint, _ in codeforces_stub.starts] == [expected_endpoint]
    assert fake_clock.sleep_delays == []


def test_concurrent_stats_callers_share_the_pacing_gate(
    pacing_service: CodeforcesAPIService,
    codeforces_stub: CodeforcesStub,
) -> None:
    """Concurrent stats callers cannot pass the upstream pacing gate together."""
    async def exercise() -> None:
        codeforces_stub.install(pacing_service)
        try:
            await asyncio.gather(
                pacing_service.get_user_stats("Tourist"),
                pacing_service.get_user_stats("Petr"),
            )
        finally:
            await pacing_service.close()

    anyio.run(exercise)

    starts = [started_at for _, started_at in codeforces_stub.starts]
    assert len(starts) == 6
    assert all(
        later - earlier >= PACING_INTERVAL - TIME_TOLERANCE
        for earlier, later in zip(starts, starts[1:])
    ), codeforces_stub.starts


def test_minimum_upstream_interval_defaults_to_two_seconds(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The production default follows Codeforces' two-second guidance."""
    monkeypatch.chdir(tmp_path)
    monkeypatch.delenv("CF_API_MIN_REQUEST_INTERVAL", raising=False)

    assert Settings().cf_api_min_request_interval == 2.0


def test_minimum_upstream_interval_is_environment_overridable(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The minimum interval can be overridden through its environment variable."""
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("CF_API_MIN_REQUEST_INTERVAL", "0.125")

    assert Settings().cf_api_min_request_interval == 0.125
