"""Bounded, source-versioned storage for public Practice catalog indexes."""
from __future__ import annotations

import hashlib
import json
import logging
import sys
import time
from typing import Any

from backend.services.cache import cache_service
from backend.services.practice_catalog import catalog_page_from_index
from backend.storage import Database, Statement

logger = logging.getLogger(__name__)

SOURCE_KEY = "cf:problemset.problems:{}"
MAX_INDEXES = 64
MAX_INDEX_BYTES = 1_000_000
SQL_PAGE_LIMIT = 500

_SCHEMA = (
    """CREATE TABLE IF NOT EXISTS practice_catalog_generation (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    generation TEXT NOT NULL
)""",
    """CREATE TABLE IF NOT EXISTS practice_catalog_index (
    filter_key TEXT PRIMARY KEY,
    generation TEXT NOT NULL,
    data TEXT NOT NULL,
    created_at REAL NOT NULL
)""",
    """CREATE TRIGGER IF NOT EXISTS practice_catalog_source_insert AFTER INSERT ON cache
WHEN NEW.key = 'cf:problemset.problems:{}' BEGIN
    DELETE FROM practice_catalog_index;
    INSERT OR REPLACE INTO practice_catalog_generation (id, generation)
    VALUES (1, lower(hex(randomblob(16))));
END""",
    """CREATE TRIGGER IF NOT EXISTS practice_catalog_source_update AFTER UPDATE ON cache
WHEN OLD.key = 'cf:problemset.problems:{}' OR NEW.key = 'cf:problemset.problems:{}' BEGIN
    DELETE FROM practice_catalog_index;
    DELETE FROM practice_catalog_generation WHERE id = 1;
    INSERT OR REPLACE INTO practice_catalog_generation (id, generation)
    SELECT 1, lower(hex(randomblob(16))) WHERE NEW.key = 'cf:problemset.problems:{}';
END""",
    """CREATE TRIGGER IF NOT EXISTS practice_catalog_source_delete AFTER DELETE ON cache
WHEN OLD.key = 'cf:problemset.problems:{}' BEGIN
    DELETE FROM practice_catalog_index;
    DELETE FROM practice_catalog_generation WHERE id = 1;
END""",
    """INSERT OR IGNORE INTO practice_catalog_generation (id, generation)
SELECT 1, lower(hex(randomblob(16))) FROM cache WHERE key = 'cf:problemset.problems:{}'""",
)


def filter_key(
    tags: frozenset[str], curated: frozenset[str], excluded: frozenset[str],
    minimum_rating: int, maximum_rating: int | None,
) -> str:
    """Hash normalized public filters, independent of page offsets and versions."""
    payload = [sorted(tags), sorted(curated), sorted(excluded), minimum_rating, maximum_rating]
    return hashlib.sha256(json.dumps(payload, separators=(",", ":")).encode()).hexdigest()


class PracticeCatalogIndexStore:
    """Cache derived indexes only while their exact source generation is fresh."""

    def __init__(self, database: Database | None = None) -> None:
        """Allow isolated SQLite or D1 storage in tests."""
        self._database = database

    @property
    def database(self) -> Database:
        """Resolve the current request's database binding."""
        return self._database if self._database is not None else cache_service.database

    async def init_db(self) -> None:
        """Initialize native SQLite. Worker schema is owned by migrations."""
        if sys.platform != "emscripten":
            await self.database.init_schema(_SCHEMA)

    async def get(self, key: str) -> dict[str, Any] | None:
        """Read an index only if its source still exists and has not expired."""
        try:
            row = await self.database.fetch_one(
                """SELECT i.data FROM practice_catalog_index i
                   JOIN practice_catalog_generation g ON g.id = 1 AND g.generation = i.generation
                   JOIN cache c ON c.key = ?
                   WHERE i.filter_key = ? AND c.expires_at > ?""",
                (SOURCE_KEY, key, time.time()),
            )
            if row is None:
                return None
            payload = row["data"]
            if not isinstance(payload, (str, bytes)):
                return None
            index = json.loads(payload)
            if not isinstance(index, dict) or not isinstance(index.get("problems"), list) or not isinstance(index.get("version"), str):
                return None
            return index
        except Exception as error:
            logger.warning("Practice index cache read failed (%s)", type(error).__name__)
            return None

    async def get_page(
        self, key: str, *, offset: int, limit: int, version: str | None,
    ) -> dict[str, Any] | None:
        """Choose a cached read strategy for the requested page size."""
        # Large pages are faster to decode as a whole in local SQLite benchmarks.
        if limit >= SQL_PAGE_LIMIT:
            index = await self.get(key)
            return catalog_page_from_index(index, offset=offset, limit=limit, version=version) if index else None
        try:
            row = await self.database.fetch_one(
                """SELECT json_extract(i.data, '$.version') AS version,
                          json_array_length(i.data, '$.problems') AS total,
                          (SELECT json_group_array(json(value)) FROM (
                              SELECT value FROM json_each(i.data, '$.problems')
                              WHERE CAST(key AS INTEGER) >= ? AND CAST(key AS INTEGER) < ?
                              ORDER BY CAST(key AS INTEGER)
                          )) AS problems
                   FROM practice_catalog_index i
                   JOIN practice_catalog_generation g ON g.id = 1 AND g.generation = i.generation
                   JOIN cache c ON c.key = ?
                   WHERE i.filter_key = ? AND c.expires_at > ?
                     AND json_type(i.data, '$.problems') = 'array'""",
                (offset, offset + limit, SOURCE_KEY, key, time.time()),
            )
            if row is None:
                return None
            digest, total, payload = row["version"], row["total"], row["problems"]
            if (not isinstance(digest, str) or len(digest) != 64
                    or any(char not in "0123456789abcdef" for char in digest)
                    or type(total) is not int or total < 0 or not isinstance(payload, (str, bytes))):
                return None
            problems = json.loads(payload)
            if not isinstance(problems, list) or not all(isinstance(problem, dict) for problem in problems):
                return None
            return {
                "problems": problems, "version": digest, "total": total,
                "nextOffset": offset + len(problems) if offset + len(problems) < total else None,
                "versionChanged": version is not None and version != digest,
            }
        except Exception as error:
            logger.warning("Practice index page read failed (%s)", type(error).__name__)
            return None

    async def source(self) -> tuple[str, list[dict[str, Any]]] | None:
        """Read the source and generation together, avoiding mixed snapshots."""
        try:
            row = await self.database.fetch_one(
                """SELECT c.data, g.generation FROM cache c
                   JOIN practice_catalog_generation g ON g.id = 1
                   WHERE c.key = ? AND c.expires_at > ?""",
                (SOURCE_KEY, time.time()),
            )
            if row is None:
                return None
            payload, generation = row["data"], row["generation"]
            if not isinstance(payload, (str, bytes)) or not isinstance(generation, str):
                return None
            data = json.loads(payload)
            if not isinstance(data, dict) or not isinstance(data.get("problems"), list):
                return None
            return generation, data["problems"]
        except Exception as error:
            logger.warning("Practice index source read failed (%s)", type(error).__name__)
            return None

    async def put(self, key: str, generation: str, index: dict[str, Any]) -> None:
        """Store a bounded index only if the source has not changed during the build."""
        try:
            payload = json.dumps(index, separators=(",", ":"), ensure_ascii=True)
            if len(payload.encode()) > MAX_INDEX_BYTES:
                return
            now = time.time()
            await self.database.batch((
                Statement(
                    """INSERT OR REPLACE INTO practice_catalog_index
                       (filter_key, generation, data, created_at)
                       SELECT ?, ?, ?, ? FROM practice_catalog_generation g
                       JOIN cache c ON c.key = ?
                       WHERE g.id = 1 AND g.generation = ? AND c.expires_at > ?""",
                    (key, generation, payload, now, SOURCE_KEY, generation, now),
                ),
                Statement(
                    """DELETE FROM practice_catalog_index WHERE filter_key IN (
                       SELECT filter_key FROM practice_catalog_index
                       ORDER BY created_at DESC, filter_key DESC LIMIT -1 OFFSET ?
                    )""",
                    (MAX_INDEXES,),
                ),
            ))
        except Exception as error:
            logger.warning("Practice index cache write failed (%s)", type(error).__name__)


practice_catalog_index_store = PracticeCatalogIndexStore()
