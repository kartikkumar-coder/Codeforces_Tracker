"""Tests for the owner admin provisioning command."""

from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

import anyio

from backend.services.auth import AuthService
from backend.storage import SqliteDatabase, row_as_int

PROJECT_ROOT = Path(__file__).resolve().parents[2]
OWNER_EMAIL = "owner@example.com"
OWNER_PASSWORD = "correct horse battery staple"


def _run_command(
    database_path: Path,
    environment: dict[str, str],
    *arguments: str,
) -> subprocess.CompletedProcess[str]:
    """Run the provisioning command with a controlled environment."""
    child_environment = dict(os.environ)
    child_environment["DB_PATH"] = str(database_path)
    child_environment["PYTHONPATH"] = str(PROJECT_ROOT)
    child_environment.update(environment)
    return subprocess.run(
        [sys.executable, "-m", "backend.scripts.provision_admin", *arguments],
        cwd=PROJECT_ROOT,
        env=child_environment,
        capture_output=True,
        text=True,
        check=False,
    )


def _stored_accounts(database_path: Path) -> list[tuple[str, int]]:
    """Read the stored accounts and their administrator flags."""
    database = SqliteDatabase(str(database_path))
    rows = anyio.run(database.fetch_all, "SELECT email, is_admin FROM users")
    return [(str(row[0]), row_as_int(row, "is_admin")) for row in rows]


def test_command_creates_an_admin_account(tmp_path: Path) -> None:
    """The command creates the owner's account with administrator rights."""
    database_path = tmp_path / "owner.db"

    result = _run_command(
        database_path,
        {"CF_OWNER_EMAIL": OWNER_EMAIL, "CF_OWNER_PASSWORD": OWNER_PASSWORD},
    )

    assert result.returncode == 0, result.stderr
    assert _stored_accounts(database_path) == [(OWNER_EMAIL, 1)]


def test_running_the_command_twice_creates_one_admin(tmp_path: Path) -> None:
    """Running the command twice leaves exactly one admin account."""
    database_path = tmp_path / "owner.db"
    environment = {"CF_OWNER_EMAIL": OWNER_EMAIL, "CF_OWNER_PASSWORD": OWNER_PASSWORD}

    first = _run_command(database_path, environment)
    second = _run_command(database_path, environment)

    assert first.returncode == 0, first.stderr
    assert second.returncode == 0, second.stderr
    assert _stored_accounts(database_path) == [(OWNER_EMAIL, 1)]


def test_command_refuses_to_run_without_the_environment_variables(tmp_path: Path) -> None:
    """The command provisions nothing when the owner's credentials are absent."""
    database_path = tmp_path / "owner.db"

    result = _run_command(
        database_path,
        {"CF_OWNER_EMAIL": "", "CF_OWNER_PASSWORD": ""},
    )

    assert result.returncode == 2
    assert "CF_OWNER_EMAIL" in result.stderr
    assert not database_path.exists()


def test_command_ignores_command_line_credentials(tmp_path: Path) -> None:
    """The owner's credentials come from the environment, not the command line."""
    database_path = tmp_path / "owner.db"

    result = _run_command(
        database_path,
        {"CF_OWNER_EMAIL": OWNER_EMAIL, "CF_OWNER_PASSWORD": OWNER_PASSWORD},
        "--email",
        "attacker@example.com",
    )

    assert result.returncode == 0, result.stderr
    assert _stored_accounts(database_path) == [(OWNER_EMAIL, 1)]


def test_command_does_not_promote_an_account_with_another_password(tmp_path: Path) -> None:
    """An account registered by someone else is never promoted to administrator."""
    database_path = tmp_path / "owner.db"
    service = AuthService(SqliteDatabase(str(database_path)))
    anyio.run(service.init_db)
    anyio.run(service.register, OWNER_EMAIL, "a password of the stranger")

    result = _run_command(
        database_path,
        {"CF_OWNER_EMAIL": OWNER_EMAIL, "CF_OWNER_PASSWORD": OWNER_PASSWORD},
    )

    assert result.returncode == 1
    assert "another password" in result.stderr
    assert _stored_accounts(database_path) == [(OWNER_EMAIL, 0)]
