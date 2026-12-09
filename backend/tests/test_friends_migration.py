"""Contract tests for the friends re-key migration."""
import sqlite3
from pathlib import Path

import pytest

MIGRATIONS_DIR = Path(__file__).resolve().parents[2] / "migrations"
INIT_MIGRATION = MIGRATIONS_DIR / "0001_init.sql"
REKEY_MIGRATION = MIGRATIONS_DIR / "0002_friends_user_id.sql"

LEGACY_ROW = ("normal22", "_Pratyush_", "_pratyush_", 1795968095.6012158)


def _apply(connection: sqlite3.Connection, migration: Path) -> None:
    """Apply one migration file to the database."""
    connection.executescript(migration.read_text(encoding="utf-8"))


def _columns(connection: sqlite3.Connection, table: str) -> list[str]:
    """Return the column names of one table."""
    return [
        str(row[1])
        for row in connection.execute(f"PRAGMA table_info({table})").fetchall()
    ]


def _indexes(connection: sqlite3.Connection, table: str) -> list[str]:
    """Return the index names of one table."""
    return [
        str(row[0])
        for row in connection.execute(
            "SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = ?",
            (table,),
        ).fetchall()
    ]


@pytest.fixture
def legacy_connection() -> sqlite3.Connection:
    """Return a database holding the pre-re-key shape and one legacy row."""
    connection = sqlite3.connect(":memory:")
    connection.row_factory = sqlite3.Row
    _apply(connection, INIT_MIGRATION)
    connection.execute(
        "INSERT INTO friends (owner_handle, friend_handle, friend_handle_key, created_at)"
        " VALUES (?, ?, ?, ?)",
        LEGACY_ROW,
    )
    connection.commit()
    return connection


def test_the_rekey_migration_replaces_the_owner_column_with_the_account_id(
    legacy_connection: sqlite3.Connection,
) -> None:
    """The migration turns owner_handle into user_id and drops the lower() checks."""
    _apply(legacy_connection, REKEY_MIGRATION)

    assert _columns(legacy_connection, "friends") == [
        "user_id",
        "friend_handle",
        "friend_handle_key",
        "created_at",
    ]

    table_sql = str(
        legacy_connection.execute(
            "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'friends'"
        ).fetchone()[0]
    )
    assert "CHECK (user_id <> friend_handle_key)" in table_sql
    assert "lower(" not in table_sql


def test_the_rekey_migration_indexes_the_account_id(
    legacy_connection: sqlite3.Connection,
) -> None:
    """The migration replaces the owner-handle index with the account-id index."""
    _apply(legacy_connection, REKEY_MIGRATION)

    indexes = _indexes(legacy_connection, "friends")
    assert "idx_friends_user_id" in indexes
    assert "idx_friends_owner_handle" not in indexes


def test_the_rekey_migration_archives_the_legacy_rows(
    legacy_connection: sqlite3.Connection,
) -> None:
    """A legacy row is preserved in the archive instead of being dropped."""
    _apply(legacy_connection, REKEY_MIGRATION)

    archived = legacy_connection.execute(
        "SELECT owner_handle, friend_handle, friend_handle_key, created_at"
        " FROM friends_legacy_archive"
    ).fetchall()
    assert [tuple(row) for row in archived] == [LEGACY_ROW]


def test_the_rekey_migration_copies_no_row_into_the_account_keyed_table(
    legacy_connection: sqlite3.Connection,
) -> None:
    """No legacy row enters the new table: a handle is not an account id."""
    _apply(legacy_connection, REKEY_MIGRATION)

    assert legacy_connection.execute("SELECT COUNT(*) FROM friends").fetchone()[0] == 0


def test_the_migrations_applied_in_order_produce_the_account_keyed_shape(
    legacy_connection: sqlite3.Connection,
) -> None:
    """The D1 migration order leaves the runtime shape the services write to."""
    _apply(legacy_connection, REKEY_MIGRATION)

    assert _columns(legacy_connection, "friends") == [
        "user_id",
        "friend_handle",
        "friend_handle_key",
        "created_at",
    ]
    assert "idx_friends_user_id" in _indexes(legacy_connection, "friends")

    legacy_connection.execute(
        "INSERT INTO friends (user_id, friend_handle, friend_handle_key, created_at)"
        " VALUES (?, ?, ?, ?)",
        ("account-a", "Petr", "petr", 1795968150.5138817),
    )
    legacy_connection.commit()
    stored = legacy_connection.execute(
        "SELECT user_id, friend_handle, friend_handle_key FROM friends"
    ).fetchall()
    assert [tuple(row) for row in stored] == [("account-a", "Petr", "petr")]


def test_the_rekey_migration_leaves_the_archive_table_in_place(
    legacy_connection: sqlite3.Connection,
) -> None:
    """The archive table the plan reserves for unattributable rows still exists."""
    _apply(legacy_connection, REKEY_MIGRATION)

    assert _columns(legacy_connection, "friends_legacy_archive") == [
        "owner_handle",
        "friend_handle",
        "friend_handle_key",
        "created_at",
    ]
