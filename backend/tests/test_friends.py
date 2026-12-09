"""Contract tests for the account-keyed application-level friend list."""
import sqlite3
from pathlib import Path

import pytest

from backend.services.friends import (
    FriendAlreadyExistsError,
    FriendListFullError,
    FriendsService,
    MAX_FRIENDS_PER_OWNER,
)

ACCOUNT_ID = "test-account"
OTHER_ACCOUNT_ID = "other-account"


@pytest.mark.anyio
async def test_friends_schema_init_is_idempotent_and_preserves_cache_rows(
    tmp_path: Path,
) -> None:
    """Friend schema initialization is repeatable and leaves cache data intact."""
    db_path = tmp_path / "friends.db"
    with sqlite3.connect(db_path) as connection:
        connection.execute(
            "CREATE TABLE cache (key TEXT PRIMARY KEY, data TEXT NOT NULL, expires_at REAL NOT NULL)"
        )
        connection.execute(
            "INSERT INTO cache (key, data, expires_at) VALUES (?, ?, ?)",
            ("kept", "payload", 9999999999.0),
        )
        connection.commit()

    service = FriendsService(str(db_path))
    await service.init_db()
    await service.init_db()

    with sqlite3.connect(db_path) as connection:
        cache_row = connection.execute(
            "SELECT key, data, expires_at FROM cache WHERE key = ?", ("kept",)
        ).fetchone()
        friend_table = connection.execute(
            "SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name = 'friends'"
        ).fetchone()
        columns = [
            str(row[1]) for row in connection.execute("PRAGMA table_info(friends)").fetchall()
        ]
        indexes = [
            str(row[0])
            for row in connection.execute(
                "SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'friends'"
            ).fetchall()
        ]

    assert cache_row == ("kept", "payload", 9999999999.0)
    assert friend_table is not None
    assert friend_table[0] == "friends"
    assert "user_id" in columns
    assert "owner_handle" not in columns
    assert "idx_friends_user_id" in indexes


@pytest.mark.anyio
async def test_the_same_account_adding_the_same_friend_twice_raises(
    friends_service: FriendsService,
) -> None:
    """One account owns one list; the friend handle stays case-insensitive.

    The account id is an opaque token, so only the FRIEND handle is matched
    case-insensitively: the same account adding the same friend twice raises,
    whichever case the handle is written in.
    """
    assert await friends_service.add_friend(ACCOUNT_ID, "Petr") == 1

    with pytest.raises(FriendAlreadyExistsError):
        await friends_service.add_friend(ACCOUNT_ID, "PETR")

    assert await friends_service.list_friend_handles(ACCOUNT_ID) == [("Petr", "petr")]


@pytest.mark.anyio
async def test_two_different_account_ids_get_two_different_lists(
    friends_service: FriendsService,
) -> None:
    """A different account id owns a different list."""
    assert await friends_service.add_friend(ACCOUNT_ID, "Petr") == 1
    assert await friends_service.add_friend(OTHER_ACCOUNT_ID, "Petr") == 1

    assert await friends_service.list_friend_handles(ACCOUNT_ID) == [("Petr", "petr")]
    assert await friends_service.list_friend_handles(OTHER_ACCOUNT_ID) == [("Petr", "petr")]


@pytest.mark.anyio
async def test_an_account_id_is_never_normalised(
    friends_service: FriendsService,
) -> None:
    """A user id is an opaque token: two spellings are two accounts."""
    assert await friends_service.add_friend("Tourist", "Petr") == 1
    assert await friends_service.add_friend("tourist", "Petr") == 1

    assert await friends_service.list_friend_handles("Tourist") == [("Petr", "petr")]
    assert await friends_service.list_friend_handles("tourist") == [("Petr", "petr")]


@pytest.mark.anyio
async def test_friends_service_rejects_entries_over_the_fifty_item_cap(
    friends_service: FriendsService,
) -> None:
    """The fifty-first insert fails without writing a partial row."""
    for index in range(MAX_FRIENDS_PER_OWNER):
        await friends_service.add_friend(ACCOUNT_ID, f"friend_{index}")

    with pytest.raises(FriendListFullError):
        await friends_service.add_friend(ACCOUNT_ID, "friend_50")

    stored = await friends_service.list_friend_handles(ACCOUNT_ID)
    assert len(stored) == MAX_FRIENDS_PER_OWNER
    assert ("friend_50", "friend_50") not in stored


@pytest.mark.anyio
async def test_the_fifty_item_cap_is_counted_per_account(
    friends_service: FriendsService,
) -> None:
    """A full list on one account leaves another account's list unaffected."""
    for index in range(MAX_FRIENDS_PER_OWNER):
        await friends_service.add_friend(ACCOUNT_ID, f"friend_{index}")

    assert await friends_service.list_friend_handles(OTHER_ACCOUNT_ID) == []
    assert await friends_service.add_friend(OTHER_ACCOUNT_ID, "friend_50") == 1
    assert await friends_service.list_friend_handles(OTHER_ACCOUNT_ID) == [
        ("friend_50", "friend_50")
    ]


@pytest.mark.anyio
async def test_the_display_case_and_the_lowercase_key_are_both_stored(
    friends_service: FriendsService,
) -> None:
    """A friend keeps its display spelling and its lowercased identity key."""
    await friends_service.add_friend(ACCOUNT_ID, "  _Pratyush_  ")

    assert await friends_service.list_friend_handles(ACCOUNT_ID) == [
        ("_Pratyush_", "_pratyush_")
    ]

    with sqlite3.connect(friends_service.db_path) as connection:
        row = connection.execute(
            "SELECT user_id, friend_handle, friend_handle_key FROM friends"
        ).fetchone()

    assert row == (ACCOUNT_ID, "_Pratyush_", "_pratyush_")


@pytest.mark.anyio
async def test_one_account_cannot_read_or_mutate_another_accounts_list(
    friends_service: FriendsService,
) -> None:
    """Reads, adds and removals stay inside the account they were made for."""
    await friends_service.add_friend(OTHER_ACCOUNT_ID, "Petr")
    assert await friends_service.list_friend_handles(ACCOUNT_ID) == []
    assert await friends_service.list_friend_handles("Petr") == []

    await friends_service.add_friend(ACCOUNT_ID, "Petr")
    assert await friends_service.list_friend_handles(OTHER_ACCOUNT_ID) == [("Petr", "petr")]

    removal = await friends_service.remove_friend(ACCOUNT_ID, "petr")
    assert removal == ("Petr", 0)
    assert await friends_service.list_friend_handles(ACCOUNT_ID) == []
    assert await friends_service.list_friend_handles(OTHER_ACCOUNT_ID) == [("Petr", "petr")]


@pytest.mark.anyio
async def test_the_schema_refuses_a_row_whose_account_id_is_the_friend_key(
    friends_service: FriendsService,
) -> None:
    """The self-add constraint survives the re-key."""
    with pytest.raises(sqlite3.IntegrityError):
        await friends_service.database.execute(
            "INSERT INTO friends (user_id, friend_handle, friend_handle_key, created_at)"
            " VALUES (?, ?, ?, ?)",
            ("self", "Self", "self", 0.0),
        )


@pytest.mark.anyio
async def test_init_db_leaves_a_legacy_shaped_database_alone(tmp_path: Path) -> None:
    """A database awaiting the operator-run data migration keeps its legacy rows.

    The live database still holds the owner-handle shape and its five rows. The
    operator-run data migration re-keys them onto an account, so the service
    must not replace the table underneath it.
    """
    db_path = tmp_path / "legacy.db"
    with sqlite3.connect(db_path) as connection:
        connection.execute(
            "CREATE TABLE friends ("
            "owner_handle TEXT NOT NULL,"
            "friend_handle TEXT NOT NULL,"
            "friend_handle_key TEXT NOT NULL,"
            "created_at REAL NOT NULL,"
            "PRIMARY KEY (owner_handle, friend_handle_key))"
        )
        connection.execute(
            "INSERT INTO friends (owner_handle, friend_handle, friend_handle_key, created_at)"
            " VALUES (?, ?, ?, ?)",
            ("normal22", "_Pratyush_", "_pratyush_", 1795968095.6012158),
        )
        connection.commit()

    service = FriendsService(str(db_path))
    await service.init_db()

    with sqlite3.connect(db_path) as connection:
        columns = [
            str(row[1]) for row in connection.execute("PRAGMA table_info(friends)").fetchall()
        ]
        rows = connection.execute(
            "SELECT owner_handle, friend_handle, friend_handle_key FROM friends"
        ).fetchall()

    assert "owner_handle" in columns
    assert "user_id" not in columns
    assert [tuple(row) for row in rows] == [
        ("normal22", "_Pratyush_", "_pratyush_")
    ]
