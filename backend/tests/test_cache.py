"""Regression tests for the SQLite cache service."""
from __future__ import annotations

import sqlite3
from contextlib import asynccontextmanager
from typing import TYPE_CHECKING

import pytest

from backend.services.cache import CacheService
from backend.storage import ExecutionResult

if TYPE_CHECKING:
    from collections.abc import AsyncIterator, Sequence

    from backend.storage import Database, Row, SqlValue, Statement


class FakeAsyncDatabase:
    """Expose one row through an awaitable database contract."""

    def __init__(self, row: Row) -> None:
        """Store the row returned by the fake fetch operation."""
        self._row = row

    async def fetch_one(
        self,
        sql: str,
        params: Sequence[SqlValue] = (),
    ) -> Row | None:
        """Return the configured row."""
        return self._row

    async def fetch_all(
        self,
        sql: str,
        params: Sequence[SqlValue] = (),
    ) -> list[Row]:
        """Return no rows."""
        return []

    async def execute(
        self,
        sql: str,
        params: Sequence[SqlValue] = (),
    ) -> ExecutionResult:
        """Report that no row changed."""
        return ExecutionResult(0)

    async def execute_many(
        self,
        sql: str,
        params: Sequence[Sequence[SqlValue]] = (),
    ) -> ExecutionResult:
        """Report that no row changed."""
        return ExecutionResult(0)

    async def init_schema(self, statements: Sequence[str]) -> None:
        """Accept schema initialization without writing."""
        return None

    async def batch(self, statements: Sequence[Statement]) -> list[ExecutionResult]:
        """Return no batch results."""
        return []

    @asynccontextmanager
    async def transaction(self, immediate: bool = False) -> AsyncIterator[Database]:
        """Provide an empty transaction scope."""
        yield self


@pytest.mark.anyio
async def test_cache_set_get_round_trip(cache_service: CacheService) -> None:
    """A stored payload can be retrieved unchanged."""
    await cache_service.set("round-trip", {"value": 42})

    assert await cache_service.get("round-trip") == {"value": 42}


@pytest.mark.anyio
async def test_cache_does_not_return_expired_payload(cache_service: CacheService) -> None:
    """An expired payload is treated as absent."""
    await cache_service.set("expired", {"value": 42}, ttl=-1)

    assert await cache_service.get("expired") is None


@pytest.mark.anyio
async def test_cache_returns_falsy_payload(cache_service: CacheService) -> None:
    """An empty cached payload is preserved rather than converted to a miss."""
    await cache_service.set("falsy", {})

    assert await cache_service.get("falsy") == {}


@pytest.mark.anyio
async def test_cache_enforces_configured_max_size(cache_service: CacheService) -> None:
    """Writing beyond the configured limit evicts the oldest cache rows."""
    await cache_service.set("oldest", {"index": 0}, ttl=10)
    await cache_service.set("second", {"index": 1}, ttl=20)
    await cache_service.set("third", {"index": 2}, ttl=30)
    await cache_service.set("newest", {"index": 3}, ttl=40)

    stats = await cache_service.get_stats()

    assert stats["max_size"] == 3
    assert stats["total_entries"] == 3
    assert stats["total_entries"] <= stats["max_size"]
    assert await cache_service.get("oldest") is None
    assert await cache_service.get("newest") == {"index": 3}


@pytest.mark.anyio
async def test_cache_returns_an_expired_payload_through_get_expired(cache_service: CacheService) -> None:
    """An expired payload stays readable through the stale read path."""
    await cache_service.set("expired", {"value": 42}, ttl=-1)

    assert await cache_service.get("expired") is None
    assert await cache_service.get_expired("expired") == {"value": 42}


@pytest.mark.anyio
async def test_cache_get_expired_returns_none_for_a_missing_key(cache_service: CacheService) -> None:
    """A key that was never stored has no stale fallback."""
    assert await cache_service.get_expired("never-stored") is None


@pytest.mark.anyio
async def test_cache_get_expired_returns_a_falsy_expired_payload(cache_service: CacheService) -> None:
    """An expired empty payload is preserved rather than converted to a miss."""
    await cache_service.set("falsy-expired", {}, ttl=-1)

    assert await cache_service.get_expired("falsy-expired") == {}


@pytest.mark.anyio
async def test_expired_entry_preserves_payload_and_exact_deadline(cache_service: CacheService) -> None:
    """The fallback deadline comes from the stored row, including fractional seconds."""
    await cache_service.set("deadline", [], ttl=-1)
    await cache_service.database.execute("UPDATE cache SET expires_at = ? WHERE key = ?", (1234.25, "deadline"))
    assert await cache_service.get_expired_entry("deadline") == ([], 1234.25)
    assert await cache_service.get_expired_entry("missing") is None


@pytest.mark.anyio
async def test_cache_get_expired_does_not_refresh_the_row(cache_service: CacheService) -> None:
    """Reading an expired row leaves its expiry untouched."""
    await cache_service.set("kept", {"v": 1}, ttl=-1)

    before = await cache_service.database.fetch_one(
        "SELECT expires_at FROM cache WHERE key = ?",
        ("kept",),
    )
    await cache_service.get_expired("kept")
    after = await cache_service.database.fetch_one(
        "SELECT expires_at FROM cache WHERE key = ?",
        ("kept",),
    )

    assert before is not None
    assert after is not None
    assert before["expires_at"] == after["expires_at"]


@pytest.mark.anyio
async def test_cache_service_awaits_an_async_database_row() -> None:
    """The cache service awaits a row supplied by an async database implementation."""
    connection = sqlite3.connect(":memory:")
    connection.row_factory = sqlite3.Row
    row = connection.execute(
        "SELECT ? AS data",
        ('{"value": 42}',),
    ).fetchone()
    connection.close()
    assert row is not None

    service = CacheService(FakeAsyncDatabase(row))

    assert await service.get("async-row") == {"value": 42}
