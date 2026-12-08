"""Tests for the account data service's database selection on each runtime."""

from __future__ import annotations

import sys
from typing import TYPE_CHECKING

import anyio
import pytest

from backend.services.account_data import AccountDataService
from backend.storage import D1Database, SqliteDatabase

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
