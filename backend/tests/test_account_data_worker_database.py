"""Tests for the account data service's database selection on each runtime."""

from __future__ import annotations

import sys
import time
from typing import TYPE_CHECKING

import anyio
import pytest

from backend.services.account_data import AccountDataService, PracticeItem
from backend.storage import D1Database, SqliteDatabase
from backend.tests.d1_fakes import d1_environment, migrated_connection, seed_accounts

if TYPE_CHECKING:
    from pathlib import Path

ACCOUNT_ID = "account-1"
HANDLE = "tourist"


def test_the_account_data_service_uses_sqlite_natively(tmp_path: Path) -> None:
    """A native runtime reads the configured SQLite file."""
    service = AccountDataService(str(tmp_path / "account.db"))

    assert isinstance(service.database, SqliteDatabase)


def test_the_account_data_service_uses_d1_on_the_worker_runtime(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The Worker runtime has no writable disk, so the binding is used instead."""
    monkeypatch.setattr(sys, "platform", "emscripten")

    service = AccountDataService(str(tmp_path / "account.db"))

    assert isinstance(service.database, D1Database)


def test_an_injected_database_wins_on_the_worker_runtime(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """An injected database is returned unchanged even on the Worker."""
    monkeypatch.setattr(sys, "platform", "emscripten")
    injected = SqliteDatabase(str(tmp_path / "account.db"))

    service = AccountDataService(injected)

    assert service.database is injected


def test_the_account_data_service_still_saves_a_handle_natively(tmp_path: Path) -> None:
    """The native path still saves a handle and lists it back."""

    async def scenario() -> None:
        service = AccountDataService(str(tmp_path / "account.db"))
        await service.init_db()

        await service.add_saved_handle(ACCOUNT_ID, HANDLE)

        handles = await service.list_saved_handles(ACCOUNT_ID)

        assert [saved.handle for saved in handles] == [HANDLE]

    anyio.run(scenario)


def test_practice_queue_is_scoped_and_merges_imported_results(tmp_path: Path) -> None:
    async def scenario() -> None:
        service = AccountDataService(str(tmp_path / "account.db"))
        item = PracticeItem(contestId=42, index="A", name="Problem", solved=False, savedAt=1000)
        await service.save_practice(ACCOUNT_ID, "Tourist", item)
        await service.save_practice(ACCOUNT_ID, "tourist", item.model_copy(update={"solved": True, "solvedAt": 2000}))
        await service.save_practice(ACCOUNT_ID, "tourist", item)
        entries = await service.list_practice(ACCOUNT_ID, "TOURIST")
        assert len(entries) == 1 and entries[0].solved and entries[0].solvedAt == 2000
        assert await service.list_practice("other", "tourist") == []
        assert await service.list_practice(ACCOUNT_ID, "other") == []
        await service.remove_practice(ACCOUNT_ID, "tourist", 42, "A")
        await service.mark_practice_solved(ACCOUNT_ID, "tourist", item.model_copy(update={"solved": True}))
        assert await service.list_practice(ACCOUNT_ID, "tourist") == []

    anyio.run(scenario)


def test_practice_queue_works_with_migrated_worker_database() -> None:
    async def scenario() -> None:
        connection = migrated_connection()
        try:
            async with d1_environment(connection) as database:
                await seed_accounts(database, ACCOUNT_ID)
                service = AccountDataService(database)
                item = PracticeItem(contestId=42, index="A", name="Problem", solved=True, solvedAt=2000)
                await service.save_practice(ACCOUNT_ID, HANDLE, item)
                assert (await service.list_practice(ACCOUNT_ID, HANDLE)) == [item]
                await service.remove_practice(ACCOUNT_ID, HANDLE, 42, "A")
                assert await service.list_practice(ACCOUNT_ID, HANDLE) == []
        finally:
            connection.close()

    anyio.run(scenario)


def test_practice_progress_survives_removal_on_both_databases(tmp_path: Path) -> None:
    async def check(service: AccountDataService) -> None:
        now = time.time() * 1000
        item = PracticeItem(contestId=42, index="A", name="Problem", savedAt=now)
        await service.save_practice(ACCOUNT_ID, HANDLE, item)
        await service.mark_practice_solved(ACCOUNT_ID, HANDLE, item.model_copy(update={"solved": True, "solvedAt": now}))
        await service.remove_practice(ACCOUNT_ID, HANDLE, 42, "A")
        assert await service.practice_progress(ACCOUNT_ID, HANDLE) == {"saved": 1, "solved": 1}
        assert await service.practice_progress("other", HANDLE) == {"saved": 0, "solved": 0}

    async def scenario() -> None:
        await check(AccountDataService(str(tmp_path / "account.db")))
        connection = migrated_connection()
        try:
            async with d1_environment(connection) as database:
                await seed_accounts(database, ACCOUNT_ID)
                await check(AccountDataService(database))
        finally:
            connection.close()

    anyio.run(scenario)
