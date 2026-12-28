"""Bounded queue admission, expiry and Worker overload recovery."""
from __future__ import annotations

import json
from contextlib import closing
from pathlib import Path

import anyio
import pytest

import backend.services.cf_api as cf_api
from backend.services.cache import CacheService
from backend.services.pacer_state import MAX_PENDING_TICKETS, PacerQueueFull, PacedUpstreamQueue, PendingTicket, UpstreamResult
from backend.services.pacing import NoOpPacer, PacerQuotaExhausted
from backend.services.worker_upstream import WorkerUpstreamClient
from backend.storage import D1Database, SqliteDatabase
from d1_fakes import d1_environment, migrated_connection
from test_pacer_state import InMemoryPacerStorage


def test_queue_rejects_overload_and_drops_expired_without_spending_a_slot() -> None:
    async def run() -> None:
        now = [100.0]
        store = InMemoryPacerStorage()
        queue = PacedUpstreamQueue(store, lambda: now[0], 2)
        for i in range(MAX_PENDING_TICKETS):
            await queue.submit(PendingTicket(str(i), "user.info", expires_at=99 if i < 3 else 200))
        with pytest.raises(PacerQueueFull):
            await queue.submit(PendingTicket("extra", "user.info"))
        claim = await queue.claim_head()
        assert claim.granted and claim.expired_count == 3 and claim.pending[0].ticket_id == "3"
        assert claim.next_allowed_at == 102
        for i in range(3):
            payload = await queue.collect(str(i))
            assert payload and UpstreamResult.decode(payload).status_code == 503
        assert not (await queue.claim_head()).granted
        await queue.complete("3", "result")
        assert len(store.state.pending) == MAX_PENDING_TICKETS - 4
    anyio.run(run)


def test_worker_overload_uses_stale_cache_or_retryable_503(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    async def exercise(database: D1Database | SqliteDatabase) -> None:
        cache = CacheService(database)
        await cache.init_db()
        monkeypatch.setattr(cf_api, "cache_service", cache)
        client = WorkerUpstreamClient()

        async def overloaded(action: str, body: bytes) -> str:
            assert action == "submit" and json.loads(body)["endpoint"] == "user.info"
            return '{"status":"overloaded"}'

        monkeypatch.setattr(client, "_call", overloaded)
        service = cf_api.CodeforcesAPIService(pacer=NoOpPacer())
        service.client = client
        await cache.set(service._build_cache_key("user.info", {"handles": "tourist"}), [{"handle": "tourist"}], ttl=-1)
        assert await service._request("user.info", {"handles": "tourist"}) == [{"handle": "tourist"}]
        assert service.is_stale_response()
        with pytest.raises(cf_api.CodeforcesAPIError) as error:
            await service._request("user.info", {"handles": "uncached"})
        assert error.value.status_code == 503 and error.value.upstream_refusal
        with pytest.raises(PacerQuotaExhausted):
            await client.get("https://codeforces.com/api/user.info", {"handles": "uncached"})

    async def run() -> None:
        await exercise(SqliteDatabase(str(tmp_path / "cache.db")))
        with closing(migrated_connection()) as connection:
            async with d1_environment(connection) as database:
                await exercise(database)
    anyio.run(run)
