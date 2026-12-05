"""Regression tests for Codeforces API cache behavior."""
import anyio
import httpx
import pytest
from fastapi.testclient import TestClient

import backend.services.cf_api as cf_api_module
from backend.models import CFSubmission
from backend.services.cache import CacheService
from main import app


def test_cf_api_reuses_cached_falsy_payload(
    monkeypatch: pytest.MonkeyPatch,
    cache_service: CacheService,
) -> None:
    """A cached empty payload is reused without making another HTTP request."""
    monkeypatch.setattr(cf_api_module, "cache_service", cache_service)
    service = cf_api_module.CodeforcesAPIService()
    request_count = 0

    def handle_request(request: httpx.Request) -> httpx.Response:
        nonlocal request_count
        request_count += 1
        if request_count == 1:
            return httpx.Response(200, json={"status": "OK", "result": {}})
        raise AssertionError("cached response must not trigger another HTTP request")

    async def exercise_request() -> tuple[dict[str, None], dict[str, None]]:
        service.client = httpx.AsyncClient(
            transport=httpx.MockTransport(handle_request),
        )
        try:
            first = await service.get_problemset()
            second = await service.get_problemset()
            return first, second
        finally:
            await service.close()

    first, second = anyio.run(exercise_request)

    assert first == {}
    assert second == {}
    assert request_count == 1


def test_non_contest_submission_without_contest_id_loads(
    monkeypatch: pytest.MonkeyPatch,
    cache_service: CacheService,
) -> None:
    """A non-contest submission is accepted and served without a contest id."""
    submission = {
        "id": 38122713,
        "creationTimeSeconds": 1526068231,
        "relativeTimeSeconds": 0,
        "verdict": "OK",
        "problem": {
            "problemsetName": "acmsguru",
            "index": "109",
            "name": "Magic of David Copperfield II",
            "type": "PROGRAMMING",
            "tags": ["*special"],
        },
    }
    parsed = CFSubmission.model_validate(submission)
    assert parsed.contestId is None

    def handle_request(request: httpx.Request) -> httpx.Response:
        endpoint = request.url.path.rsplit("/", 1)[-1]
        if endpoint == "user.status":
            result = [submission]
        elif endpoint == "user.info":
            result = [{"handle": request.url.params["handles"]}]
        elif endpoint == "user.rating":
            result = []
        else:
            raise AssertionError(f"unexpected Codeforces endpoint: {endpoint}")
        return httpx.Response(200, json={"status": "OK", "result": result})

    monkeypatch.setattr(cf_api_module, "cache_service", cache_service)
    service = cf_api_module.cf_api_service
    original_client = service.client
    service.client = httpx.AsyncClient(transport=httpx.MockTransport(handle_request))

    try:
        with TestClient(app) as client:
            submissions = client.get("/api/user/acmsguru-user/submissions")
            stats = client.get("/api/user/acmsguru-user/stats")
    finally:
        anyio.run(service.close)
        service.client = original_client

    assert submissions.status_code == 200
    assert submissions.json()["data"][0]["contest_id"] is None
    assert stats.status_code == 200
    assert stats.json()["data"]["stats"]["total_submissions"] == 1
