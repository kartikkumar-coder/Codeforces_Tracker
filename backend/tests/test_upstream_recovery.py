"""Malformed upstream envelopes recover through native and Worker caches."""
from __future__ import annotations

import json
from contextlib import closing
from pathlib import Path

import anyio
import httpx
import pytest

import backend.services.cf_api as cf_api
from backend.services.cache import CacheService
from backend.services.pacer_state import UpstreamResult
from backend.services.pacing import NoOpPacer
from backend.services.upstream import CodeforcesAPIError
from backend.services.worker_upstream import WorkerUpstreamClient
from backend.storage import D1Database, SqliteDatabase, reset_request_environment, set_request_environment
from d1_fakes import FakeD1Binding, FakeRequestScope, FakeWorkerEnvironment, migrated_connection
from test_worker_upstream import FakePacerNamespace, FakePacerStub


class RecoveryWorkerEnvironment(FakeWorkerEnvironment):
    def __init__(self, binding: FakeD1Binding, stub: FakePacerStub) -> None:
        super().__init__(binding)
        self.namespace = FakePacerNamespace(stub)

    @property
    def PACER(self) -> FakePacerNamespace:
        return self.namespace


async def exercise(monkeypatch: pytest.MonkeyPatch, database: SqliteDatabase | D1Database,
                   payload: dict[str, object], worker: bool) -> None:
    cache = CacheService(database)
    await cache.init_db()
    monkeypatch.setattr(cf_api, "cache_service", cache)
    service = cf_api.CodeforcesAPIService(pacer=NoOpPacer())
    if worker:
        service.client = WorkerUpstreamClient()
    else:
        service.client = httpx.AsyncClient(transport=httpx.MockTransport(lambda _: httpx.Response(200, json=payload)))
    try:
        key = service._build_cache_key("user.info", {"handles": "tourist"})
        await cache.set(key, [{"handle": "tourist"}], ttl=-1)
        assert await service._request("user.info", {"handles": "tourist"}) == [{"handle": "tourist"}]
        assert service.is_stale_response()
        with pytest.raises(CodeforcesAPIError) as raised:
            await service._request("user.info", {"handles": "uncached"})
        assert raised.value.status_code == 502 and raised.value.upstream_refusal
    finally:
        await service.close()


@pytest.mark.parametrize("payload", [{"status": "OK"}, {"status": "FAILED", "comment": None}])
def test_malformed_envelope_fallback_on_sqlite_and_worker(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, payload: dict[str, object],
) -> None:
    async def run() -> None:
        await exercise(monkeypatch, SqliteDatabase(str(tmp_path / "cache.db")), payload, False)
        with closing(migrated_connection()) as connection:
            stub = FakePacerStub([{"status": "ready", "payload": UpstreamResult(
                200, json.dumps(payload), "application/json",
            ).encode()}])
            environment = RecoveryWorkerEnvironment(FakeD1Binding(connection), stub)
            token = set_request_environment(FakeRequestScope(environment))
            try:
                await exercise(monkeypatch, D1Database(), payload, True)
            finally:
                reset_request_environment(token)
            assert [command["action"] for command in stub.commands] == ["submit", "collect", "submit", "collect"]
    anyio.run(run)
