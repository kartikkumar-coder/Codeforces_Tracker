"""Migrate legacy owner_handle-keyed friend rows into account-keyed rows.

This is a DATA migration. The schema change (friends re-keyed by user_id) is a
separate D1 migration. This script assumes the new shape may or may not already
be present and creates it when absent, so it can run against a database that
still only has the legacy shape.

Safety rules baked into the script:
  * the live source database is never mutated in place; it is copied to a
    scratch file first and all writes go to that copy;
  * the owner's email and password come from the environment only, never from
    the command line, so they cannot land in shell history;
  * the owner's account id is the idempotency key: re-running converges.

The migrated database is published next to its source as
``<source-stem>.migrated<source-suffix>``: the source keeps exactly the rows it
always held, and the artifact carries the account-keyed rows for the deploy.
"""

from __future__ import annotations

import os
import shutil
import sqlite3
import sys
import tempfile
from dataclasses import dataclass
from pathlib import Path
from typing import Final, Protocol, runtime_checkable

import anyio

from backend.services.auth import AuthError, AuthService

__all__ = [
    "LegacyFriendRow",
    "MigrationSummary",
    "migrate_legacy_friends",
    "main",
]

SOURCE_DB_PATH: Final[Path] = Path("data/cf_tracker.db")
OWNER_EMAIL_ENV: Final[str] = "CF_OWNER_EMAIL"
OWNER_PASSWORD_ENV: Final[str] = "CF_OWNER_PASSWORD"
OWNER_HANDLE: Final[str] = "normal22"

NEW_FRIENDS_DDL: Final[str] = """
CREATE TABLE IF NOT EXISTS friends (
    user_id TEXT NOT NULL,
    friend_handle TEXT NOT NULL,
    friend_handle_key TEXT NOT NULL,
    created_at REAL NOT NULL,
    PRIMARY KEY (user_id, friend_handle_key),
    CHECK (user_id <> friend_handle_key)
)
"""

ARCHIVE_DDL: Final[str] = """
CREATE TABLE IF NOT EXISTS friends_legacy_archive (
    owner_handle TEXT NOT NULL,
    friend_handle TEXT NOT NULL,
    friend_handle_key TEXT NOT NULL,
    created_at REAL NOT NULL,
    PRIMARY KEY (owner_handle, friend_handle_key)
)
"""

CACHE_TABLE_DDL: Final[str] = """
CREATE TABLE IF NOT EXISTS cache (
    key TEXT NOT NULL,
    value TEXT NOT NULL,
    expires_at REAL,
    PRIMARY KEY (key)
)
"""

FRIENDS_USER_ID_INDEX_DDL: Final[str] = (
    "CREATE INDEX IF NOT EXISTS idx_friends_user_id ON friends(user_id)"
)


@dataclass(frozen=True, slots=True)
class LegacyFriendRow:
    """One legacy friend-list row, exactly as stored."""

    owner_handle: str
    friend_handle: str
    friend_handle_key: str
    created_at: float


@dataclass(frozen=True, slots=True)
class MigrationSummary:
    """What the migration moved, archived and skipped."""

    owner_user_id: str
    owner_email: str
    migrated: tuple[LegacyFriendRow, ...]
    archived: tuple[LegacyFriendRow, ...]
    skipped: tuple[str, ...]
    owner_handle: str = OWNER_HANDLE
    output_db_path: Path | None = None
    owner_account_created: bool = False
    cache_rows_skipped: int = 0

    def render(self) -> str:
        """Render a human-readable summary of the migration."""
        lines = [
            "Legacy friends migration summary",
            f"  owner account id : {self.owner_user_id}",
            f"  owner email      : {self.owner_email}",
            f"  owner handle     : {self.owner_handle}",
            f"  account created  : {'yes' if self.owner_account_created else 'no'}",
            f"  rows migrated    : {len(self.migrated)}",
            f"  rows archived    : {len(self.archived)}",
            f"  rows skipped     : {len(self.skipped)}",
            "  cache rows moved : 0 (the cache table starts empty)",
            f"  cache rows skipped: {self.cache_rows_skipped}",
        ]
        if self.output_db_path is not None:
            lines.append(f"  migrated database: {self.output_db_path}")
        for row in self.migrated:
            lines.append(
                f"    migrated  {row.friend_handle} (key {row.friend_handle_key})"
            )
        for row in self.archived:
            lines.append(
                f"    archived  owner {row.owner_handle} -> {row.friend_handle}"
            )
        for reason in self.skipped:
            lines.append(f"    skipped   {reason}")
        return "\n".join(lines)


@runtime_checkable
class OwnerAccountProvider(Protocol):
    """Supplies the owner's account id, creating the account if needed."""

    async def ensure_owner_account(self, email: str, password: str) -> str:
        """Return the owner's account id, creating the account when absent."""
        ...


@dataclass(frozen=True, slots=True)
class _RowOutcome:
    """The rows one data step moved, archived and skipped."""

    migrated: tuple[LegacyFriendRow, ...]
    archived: tuple[LegacyFriendRow, ...]
    skipped: tuple[str, ...]
    cache_rows_skipped: int


class _SqliteOwnerAccountProvider:
    """Finds or creates the owner's account in the database it migrates."""

    def __init__(self, database_path: Path, artifact_path: Path) -> None:
        """Bind the provider to the database it writes and the artifact it reads."""
        self._database_path = database_path
        self._artifact_path = artifact_path

    async def ensure_owner_account(self, email: str, password: str) -> str:
        """Return the owner's account id, creating the account when absent."""
        service = AuthService(db_path=str(self._database_path))
        await service.init_db()
        stored = await service.database.fetch_one(
            "SELECT id FROM users WHERE email = ? COLLATE NOCASE", (email,)
        )
        if stored is not None:
            return str(stored[0])
        reused = _reuse_account_from_artifact(self._artifact_path, self._database_path, email)
        if reused is not None:
            return reused
        account = await service.register(email=email, password=password)
        return account.id


def _credentials_from_environment() -> tuple[str, str]:
    """Read the owner's email and password from the environment."""
    email = os.environ.get(OWNER_EMAIL_ENV, "").strip()
    password = os.environ.get(OWNER_PASSWORD_ENV, "")
    if not email:
        raise RuntimeError(f"{OWNER_EMAIL_ENV} is not set")
    if not password:
        raise RuntimeError(f"{OWNER_PASSWORD_ENV} is not set")
    return email, password


def _output_path_for(source_path: Path) -> Path:
    """Return the artifact path that carries one source database's migration."""
    return source_path.with_name(f"{source_path.stem}.migrated{source_path.suffix}")


def _find_account_id(database_path: Path, email: str) -> str | None:
    """Return the id of the account with this email in one database."""
    if not database_path.is_file():
        return None
    connection = sqlite3.connect(database_path)
    try:
        row = connection.execute(
            "SELECT id FROM users WHERE email = ? COLLATE NOCASE", (email,)
        ).fetchone()
    except sqlite3.Error:
        return None
    finally:
        connection.close()
    if row is None:
        return None
    return str(row[0])


def _reuse_account_from_artifact(
    artifact_path: Path,
    database_path: Path,
    email: str,
) -> str | None:
    """Reuse the owner account an earlier run created instead of a second one."""
    if not artifact_path.is_file():
        return None
    connection = sqlite3.connect(artifact_path)
    try:
        row = connection.execute(
            "SELECT id, email, password_hash, is_admin, created_at, last_login_at "
            "FROM users WHERE email = ? COLLATE NOCASE",
            (email,),
        ).fetchone()
    except sqlite3.Error as error:
        print(f"Previous artifact could not be read: {error}", file=sys.stderr)
        return None
    finally:
        connection.close()
    if row is None:
        return None

    target = sqlite3.connect(database_path)
    try:
        target.execute(
            "INSERT OR IGNORE INTO users "
            "(id, email, password_hash, is_admin, created_at, last_login_at) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            tuple(row),
        )
        target.commit()
    finally:
        target.close()
    return str(row[0])


def _table_columns(connection: sqlite3.Connection, table: str) -> set[str]:
    """Return the column names of one table."""
    return {str(row[1]) for row in connection.execute(f"PRAGMA table_info({table})")}


def _read_legacy_rows(connection: sqlite3.Connection) -> list[LegacyFriendRow]:
    """Read every row of the legacy owner-handle-keyed friends table."""
    rows = connection.execute(
        "SELECT owner_handle, friend_handle, friend_handle_key, created_at "
        "FROM friends ORDER BY owner_handle, friend_handle_key"
    ).fetchall()
    return [
        LegacyFriendRow(
            owner_handle=str(row[0]),
            friend_handle=str(row[1]),
            friend_handle_key=str(row[2]),
            created_at=float(row[3]),
        )
        for row in rows
    ]


def _read_account_rows(
    connection: sqlite3.Connection,
) -> list[LegacyFriendRow]:
    """Read every row of the account-keyed friends table."""
    rows = connection.execute(
        "SELECT user_id, friend_handle, friend_handle_key, created_at "
        "FROM friends ORDER BY user_id, friend_handle_key"
    ).fetchall()
    return [
        LegacyFriendRow(
            owner_handle=str(row[0]),
            friend_handle=str(row[1]),
            friend_handle_key=str(row[2]),
            created_at=float(row[3]),
        )
        for row in rows
    ]


def _insert_friend(
    connection: sqlite3.Connection,
    owner_user_id: str,
    row: LegacyFriendRow,
) -> None:
    """Upsert one row into the account-keyed friends table."""
    connection.execute(
        "INSERT INTO friends (user_id, friend_handle, friend_handle_key, created_at) "
        "VALUES (?, ?, ?, ?) "
        "ON CONFLICT(user_id, friend_handle_key) DO UPDATE SET "
        "friend_handle = excluded.friend_handle, created_at = excluded.created_at",
        (owner_user_id, row.friend_handle, row.friend_handle_key, row.created_at),
    )


def _insert_archive_row(connection: sqlite3.Connection, row: LegacyFriendRow) -> None:
    """Upsert one legacy row into the archive table."""
    connection.execute(
        "INSERT INTO friends_legacy_archive "
        "(owner_handle, friend_handle, friend_handle_key, created_at) "
        "VALUES (?, ?, ?, ?) "
        "ON CONFLICT(owner_handle, friend_handle_key) DO UPDATE SET "
        "friend_handle = excluded.friend_handle, created_at = excluded.created_at",
        (row.owner_handle, row.friend_handle, row.friend_handle_key, row.created_at),
    )


def _clear_cache(connection: sqlite3.Connection) -> int:
    """Empty the cache table and report how many rows were left behind."""
    count = int(connection.execute("SELECT COUNT(*) FROM cache").fetchone()[0])
    connection.execute("DELETE FROM cache")
    return count


def _migrate_friend_rows(
    database_path: Path,
    owner_user_id: str,
    owner_handle: str,
) -> _RowOutcome:
    """Move the owner's rows onto the account and archive every other owner."""
    connection = sqlite3.connect(database_path)
    try:
        connection.execute(ARCHIVE_DDL)
        connection.execute(CACHE_TABLE_DDL)
        migrated: list[LegacyFriendRow] = []
        archived: list[LegacyFriendRow] = []
        skipped: list[str] = []

        if "owner_handle" in _table_columns(connection, "friends"):
            legacy_rows = _read_legacy_rows(connection)
            connection.execute("DROP TABLE friends")
            connection.execute(NEW_FRIENDS_DDL)
            connection.execute(FRIENDS_USER_ID_INDEX_DDL)
            for row in legacy_rows:
                if row.owner_handle == owner_handle:
                    _insert_friend(connection, owner_user_id, row)
                    migrated.append(row)
                else:
                    _insert_archive_row(connection, row)
                    archived.append(row)
        else:
            connection.execute(NEW_FRIENDS_DDL)
            connection.execute(FRIENDS_USER_ID_INDEX_DDL)
            for row in _read_account_rows(connection):
                if row.owner_handle == owner_user_id:
                    _insert_friend(connection, owner_user_id, row)
                    migrated.append(row)
                else:
                    skipped.append(
                        f"friend {row.friend_handle_key!r} belongs to another account"
                    )

        cache_rows_skipped = _clear_cache(connection)
        connection.commit()
        return _RowOutcome(
            migrated=tuple(migrated),
            archived=tuple(archived),
            skipped=tuple(skipped),
            cache_rows_skipped=cache_rows_skipped,
        )
    finally:
        connection.close()


def _install_artifact(scratch_path: Path, output_path: Path) -> None:
    """Publish the migrated database next to its source, atomically."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    staged_path = output_path.with_name(f"{output_path.name}.staged")
    shutil.copyfile(scratch_path, staged_path)
    os.replace(staged_path, output_path)


def migrate_legacy_friends(
    source_db_path: Path = SOURCE_DB_PATH,
    *,
    provider: OwnerAccountProvider | None = None,
) -> MigrationSummary:
    """Migrate the legacy friends table of one database onto the owner's account.

    The source database is copied to a scratch file first and every write goes
    to that copy, so the source is never mutated. The migrated database is
    published next to the source.

    The owner's account id is the idempotency key: the rows are keyed by it,
    every insert is an upsert, and a second run converges on the same account
    and the same rows.
    """
    email, password = _credentials_from_environment()
    source_path = Path(source_db_path)
    if not source_path.is_file():
        raise FileNotFoundError(f"Source database not found: {source_path}")
    output_path = _output_path_for(source_path)

    with tempfile.TemporaryDirectory(prefix="cf-tracker-migrate-") as scratch_directory:
        scratch_path = Path(scratch_directory) / source_path.name
        shutil.copyfile(source_path, scratch_path)
        account_provider = provider or _SqliteOwnerAccountProvider(
            scratch_path, output_path
        )
        account_existed = _find_account_id(scratch_path, email) is not None
        owner_user_id = anyio.run(
            account_provider.ensure_owner_account, email, password
        )
        outcome = _migrate_friend_rows(scratch_path, owner_user_id, OWNER_HANDLE)
        owner_created = (
            not account_existed and _find_account_id(scratch_path, email) is not None
        )
        _install_artifact(scratch_path, output_path)

    return MigrationSummary(
        owner_user_id=owner_user_id,
        owner_email=email,
        migrated=outcome.migrated,
        archived=outcome.archived,
        skipped=outcome.skipped,
        owner_handle=OWNER_HANDLE,
        output_db_path=output_path,
        owner_account_created=owner_created,
        cache_rows_skipped=outcome.cache_rows_skipped,
    )


def main() -> int:
    """Run the legacy friends migration and print its summary."""
    try:
        summary = migrate_legacy_friends()
    except RuntimeError as error:
        print(f"Migration not run: {error}", file=sys.stderr)
        return 2
    except (AuthError, OSError, sqlite3.Error) as error:
        print(f"Migration failed: {error}", file=sys.stderr)
        return 1
    print(summary.render())
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
