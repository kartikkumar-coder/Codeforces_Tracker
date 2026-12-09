"""Tests for the friends service's database selection on each runtime."""

from __future__ import annotations

import sys
from typing import TYPE_CHECKING

import anyio
import pytest

from backend.services.friends import FriendsService
from backend.storage import D1Database, SqliteDatabase

if TYPE_CHECKING:
    from pathlib import Path

ACCOUNT_ID = "account-1"
FRIEND_HANDLE = "tourist"


def test_the_friends_service_uses_sqlite_natively(tmp_path: Path) -> None:
    """A native runtime reads the configured SQLite file."""
    service = FriendsService(str(tmp_path / "friends.db"))

    assert isinstance(service.database, SqliteDatabase)


def test_the_friends_service_uses_d1_on_the_worker_runtime(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The Worker runtime has no writable disk, so the binding is used instead."""
    monkeypatch.setattr(sys, "platform", "emscripten")

    service = FriendsService(str(tmp_path / "friends.db"))

    assert isinstance(service.database, D1Database)


def test_an_injected_database_wins_on_the_worker_runtime(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """An injected database is returned unchanged even on the Worker."""
    monkeypatch.setattr(sys, "platform", "emscripten")
    injected = SqliteDatabase(str(tmp_path / "friends.db"))

    service = FriendsService(injected)

    assert service.database is injected


def test_the_friends_service_still_stores_a_friend_natively(tmp_path: Path) -> None:
    """The native path still stores a friend and lists it back."""

    async def scenario() -> None:
        service = FriendsService(str(tmp_path / "friends.db"))
        await service.init_db()

        await service.add_friend(ACCOUNT_ID, FRIEND_HANDLE)

        assert await service.list_friend_handles(ACCOUNT_ID) == [
            (FRIEND_HANDLE, FRIEND_HANDLE)
        ]

    anyio.run(scenario)
