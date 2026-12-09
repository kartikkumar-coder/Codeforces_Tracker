"""Tests for the cache service's database selection on each runtime."""
from __future__ import annotations

import sqlite3
import sys
from typing import TYPE_CHECKING

import anyio
import pytest

from backend.services.cache import CacheService
from backend.storage import D1Database, SqliteDatabase

if TYPE_CHECKING:
    from collections.abc import Sequence
    from pathlib import Path


class RecordingDatabase(SqliteDatabase):
    """A SQLite database that records the schema it is asked to create."""

    def __init__(self, path: str) -> None:
        """Bind the recorder to one database path."""
        super().__init__(path)
        self.schema_calls: list[tuple[str, ...]] = []

    async def init_schema(self, statements: Sequence[str]) -> None:
        """Record the schema instead of creating it."""
        self.schema_calls.append(tuple(statements))


def test_the_cache_service_uses_sqlite_natively(tmp_path: Path) -> None:
    """A native runtime reads the configured SQLite file."""
    service = CacheService(str(tmp_path / "cache.db"))

    assert isinstance(service.database, SqliteDatabase)


def test_the_cache_service_uses_d1_on_the_worker_runtime(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The Worker runtime has no writable disk, so the binding is used instead."""
    monkeypatch.setattr(sys, "platform", "emscripten")

    service = CacheService(str(tmp_path / "cache.db"))

    assert isinstance(service.database, D1Database)


def test_an_injected_database_wins_on_the_worker_runtime(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """An injected database is used on every runtime."""
    monkeypatch.setattr(sys, "platform", "emscripten")
    injected = SqliteDatabase(str(tmp_path / "injected.db"))

    service = CacheService(injected)

    assert service.database is injected


def test_init_db_creates_no_schema_on_the_worker_runtime(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The Worker path owns its schema in the migrations, not at request time."""
    monkeypatch.setattr(sys, "platform", "emscripten")
    recording = RecordingDatabase(str(tmp_path / "cache.db"))
    service = CacheService(recording)

    anyio.run(service.init_db)

    assert recording.schema_calls == []


def test_init_db_still_creates_the_schema_natively(tmp_path: Path) -> None:
    """A native run creates the cache table it reads from."""
    database_path = str(tmp_path / "cache.db")
    service = CacheService(database_path)

    anyio.run(service.init_db)

    connection = sqlite3.connect(database_path)
    try:
        tables = {
            str(row[0])
            for row in connection.execute(
                "SELECT name FROM sqlite_master WHERE type = 'table'"
            )
        }
    finally:
        connection.close()

    assert "cache" in tables
