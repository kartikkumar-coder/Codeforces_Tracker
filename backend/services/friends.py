"""Service for account-owned application-level friend lists.

The list belongs to the signed-in ACCOUNT, so every public method takes the
account's ``user_id``. The account id is an opaque token: it is never
normalised. Only the FRIEND handle is normalised (``handle.strip().lower()``
for the identity key) and its display case is stored as given.
"""
import sys
import time

from backend.config import get_settings
from backend.storage import (
    D1Database,
    Database,
    InvalidDatabaseArgumentError,
    SqliteDatabase,
    row_as_int,
)


MAX_FRIENDS_PER_OWNER = 50

_LEGACY_OWNER_COLUMN = "owner_handle"

_FRIENDS_TABLE_SQL = """
CREATE TABLE IF NOT EXISTS friends (
    user_id TEXT NOT NULL,
    friend_handle TEXT NOT NULL,
    friend_handle_key TEXT NOT NULL,
    created_at REAL NOT NULL,
    PRIMARY KEY (user_id, friend_handle_key),
    CHECK (user_id <> friend_handle_key)
)
"""

_FRIENDS_INDEX_SQL = """
CREATE INDEX IF NOT EXISTS idx_friends_user_id
    ON friends(user_id)
"""

_ADD_FRIEND_SQL = """
INSERT INTO friends (
    user_id,
    friend_handle,
    friend_handle_key,
    created_at
)
SELECT ?, ?, ?, ?
WHERE NOT EXISTS (
    SELECT 1
    FROM friends
    WHERE user_id = ? AND friend_handle_key = ?
)
AND (
    SELECT COUNT(*)
    FROM friends
    WHERE user_id = ?
) < ?
"""


def normalize_handle(handle: str) -> str:
    """Normalize a Codeforces handle for case-insensitive identity comparisons."""
    return handle.strip().lower()


def _runs_on_worker_runtime() -> bool:
    """Report whether the service runs on the Cloudflare Worker runtime."""
    return sys.platform == "emscripten"


class FriendAlreadyExistsError(Exception):
    """Raised when an account already stores the requested friend."""


class FriendListFullError(Exception):
    """Raised when an account already stores the maximum number of friends."""


class FriendNotFoundError(Exception):
    """Raised when an account does not store the requested friend."""


class _FriendMissingError(Exception):
    """Signal a missing friend while the surrounding transaction rolls back."""


class FriendsService:
    """Persist one-directional application-level friend lists per account."""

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
        """Create the dedicated friend table and index without touching cache data.

        The D1 path owns its schema in the migrations. A database that still
        holds the legacy owner-handle shape keeps it too: re-keying those rows
        is the operator-run data migration's job, and replacing the table here
        would take the rows away from it.
        """
        if _runs_on_worker_runtime():
            return
        if await self._holds_legacy_shape():
            return
        await self.database.init_schema((_FRIENDS_TABLE_SQL, _FRIENDS_INDEX_SQL))

    async def _holds_legacy_shape(self) -> bool:
        """Report whether the stored table still uses the legacy owner column."""
        rows = await self.database.fetch_all("PRAGMA table_info(friends)")
        return any(str(row["name"]) == _LEGACY_OWNER_COLUMN for row in rows)

    async def list_friend_handles(self, user_id: str) -> list[tuple[str, str]]:
        """List an account's stored display handles and normalized keys."""
        rows = await self.database.fetch_all(
            """
                SELECT friend_handle, friend_handle_key
                FROM friends
                WHERE user_id = ?
                ORDER BY created_at, rowid
                """,
            (user_id,),
        )
        return [(str(row[0]), str(row[1])) for row in rows]

    async def add_friend(self, user_id: str, friend_handle: str) -> int:
        """Add a friend handle to an account's list and return the list's new size."""
        display_handle = friend_handle.strip()
        friend_key = normalize_handle(display_handle)
        async with self.database.transaction(immediate=True) as database:
            result = await database.execute(
                _ADD_FRIEND_SQL,
                (
                    user_id,
                    display_handle,
                    friend_key,
                    time.time(),
                    user_id,
                    friend_key,
                    user_id,
                    MAX_FRIENDS_PER_OWNER,
                ),
            )
            if result.rowcount == 0:
                duplicate = await database.fetch_one(
                    """
                    SELECT 1
                    FROM friends
                    WHERE user_id = ? AND friend_handle_key = ?
                    """,
                    (user_id, friend_key),
                )
                if duplicate is not None:
                    raise FriendAlreadyExistsError
                raise FriendListFullError

            count = row_as_int(
                await database.fetch_one(
                    "SELECT COUNT(*) FROM friends WHERE user_id = ?",
                    (user_id,),
                ),
                0,
            )
            return count

    async def remove_friend(
        self,
        user_id: str,
        friend_handle: str,
    ) -> tuple[str, int] | None:
        """Remove a friend key from an account's list and return its handle and size."""
        friend_key = normalize_handle(friend_handle)
        try:
            async with self.database.transaction(immediate=True) as database:
                row = await database.fetch_one(
                    """
                    SELECT friend_handle
                    FROM friends
                    WHERE user_id = ? AND friend_handle_key = ?
                    """,
                    (user_id, friend_key),
                )
                if row is None:
                    raise _FriendMissingError

                await database.execute(
                    """
                    DELETE FROM friends
                    WHERE user_id = ? AND friend_handle_key = ?
                    """,
                    (user_id, friend_key),
                )
                count = row_as_int(
                    await database.fetch_one(
                        "SELECT COUNT(*) FROM friends WHERE user_id = ?",
                        (user_id,),
                    ),
                    0,
                )
                return str(row[0]), count
        except _FriendMissingError:
            return None


friends_service = FriendsService()
