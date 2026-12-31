"""Regression tests for the public, source-versioned Practice index."""
from __future__ import annotations

import json
import sqlite3
import time
from contextlib import closing
from typing import TYPE_CHECKING, Any

import anyio
import pytest
from fastapi.testclient import TestClient

import backend.routes.general as general
from backend.services.cache import CacheService
from backend.services.practice_catalog import build_catalog_index, catalog_page_from_index
from backend.services.practice_catalog_index import (
    MAX_INDEX_BYTES,
    MAX_INDEXES,
    SOURCE_KEY,
    PracticeCatalogIndexStore,
    filter_key,
)
from backend.storage import D1Database, SqliteDatabase
from backend.tests.d1_fakes import MIGRATIONS_DIR, FakeD1Binding, migrated_connection
from main import app

if TYPE_CHECKING:
    from collections.abc import Iterator
    from pathlib import Path


@pytest.fixture(params=["sqlite", "d1"])
def index_store(request: pytest.FixtureRequest, tmp_path: Path) -> Iterator[PracticeCatalogIndexStore]:
    """Exercise the same storage contract on native SQLite and migrated D1."""
    if request.param == "d1":
        with closing(migrated_connection()) as connection:
            yield PracticeCatalogIndexStore(D1Database(FakeD1Binding(connection)))
    else:
        database = SqliteDatabase(str(tmp_path / "index.db"))
        anyio.run(CacheService(database).init_db)
        store = PracticeCatalogIndexStore(database)
        anyio.run(store.init_db)
        yield store


def fixture_problems(name: str = "First") -> list[dict]:
    """Return a small public catalog with eligible and ineligible problems."""
    return [
        {"contestId": 1, "index": "A", "name": name, "type": "PROGRAMMING",
         "rating": 800, "tags": ["graphs"]},
        {"contestId": 2, "index": "B", "name": "Second", "type": "PROGRAMMING",
         "rating": 1000, "tags": ["graphs", "trees"]},
        {"contestId": 3, "index": "A", "name": "Unrated", "type": "PROGRAMMING",
         "tags": ["graphs"]},
    ]


def index_for(problems: list[dict]) -> dict:
    """Build an index with a curated exception to the exclusion rule."""
    return build_catalog_index(
        problems, tags=frozenset(["graphs"]), curated=frozenset(["2B"]),
        excluded=frozenset(["trees"]), minimum_rating=800,
    )


async def write_source(store: PracticeCatalogIndexStore, name: str, expiry: float) -> None:
    """Write a source snapshot as the upstream cache would."""
    await store.database.execute(
        "INSERT OR REPLACE INTO cache (key, data, expires_at) VALUES (?, ?, ?)",
        (SOURCE_KEY, json.dumps({"problems": fixture_problems(name)}), expiry),
    )


@pytest.mark.anyio
async def test_index_is_bound_to_source_generation_and_freshness(index_store: PracticeCatalogIndexStore) -> None:
    """Refresh, deletion and expiry never serve an obsolete derived index."""
    store = index_store
    expiry = time.time() + 600
    await write_source(store, "First", expiry)
    source = await store.source()
    assert source is not None
    generation, problems = source
    index = index_for(problems)
    key = filter_key(frozenset(["graphs"]), frozenset(["2B"]), frozenset(["trees"]), 800, None)
    await store.put(key, generation, index)
    assert await store.get(key) == index
    assert catalog_page_from_index(index, offset=1, limit=1, version=index["version"])["versionChanged"] is False

    # Equal expiry is intentional. The source revision must still change.
    await write_source(store, "Updated", expiry)
    updated = await store.source()
    assert updated is not None and updated[0] != generation
    assert await store.get(key) is None
    # A build that finished after the refresh must not overwrite the new generation.
    await store.put(key, generation, index)
    assert await store.get(key) is None
    await store.put(key, updated[0], index_for(updated[1]))
    stored = await store.get(key)
    assert stored is not None and stored["problems"][0]["name"] == "Updated"

    await store.database.execute("UPDATE cache SET expires_at = ? WHERE key = ?", (time.time() - 1, SOURCE_KEY))
    assert await store.get(key) is None
    assert await store.source() is None
    await store.database.execute("DELETE FROM cache WHERE key = ?", (SOURCE_KEY,))
    assert await store.database.fetch_one("SELECT * FROM practice_catalog_index") is None
    await write_source(store, "Recreated", expiry)
    recreated = await store.source()
    assert recreated is not None and recreated[0] != updated[0]
    assert await store.get(key) is None


@pytest.mark.anyio
async def test_cached_pages_match_full_index_without_loading_it(index_store: PracticeCatalogIndexStore) -> None:
    """SQLite and D1 return identical ordered pages, including empty and changed versions."""
    store = index_store
    await write_source(store, "First", time.time() + 600)
    source = await store.source()
    assert source is not None
    index = index_for(source[1])
    await store.put("page-test", source[0], index)
    for offset, limit in ((0, 1), (1, 1), (0, 10), (2, 1), (100, 5)):
        for version in (None, index["version"], "0" * 64):
            expected = catalog_page_from_index(index, offset=offset, limit=limit, version=version)
            assert await store.get_page("page-test", offset=offset, limit=limit, version=version) == expected
    await write_source(store, "Updated", time.time() + 600)
    assert await store.get_page("page-test", offset=0, limit=1, version=None) is None


@pytest.mark.anyio
async def test_cached_page_read_strategy_changes_at_large_page_boundary(
    index_store: PracticeCatalogIndexStore, monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Small pages avoid loading the full index and large pages retain the fast path."""
    store = index_store
    await write_source(store, "First", time.time() + 600)
    source = await store.source()
    assert source is not None
    index = index_for(source[1])
    await store.put("page-test", source[0], index)
    get = store.get
    calls = []

    async def tracked_get(key: str) -> dict[str, Any] | None:
        calls.append(key)
        return await get(key)

    monkeypatch.setattr(store, "get", tracked_get)
    for limit in (499, 500):
        assert await store.get_page("page-test", offset=0, limit=limit, version=None) == (
            catalog_page_from_index(index, offset=0, limit=limit, version=None)
        )
    assert calls == ["page-test"]


@pytest.mark.anyio
async def test_index_storage_is_bounded(index_store: PracticeCatalogIndexStore) -> None:
    """Arbitrary public filters cannot grow storage without bound."""
    store = index_store
    await write_source(store, "First", time.time() + 600)
    source = await store.source()
    assert source is not None
    for number in range(MAX_INDEXES + 3):
        await store.put(str(number), source[0], index_for(source[1]))
    row = await store.database.fetch_one("SELECT COUNT(*) AS count FROM practice_catalog_index")
    assert row is not None and row["count"] == MAX_INDEXES
    await store.put("oversize", source[0], {"problems": ["x" * MAX_INDEX_BYTES], "version": "x"})
    assert await store.get("oversize") is None


def test_catalog_route_reuses_index_and_restarts_on_refresh(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Pages share one build and a changed source rejects the old cursor version."""
    database = SqliteDatabase(str(tmp_path / "route.db"))
    anyio.run(CacheService(database).init_db)
    store = PracticeCatalogIndexStore(database)
    anyio.run(store.init_db)
    anyio.run(write_source, store, "First", time.time() + 600)
    monkeypatch.setattr(general, "practice_catalog_index_store", store)
    builds = []
    def build(*args: Any, **kwargs: Any) -> dict:
        builds.append(1)
        return build_catalog_index(*args, **kwargs)
    monkeypatch.setattr(general, "build_catalog_index", build)
    with TestClient(app) as client:
        first = client.get("/api/general/practice/catalog", params={"tags": "graphs", "limit": 1})
        assert first.status_code == 200 and first.headers["X-CF-Cache"] == "HIT"
        version = first.json()["data"]["version"]
        second = client.get("/api/general/practice/catalog", params={
            "tags": "graphs", "offset": 1, "limit": 1, "version": version,
        })
        assert second.status_code == 200
        cursor = first.json()["data"]["nextCursor"]
        assert isinstance(cursor, str)
        cursor_page = client.get("/api/general/practice/catalog", params={
            "tags": "graphs", "cursor": cursor, "limit": 1,
        })
        assert cursor_page.json()["data"]["problems"] == second.json()["data"]["problems"]
        assert cursor_page.json()["data"]["nextCursor"] is None
        assert client.get("/api/general/practice/catalog", params={
            "tags": "trees", "cursor": cursor,
        }).status_code == 422
        assert client.get("/api/general/practice/catalog", params={
            "tags": "graphs", "cursor": "invalid",
        }).status_code == 422
        assert client.get("/api/general/practice/catalog", params={
            "tags": "graphs", "cursor": cursor, "offset": 1,
        }).status_code == 422
        assert len(builds) == 1
        anyio.run(write_source, store, "Changed", time.time() + 600)
        changed = client.get("/api/general/practice/catalog", params={"tags": "graphs", "version": version})
        assert changed.status_code == 409
        assert client.get("/api/general/practice/catalog", params={
            "tags": "graphs", "cursor": cursor,
        }).status_code == 409
        assert len(builds) == 2


def test_stale_fallback_does_not_poison_index(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """An expired upstream fallback remains marked stale and is never indexed."""
    database = SqliteDatabase(str(tmp_path / "stale.db"))
    anyio.run(CacheService(database).init_db)
    store = PracticeCatalogIndexStore(database)
    anyio.run(store.init_db)
    anyio.run(write_source, store, "Expired", time.time() - 1)
    monkeypatch.setattr(general, "practice_catalog_index_store", store)
    async def fallback() -> dict:
        return {"problems": fixture_problems("Expired")}
    monkeypatch.setattr(general.cf_api_service, "get_problemset", fallback)
    monkeypatch.setattr(general.cf_api_service, "is_stale_response", lambda: True)
    with TestClient(app) as client:
        response = client.get("/api/general/practice/catalog", params={"tags": "graphs"})
        assert response.status_code == 200 and response.headers["X-CF-Stale"] == "1"
    row = anyio.run(database.fetch_one, "SELECT COUNT(*) AS count FROM practice_catalog_index")
    assert row is not None and row["count"] == 0

def test_migration_seeds_an_existing_source() -> None:
    """A rolling deployment can use a source cached before the migration."""
    with closing(sqlite3.connect(":memory:")) as connection:
        connection.executescript((MIGRATIONS_DIR / "0001_init.sql").read_text(encoding="utf-8"))
        connection.execute("INSERT INTO cache VALUES (?, ?, ?)", (SOURCE_KEY, "{}", time.time() + 600))
        migration = (MIGRATIONS_DIR / "0022_practice_catalog_index.sql").read_text(encoding="utf-8")
        connection.executescript(migration)
        first = connection.execute("SELECT generation FROM practice_catalog_generation").fetchone()
        assert first is not None and len(first[0]) == 32
        connection.executescript(migration)
        assert connection.execute("SELECT generation FROM practice_catalog_generation").fetchone() == first
