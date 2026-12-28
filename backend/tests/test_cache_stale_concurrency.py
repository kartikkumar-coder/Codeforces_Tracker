"""A stale fallback cannot be promoted by a later compound lookup."""
from __future__ import annotations

from contextlib import closing
from pathlib import Path

import anyio
import httpx
import pytest

import backend.services.cf_api as cf_api
from backend.services.cache import CacheService
from backend.services.pacing import NoOpPacer
from backend.storage import D1Database, SqliteDatabase
from d1_fakes import d1_environment, migrated_connection


async def exercise(database: D1Database | SqliteDatabase, monkeypatch: pytest.MonkeyPatch, individual: bool) -> None:
    cache = CacheService(database)
    await cache.init_db()
    monkeypatch.setattr(cf_api, "cache_service", cache)
    service = cf_api.CodeforcesAPIService(pacer=NoOpPacer())
    healthy = False

    def upstream(request: httpx.Request) -> httpx.Response:
        handles = request.url.params.get("handles", "")
        if request.url.path.endswith("user.rating"):
            return httpx.Response(503)
        if individual and ";" in handles and not healthy:
            return httpx.Response(400, json={"status": "FAILED", "comment": "Invalid request"})
        if "tourist" in handles and not healthy:
            return httpx.Response(503)
        return httpx.Response(200, json={"status": "OK", "result": [
            {"handle": handle, "rating": 1200} for handle in handles.split(";")
        ]})

    service.client = httpx.AsyncClient(transport=httpx.MockTransport(upstream))
    try:
        rating_key = service._build_cache_key("user.rating", {"handle": "tourist"})
        single_key = service._build_cache_key("user.info", {"handles": "tourist"})
        handles = ["tourist", "petr"] if individual else ["tourist"]
        batch_key = service._build_cache_key("user.info.batch", {"handles": ";".join(handles)})
        await cache.set(rating_key, [], ttl=-1)
        await cache.set(single_key, [{"handle": "tourist", "rating": 1000}], ttl=-1)
        await service._request("user.rating", {"handle": "tourist"})
        assert service.is_stale_response()
        users = await service.get_users_info(handles)
        assert users["tourist"] is not None and users["tourist"].rating == 1000
        assert await cache.get(single_key) is None
        assert await cache.get(batch_key) is None
        healthy = True
        refreshed = await service.get_users_info(handles)
        assert refreshed["tourist"] is not None and refreshed["tourist"].rating == 1200
        assert await cache.get(single_key) == [{"handle": "tourist", "rating": 1200}]
        assert await cache.get(batch_key) is not None
    finally:
        await service.close()


@pytest.mark.parametrize("individual", [False, True])
def test_stale_compound_lookups_on_sqlite_and_d1(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, individual: bool,
) -> None:
    async def run() -> None:
        await exercise(SqliteDatabase(str(tmp_path / "cache.db")), monkeypatch, individual)
        with closing(migrated_connection()) as connection:
            async with d1_environment(connection) as database:
                await exercise(database, monkeypatch, individual)
    anyio.run(run)
