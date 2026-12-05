"""SQLite service for application-level friend lists."""
import sqlite3
import time

from backend.config import get_settings


MAX_FRIENDS_PER_OWNER = 50

_FRIENDS_TABLE_SQL = """
CREATE TABLE IF NOT EXISTS friends (
    owner_handle TEXT NOT NULL,
    friend_handle TEXT NOT NULL,
    friend_handle_key TEXT NOT NULL,
    created_at REAL NOT NULL,
    PRIMARY KEY (owner_handle, friend_handle_key),
    CHECK (owner_handle = lower(owner_handle)),
    CHECK (friend_handle_key = lower(friend_handle_key)),
    CHECK (owner_handle <> friend_handle_key)
)
"""

_FRIENDS_INDEX_SQL = """
CREATE INDEX IF NOT EXISTS idx_friends_owner_handle
    ON friends(owner_handle)
"""


def normalize_handle(handle: str) -> str:
    """Normalize a Codeforces handle for case-insensitive identity comparisons."""
    return handle.strip().lower()


class FriendAlreadyExistsError(Exception):
    """Raised when an owner already stores the requested friend."""


class FriendListFullError(Exception):
    """Raised when an owner already stores the maximum number of friends."""


class FriendNotFoundError(Exception):
    """Raised when an owner does not store the requested friend."""


class FriendsService:
    """Persist one-directional application-level friend lists in SQLite."""

    def __init__(self, db_path: str | None = None) -> None:
        self.db_path = db_path or get_settings().db_path

    def init_db(self) -> None:
        """Create the dedicated friend table and index without touching cache data."""
        connection = sqlite3.connect(self.db_path)
        try:
            connection.execute("BEGIN IMMEDIATE")
            connection.execute(_FRIENDS_TABLE_SQL)
            connection.execute(_FRIENDS_INDEX_SQL)
            connection.commit()
        except Exception:
            connection.rollback()
            raise
        finally:
            connection.close()

    def list_friend_handles(self, owner_handle: str) -> list[tuple[str, str]]:
        """List an owner's stored display handles and normalized keys."""
        owner_key = normalize_handle(owner_handle)
        connection = sqlite3.connect(self.db_path)
        try:
            rows = connection.execute(
                """
                SELECT friend_handle, friend_handle_key
                FROM friends
                WHERE owner_handle = ?
                ORDER BY created_at, rowid
                """,
                (owner_key,),
            ).fetchall()
        finally:
            connection.close()
        return [(str(row[0]), str(row[1])) for row in rows]

    def add_friend(self, owner_handle: str, canonical_friend_handle: str) -> int:
        """Add a canonical friend handle and return the owner's new list size."""
        owner_key = normalize_handle(owner_handle)
        display_handle = canonical_friend_handle.strip()
        friend_key = normalize_handle(display_handle)
        connection = sqlite3.connect(self.db_path)
        try:
            connection.execute("BEGIN IMMEDIATE")
            duplicate = connection.execute(
                """
                SELECT 1
                FROM friends
                WHERE owner_handle = ? AND friend_handle_key = ?
                """,
                (owner_key, friend_key),
            ).fetchone()
            if duplicate is not None:
                raise FriendAlreadyExistsError

            count = int(
                connection.execute(
                    "SELECT COUNT(*) FROM friends WHERE owner_handle = ?",
                    (owner_key,),
                ).fetchone()[0]
            )
            if count >= MAX_FRIENDS_PER_OWNER:
                raise FriendListFullError

            connection.execute(
                """
                INSERT INTO friends (
                    owner_handle,
                    friend_handle,
                    friend_handle_key,
                    created_at
                ) VALUES (?, ?, ?, ?)
                """,
                (owner_key, display_handle, friend_key, time.time()),
            )
            connection.commit()
            return count + 1
        except Exception:
            connection.rollback()
            raise
        finally:
            connection.close()

    def remove_friend(
        self,
        owner_handle: str,
        friend_handle: str,
    ) -> tuple[str, int] | None:
        """Remove a normalized friend key and return its display handle and new size."""
        owner_key = normalize_handle(owner_handle)
        friend_key = normalize_handle(friend_handle)
        connection = sqlite3.connect(self.db_path)
        try:
            connection.execute("BEGIN IMMEDIATE")
            row = connection.execute(
                """
                SELECT friend_handle
                FROM friends
                WHERE owner_handle = ? AND friend_handle_key = ?
                """,
                (owner_key, friend_key),
            ).fetchone()
            if row is None:
                connection.rollback()
                return None

            connection.execute(
                """
                DELETE FROM friends
                WHERE owner_handle = ? AND friend_handle_key = ?
                """,
                (owner_key, friend_key),
            )
            count = int(
                connection.execute(
                    "SELECT COUNT(*) FROM friends WHERE owner_handle = ?",
                    (owner_key,),
                ).fetchone()[0]
            )
            connection.commit()
            return str(row[0]), count
        except Exception:
            connection.rollback()
            raise
        finally:
            connection.close()


friends_service = FriendsService()
