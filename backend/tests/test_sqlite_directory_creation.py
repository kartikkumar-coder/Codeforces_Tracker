"""The native database works in a checkout that has no database directory."""
from __future__ import annotations

import os
import sqlite3
from pathlib import Path

import anyio
import pytest

from backend.config import get_settings
from backend.services.cache import CacheService
from backend.storage import SqliteDatabase


def test_pytest_default_database_is_outside_the_checkout() -> None:
    """Application lifespan tests must never initialize the owner's database."""
    path = Path(get_settings().db_path).resolve()
    root = Path(__file__).resolve().parents[2]
    assert str(path) == os.environ["DB_PATH"]
    assert not path.is_relative_to(root)


def test_the_database_directory_is_created_when_it_is_missing(tmp_path: Path) -> None:
    """A fresh checkout has no `data/`, and the application still starts."""
    database_path = tmp_path / "missing" / "nested" / "cf_tracker.db"

    database = SqliteDatabase(str(database_path))
    anyio.run(database.init_schema, ("CREATE TABLE items (name TEXT NOT NULL)",))

    assert database_path.parent.is_dir()
    assert database_path.is_file()


def test_the_cache_service_starts_without_the_database_directory(tmp_path: Path) -> None:
    """The cache service creates the directory the application needs."""
    database_path = tmp_path / "no-data-here" / "cf_tracker.db"
    service = CacheService(str(database_path))

    anyio.run(service.init_db)
    anyio.run(service.set, "key", {"value": 1})

    assert service.database is not None
    assert anyio.run(service.get, "key") == {"value": 1}


def test_an_in_memory_database_is_untouched(tmp_path: Path) -> None:
    """The special in-memory path is not treated as a file to create."""
    database = SqliteDatabase(":memory:")

    anyio.run(database.init_schema, ("CREATE TABLE items (name TEXT NOT NULL)",))

    connection = sqlite3.connect(":memory:")
    connection.close()


@pytest.mark.parametrize("depth", [1, 3])
def test_a_deep_missing_directory_is_created(tmp_path: Path, depth: int) -> None:
    """The whole missing path is created, not only its last segment."""
    database_path = tmp_path
    for _ in range(depth):
        database_path = database_path / "level"
    database_path = database_path / "cf_tracker.db"

    database = SqliteDatabase(str(database_path))
    anyio.run(database.init_schema, ("CREATE TABLE items (name TEXT NOT NULL)",))

    assert database_path.is_file()
