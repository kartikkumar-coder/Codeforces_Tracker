"""Cache service for managing API response caching."""
import json
import math
import sys
import time
from typing import Any, Dict, Optional

from backend.config import get_settings
from backend.storage import (
    Database,
    D1Database,
    InvalidDatabaseArgumentError,
    SqliteDatabase,
    row_as_int,
)


class InvalidCacheDataError(Exception):
    """Raised when a cached payload is not JSON text."""


_CACHE_SCHEMA_SQL = """
                CREATE TABLE IF NOT EXISTS cache (
                    key TEXT PRIMARY KEY,
                    data TEXT NOT NULL,
                    expires_at REAL NOT NULL
                )
            """

_CACHE_INDEX_SQL = "CREATE INDEX IF NOT EXISTS idx_cache_expires ON cache(expires_at)"


def _runs_on_worker_runtime() -> bool:
    """Report whether the service runs on the Cloudflare Worker runtime."""
    return sys.platform == "emscripten"


class CacheService:
    """SQLite-based cache service with TTL support."""

    def __init__(
        self,
        database: Database | str | None = None,
        *,
        db_path: str | None = None,
    ) -> None:
        self.settings = get_settings()
        self._database: Database | None = None
        match database, db_path:
            case None, None:
                self.db_path = self.settings.db_path
            case str() as path, None:
                self.db_path = path
            case None, str() as path:
                self.db_path = path
            case Database() as injected_database, None:
                self.db_path = ""
                self._database = injected_database
            case str(), str():
                raise InvalidDatabaseArgumentError(
                    "Provide either a Database or one database path, not both."
                )
            case Database(), str():
                raise InvalidDatabaseArgumentError(
                    "Provide either a Database or one database path, not both."
                )

    @property
    def database(self) -> Database:
        """Return the injected database, the Worker binding, or a local file.

        Native runs read a SQLite file. The Worker runtime has no writable
        disk, so there the binding is the only database that works.
        """
        if self._database is not None:
            return self._database
        if _runs_on_worker_runtime():
            return D1Database()
        return SqliteDatabase(self.db_path)

    async def init_db(self) -> None:
        """Create the cache schema natively; the D1 path owns schema in migrations."""
        if _runs_on_worker_runtime():
            return
        await self.database.init_schema((_CACHE_SCHEMA_SQL, _CACHE_INDEX_SQL))

    async def get(self, key: str) -> Any:
        """Get cached value by key if not expired."""
        row = await self.database.fetch_one(
            "SELECT data, expires_at FROM cache WHERE key = ? AND expires_at > ?",
            (key, time.time()),
        )
        if row is None:
            return None
        match row["data"]:
            case str() | bytes() as payload:
                return json.loads(payload)
            case bool() | int() | float() | None:
                raise InvalidCacheDataError(f"Cache entry {key!r} does not contain JSON text.")

    async def get_expired(self, key: str) -> Any | None:
        """Get cached value by key even when it has expired.

        Expired rows are retained until cleanup_expired() or size-pressure
        eviction removes them, so an expired row is the stale fallback the
        upstream-failure path serves. Returns None when no row exists at all.
        """
        entry = await self.get_expired_entry(key)
        return entry[0] if entry is not None else None

    async def get_expired_entry(self, key: str) -> tuple[Any, float] | None:
        """Read a fallback payload and its actual expiry without refreshing it."""
        row = await self.database.fetch_one(
            "SELECT data, expires_at FROM cache WHERE key = ?",
            (key,),
        )
        if row is None:
            return None
        expiry = row["expires_at"]
        if (isinstance(expiry, bool) or not isinstance(expiry, (int, float))
                or not math.isfinite(expiry) or abs(expiry) > 8_640_000_000_000):
            raise InvalidCacheDataError("Cache expiry is not numeric.")
        match row["data"]:
            case str() | bytes() as payload:
                return json.loads(payload), float(expiry)
            case bool() | int() | float() | None:
                raise InvalidCacheDataError(f"Cache entry {key!r} does not contain JSON text.")

    async def set(self, key: str, data: object, ttl: Optional[int] = None) -> None:
        """Set cached value with TTL."""
        if ttl is None:
            ttl = self.settings.cache_ttl
        async with self.database.transaction() as database:
            await database.execute(
                "INSERT OR REPLACE INTO cache (key, data, expires_at) VALUES (?, ?, ?)",
                (key, json.dumps(data), time.time() + ttl),
            )
            row_count = row_as_int(
                await database.fetch_one("SELECT COUNT(*) FROM cache"),
                0,
            )
            if row_count > self.settings.cache_max_size:
                await database.execute(
                    """
                    DELETE FROM cache
                    WHERE key IN (
                        SELECT key FROM cache
                        ORDER BY expires_at ASC, rowid ASC
                        LIMIT ?
                    )
                    """,
                    (row_count - self.settings.cache_max_size,),
                )

    async def delete(self, key: str) -> bool:
        """Delete cached value by key."""
        result = await self.database.execute("DELETE FROM cache WHERE key = ?", (key,))
        return result.rowcount > 0

    async def clear(self) -> int:
        """Clear all cached values."""
        result = await self.database.execute("DELETE FROM cache")
        return result.rowcount

    async def cleanup_expired(self) -> int:
        """Remove expired cache entries."""
        result = await self.database.execute(
            "DELETE FROM cache WHERE expires_at <= ?",
            (time.time(),),
        )
        return result.rowcount

    async def get_stats(self) -> Dict[str, Any]:
        """Get cache statistics."""
        async with self.database.transaction() as database:
            total = row_as_int(
                await database.fetch_one("SELECT COUNT(*) as count FROM cache"),
                "count",
            )
            expired = row_as_int(
                await database.fetch_one(
                    "SELECT COUNT(*) as count FROM cache WHERE expires_at <= ?",
                    (time.time(),),
                ),
                "count",
            )
        valid = total - expired
        return {
            "total_entries": total,
            "valid_entries": valid,
            "expired_entries": expired,
            "max_size": self.settings.cache_max_size,
        }


# Global cache service instance
cache_service = CacheService()
