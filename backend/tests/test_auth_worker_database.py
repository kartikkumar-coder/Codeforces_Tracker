"""Tests for the auth service's database selection on each runtime."""

from __future__ import annotations

import sys
from typing import TYPE_CHECKING

import anyio
import pytest

from backend.services.auth import AuthService
from backend.storage import D1Database, SqliteDatabase

if TYPE_CHECKING:
    from pathlib import Path

PASSWORD = "correct horse battery staple"
EMAIL = "owner@example.com"


def test_the_auth_service_uses_sqlite_natively(tmp_path: Path) -> None:
    """A native runtime reads the configured SQLite file."""
    service = AuthService(str(tmp_path / "auth.db"))

    assert isinstance(service.database, SqliteDatabase)


def test_the_auth_service_uses_d1_on_the_worker_runtime(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The Worker runtime has no writable disk, so the binding is used instead."""
    monkeypatch.setattr(sys, "platform", "emscripten")

    service = AuthService(str(tmp_path / "auth.db"))

    assert isinstance(service.database, D1Database)


def test_an_injected_database_wins_on_the_worker_runtime(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """An injected database is returned unchanged even on the Worker."""
    monkeypatch.setattr(sys, "platform", "emscripten")
    injected = SqliteDatabase(str(tmp_path / "auth.db"))

    service = AuthService(injected)

    assert service.database is injected


def test_the_auth_service_still_registers_an_account_natively(tmp_path: Path) -> None:
    """The native path still registers an account that resolves afterwards."""

    async def scenario() -> None:
        service = AuthService(str(tmp_path / "auth.db"))
        await service.init_db()

        account = await service.register(EMAIL, PASSWORD)

        session = await service.login(EMAIL, PASSWORD)
        assert session.token is not None
        resolved = await service.resolve_session(session.token)

        assert resolved is not None
        assert resolved.account.id == account.id
        assert resolved.account.email == EMAIL

    anyio.run(scenario)
