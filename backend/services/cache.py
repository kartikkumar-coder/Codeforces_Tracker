"""Cache service for managing API response caching."""
import json
import time
from typing import Any, Dict, Optional

from backend.config import get_settings
from backend.storage import (
    Database,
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
        """Return the injected database or one bound to the configured path."""
        if self._database is not None:
            return self._database
        return SqliteDatabase(self.db_path)

    async def init_db(self) -> None:
        """Initialize the cache database."""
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
