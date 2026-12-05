"""Cache service for managing API response caching."""
import json
import sqlite3
import time
from contextlib import contextmanager
from typing import Any, Dict, Optional

from backend.config import get_settings


class CacheService:
    """SQLite-based cache service with TTL support."""

    def __init__(self, db_path: Optional[str] = None):
        self.settings = get_settings()
        self.db_path = db_path or self.settings.db_path

    @contextmanager
    def _get_connection(self):
        """Get database connection with row factory."""
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        try:
            yield conn
        finally:
            conn.close()

    def init_db(self) -> None:
        """Initialize the cache database."""
        with self._get_connection() as conn:
            conn.execute("""
                CREATE TABLE IF NOT EXISTS cache (
                    key TEXT PRIMARY KEY,
                    data TEXT NOT NULL,
                    expires_at REAL NOT NULL
                )
            """)
            conn.execute("CREATE INDEX IF NOT EXISTS idx_cache_expires ON cache(expires_at)")
            conn.commit()

    def get(self, key: str) -> Any:
        """Get cached value by key if not expired."""
        with self._get_connection() as conn:
            row = conn.execute(
                "SELECT data, expires_at FROM cache WHERE key = ? AND expires_at > ?",
                (key, time.time())
            ).fetchone()
            if row:
                return json.loads(row["data"])
            return None

    def set(self, key: str, data: Dict[str, Any], ttl: Optional[int] = None) -> None:
        """Set cached value with TTL."""
        if ttl is None:
            ttl = self.settings.cache_ttl
        with self._get_connection() as conn:
            conn.execute(
                "INSERT OR REPLACE INTO cache (key, data, expires_at) VALUES (?, ?, ?)",
                (key, json.dumps(data), time.time() + ttl)
            )
            row_count = conn.execute("SELECT COUNT(*) FROM cache").fetchone()[0]
            if row_count > self.settings.cache_max_size:
                conn.execute(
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
            conn.commit()

    def delete(self, key: str) -> bool:
        """Delete cached value by key."""
        with self._get_connection() as conn:
            cursor = conn.execute("DELETE FROM cache WHERE key = ?", (key,))
            conn.commit()
            return cursor.rowcount > 0

    def clear(self) -> int:
        """Clear all cached values."""
        with self._get_connection() as conn:
            cursor = conn.execute("DELETE FROM cache")
            conn.commit()
            return cursor.rowcount

    def cleanup_expired(self) -> int:
        """Remove expired cache entries."""
        with self._get_connection() as conn:
            cursor = conn.execute("DELETE FROM cache WHERE expires_at <= ?", (time.time(),))
            conn.commit()
            return cursor.rowcount

    def get_stats(self) -> Dict[str, Any]:
        """Get cache statistics."""
        with self._get_connection() as conn:
            total = conn.execute("SELECT COUNT(*) as count FROM cache").fetchone()["count"]
            expired = conn.execute("SELECT COUNT(*) as count FROM cache WHERE expires_at <= ?", (time.time(),)).fetchone()["count"]
            valid = total - expired
            return {
                "total_entries": total,
                "valid_entries": valid,
                "expired_entries": expired,
                "max_size": self.settings.cache_max_size,
            }


# Global cache service instance
cache_service = CacheService()