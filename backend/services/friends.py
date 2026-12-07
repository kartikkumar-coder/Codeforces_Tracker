"""SQLite service for application-level friend lists."""
import time

from backend.config import get_settings
from backend.storage import (
    Database,
    InvalidDatabaseArgumentError,
    SqliteDatabase,
    row_as_int,
)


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

_ADD_FRIEND_SQL = """
INSERT INTO friends (
    owner_handle,
    friend_handle,
    friend_handle_key,
    created_at
)
SELECT ?, ?, ?, ?
WHERE NOT EXISTS (
    SELECT 1
    FROM friends
    WHERE owner_handle = ? AND friend_handle_key = ?
)
AND (
    SELECT COUNT(*)
    FROM friends
    WHERE owner_handle = ?
) < ?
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


class _FriendMissingError(Exception):
    """Signal a missing friend while the surrounding transaction rolls back."""


class FriendsService:
    """Persist one-directional application-level friend lists in SQLite."""

    def __init__(
        self,
        database: Database | str | None = None,
        *,
        db_path: str | None = None,
    ) -> None:
        self._database: Database | None = None
        match database, db_path:
            case None, None:
                self.db_path = get_settings().db_path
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
        """Create the dedicated friend table and index without touching cache data."""
        await self.database.init_schema((_FRIENDS_TABLE_SQL, _FRIENDS_INDEX_SQL))

    async def list_friend_handles(self, owner_handle: str) -> list[tuple[str, str]]:
        """List an owner's stored display handles and normalized keys."""
        owner_key = normalize_handle(owner_handle)
        rows = await self.database.fetch_all(
            """
                SELECT friend_handle, friend_handle_key
                FROM friends
                WHERE owner_handle = ?
                ORDER BY created_at, rowid
                """,
            (owner_key,),
        )
        return [(str(row[0]), str(row[1])) for row in rows]

    async def add_friend(self, owner_handle: str, canonical_friend_handle: str) -> int:
        """Add a canonical friend handle and return the owner's new list size."""
        owner_key = normalize_handle(owner_handle)
        display_handle = canonical_friend_handle.strip()
        friend_key = normalize_handle(display_handle)
        async with self.database.transaction(immediate=True) as database:
            result = await database.execute(
                _ADD_FRIEND_SQL,
                (
                    owner_key,
                    display_handle,
                    friend_key,
                    time.time(),
                    owner_key,
                    friend_key,
                    owner_key,
                    MAX_FRIENDS_PER_OWNER,
                ),
            )
            if result.rowcount == 0:
                duplicate = await database.fetch_one(
                    """
                    SELECT 1
                    FROM friends
                    WHERE owner_handle = ? AND friend_handle_key = ?
                    """,
                    (owner_key, friend_key),
                )
                if duplicate is not None:
                    raise FriendAlreadyExistsError
                raise FriendListFullError

            count = row_as_int(
                await database.fetch_one(
                    "SELECT COUNT(*) FROM friends WHERE owner_handle = ?",
                    (owner_key,),
                ),
                0,
            )
            return count

    async def remove_friend(
        self,
        owner_handle: str,
        friend_handle: str,
    ) -> tuple[str, int] | None:
        """Remove a normalized friend key and return its display handle and new size."""
        owner_key = normalize_handle(owner_handle)
        friend_key = normalize_handle(friend_handle)
        try:
            async with self.database.transaction(immediate=True) as database:
                row = await database.fetch_one(
                    """
                    SELECT friend_handle
                    FROM friends
                    WHERE owner_handle = ? AND friend_handle_key = ?
                    """,
                    (owner_key, friend_key),
                )
                if row is None:
                    raise _FriendMissingError

                await database.execute(
                    """
                    DELETE FROM friends
                    WHERE owner_handle = ? AND friend_handle_key = ?
                    """,
                    (owner_key, friend_key),
                )
                count = row_as_int(
                    await database.fetch_one(
                        "SELECT COUNT(*) FROM friends WHERE owner_handle = ?",
                        (owner_key,),
                    ),
                    0,
                )
                return str(row[0]), count
        except _FriendMissingError:
            return None


friends_service = FriendsService()
