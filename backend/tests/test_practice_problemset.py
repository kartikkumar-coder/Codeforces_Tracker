"""Practice projection retains the shared full cache on native and Worker paths."""
from __future__ import annotations

import json
from contextlib import closing
from pathlib import Path

import anyio
import httpx
import pytest

import backend.routes.general as general
import backend.services.cf_api as cf_api
from backend.services.cache import CacheService
from backend.services.pacer_state import UpstreamResult
from backend.services.pacing import NoOpPacer
from backend.services.worker_upstream import WorkerUpstreamClient
from backend.storage import D1Database, SqliteDatabase, reset_request_environment, set_request_environment
from d1_fakes import FakeD1Binding, FakeRequestScope, FakeWorkerEnvironment, migrated_connection
from main import app
from test_worker_upstream import FakePacerNamespace, FakePacerStub


def fixture_problemset(count: int = 1000) -> dict:
    problems = [
        {"contestId": 1000 + i // 5, "index": "ABCDE"[i % 5], "name": f"Example problem {i}",
         "type": "PROGRAMMING", "rating": 800 + i % 20 * 100,
         "tags": ["implementation", "math", "greedy"], **({"points": 500.0} if i % 4 == 0 else {})}
        for i in range(count)
    ]
    problems.append({"problemsetName": "acmsguru", "index": "109", "name": "Legacy", "type": "PROGRAMMING", "tags": []})
    return {"problems": problems, "problemStatistics": [
        {"contestId": p["contestId"], "index": p["index"], "solvedCount": 100 + i}
        for i, p in enumerate(problems[:-1])
    ]}


class FixtureWorkerEnvironment(FakeWorkerEnvironment):
    def __init__(self, binding: FakeD1Binding, stub: FakePacerStub) -> None:
        super().__init__(binding)
        self.namespace = FakePacerNamespace(stub)

    @property
    def PACER(self) -> FakePacerNamespace:
        return self.namespace


async def exercise(monkeypatch: pytest.MonkeyPatch, database: SqliteDatabase | D1Database,
                   worker: bool) -> dict[str, int]:
    payload = fixture_problemset()
    cache = CacheService(database)
    await cache.init_db()
    service = cf_api.CodeforcesAPIService(pacer=NoOpPacer())
    calls = 0

    def upstream(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        return httpx.Response(200, json={"status": "OK", "result": payload})

    if worker:
        service.client = WorkerUpstreamClient()
    else:
        service.client = httpx.AsyncClient(transport=httpx.MockTransport(upstream))
    monkeypatch.setattr(cf_api, "cache_service", cache)
    monkeypatch.setattr(general, "cf_api_service", service)
    try:
        transport = httpx.ASGITransport(app=app)  # type: ignore[arg-type]
        async with httpx.AsyncClient(transport=transport, base_url="https://test.example") as client:
            compact = await client.get("/api/general/problems", params={"view": "practice"})
            full = await client.get("/api/general/problems")
            invalid = await client.get("/api/general/problems", params={"view": "unknown"})
        assert compact.status_code == full.status_code == 200
        assert invalid.status_code == 422
        assert compact.headers["x-cf-cache"] == "MISS"
        assert full.headers["x-cf-cache"] == "HIT"
        assert full.json()["data"] == payload
        projected = compact.json()["data"]
        assert set(projected) == {"problems"}
        assert projected["problems"] == [
            {key: value for key, value in problem.items() if key in {"contestId", "index", "name", "type", "rating", "tags"}}
            for problem in payload["problems"]
        ]
        if not worker:
            assert calls == 1
        # A stale full cache must produce the same projection and freshness marker.
        await cache.set(service._build_cache_key("problemset.problems", {}), payload, ttl=-1)

        async def refuse(*args: object, **kwargs: object) -> None:
            raise cf_api.CodeforcesAPIError("fixture refusal", status_code=503, upstream_refusal=True)

        monkeypatch.setattr(service, "_request_upstream", refuse)
        async with httpx.AsyncClient(transport=transport, base_url="https://test.example") as client:
            stale = await client.get("/api/general/problems", params={"view": "practice"})
        assert stale.status_code == 200 and stale.headers["x-cf-stale"] == "1"
        assert stale.json()["data"] == projected
        return {"full": len(full.content), "compact": len(compact.content)}
    finally:
        await service.close()


def test_native_and_worker_compact_responses_match(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    async def run() -> dict[str, int]:
        native = await exercise(monkeypatch, SqliteDatabase(str(tmp_path / "cache.db")), False)
        with closing(migrated_connection()) as connection:
            stub = FakePacerStub([{"status": "ready", "payload": UpstreamResult(
                200, json.dumps({"status": "OK", "result": fixture_problemset()}), "application/json",
            ).encode()}])
            environment = FixtureWorkerEnvironment(FakeD1Binding(connection), stub)
            token = set_request_environment(FakeRequestScope(environment))
            try:
                worker = await exercise(monkeypatch, D1Database(), True)
            finally:
                reset_request_environment(token)
            assert [command["action"] for command in stub.commands] == ["submit", "collect"]
            assert worker == native
        assert native["compact"] < native["full"] * 0.8
        return native

    sizes = anyio.run(run)
    print(f"Controlled response bytes: full={sizes['full']}, practice={sizes['compact']}")
