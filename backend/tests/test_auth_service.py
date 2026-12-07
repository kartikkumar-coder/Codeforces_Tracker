"""Tests for the account, password and session service."""

from __future__ import annotations

import hashlib
from pathlib import Path

import anyio
import pytest

import backend.services.auth as auth_module
from backend.config import Settings
from backend.security.password_hash import PBKDF2_ITERATIONS
from backend.services.auth import AuthError, AuthService, InvalidCredentialsError
from backend.storage import Row, SqliteDatabase, row_as_int

PASSWORD = "correct horse battery staple"
DAY_IN_SECONDS = 86_400


class FakeClock:
    """A clock that moves only when a test says so."""

    def __init__(self, now: float = 1_700_000_000.0) -> None:
        """Start the clock at a fixed instant."""
        self.now = now

    def __call__(self) -> float:
        """Return the current fake time."""
        return self.now

    def advance(self, seconds: float) -> None:
        """Move the clock forward."""
        self.now += seconds


@pytest.fixture
def clock() -> FakeClock:
    """Provide a fake clock."""
    return FakeClock()


@pytest.fixture
def auth_service(tmp_path: Path, clock: FakeClock) -> AuthService:
    """Provide an auth service over an isolated SQLite database."""
    service = AuthService(SqliteDatabase(str(tmp_path / "auth.db")), clock=clock)
    service.settings = service.settings.model_copy(update={"session_ttl_days": 30})
    anyio.run(service.init_db)
    return service


def _text(row: Row | None, key: str) -> str:
    """Read a required text column from a query result."""
    assert row is not None
    value = row[key]
    assert isinstance(value, str)
    return value


async def _stored_expiry(service: AuthService) -> float:
    """Read the stored expiry of the service's only session."""
    row = await service.database.fetch_one("SELECT expires_at FROM sessions")
    assert row is not None
    value = row["expires_at"]
    assert isinstance(value, (int, float))
    return float(value)


@pytest.mark.anyio
async def test_register_stores_a_hashed_password(auth_service: AuthService) -> None:
    """A registered account stores a derived hash instead of the password."""
    account = await auth_service.register("owner@example.com", PASSWORD)

    row = await auth_service.database.fetch_one(
        "SELECT password_hash FROM users WHERE id = ?",
        (account.id,),
    )
    stored_hash = _text(row, "password_hash")

    assert stored_hash != PASSWORD
    assert stored_hash != hashlib.sha256(PASSWORD.encode("utf-8")).hexdigest()
    assert stored_hash.startswith(f"pbkdf2_sha256${PBKDF2_ITERATIONS}$")
    assert PASSWORD not in stored_hash


@pytest.mark.anyio
async def test_session_row_stores_only_the_token_hash(auth_service: AuthService) -> None:
    """The sessions table holds the token's SHA-256 hash and never the token."""
    await auth_service.register("owner@example.com", PASSWORD)
    session = await auth_service.login("owner@example.com", PASSWORD)
    assert session.token is not None

    rows = await auth_service.database.fetch_all("SELECT token_hash FROM sessions")
    stored_hashes = [_text(row, "token_hash") for row in rows]

    assert stored_hashes == [hashlib.sha256(session.token.encode("utf-8")).hexdigest()]
    assert session.token not in stored_hashes


@pytest.mark.anyio
async def test_resolve_session_accepts_the_token_and_rejects_it_after_expiry(
    auth_service: AuthService,
    clock: FakeClock,
) -> None:
    """A live token resolves, and an expired token is rejected and purged."""
    account = await auth_service.register("owner@example.com", PASSWORD)
    session = await auth_service.login("owner@example.com", PASSWORD)
    assert session.token is not None

    resolved = await auth_service.resolve_session(session.token)
    assert resolved is not None
    assert resolved.account.id == account.id

    clock.advance(30 * DAY_IN_SECONDS)
    assert await auth_service.resolve_session(session.token) is None

    remaining = await auth_service.database.fetch_all("SELECT id FROM sessions")
    assert remaining == []


@pytest.mark.anyio
async def test_email_case_differences_resolve_to_the_same_account(
    auth_service: AuthService,
) -> None:
    """Emails that differ only in case identify one account."""
    account = await auth_service.register("User@Example.com", PASSWORD)

    with pytest.raises(AuthError) as raised:
        await auth_service.register("user@example.com", PASSWORD)
    assert raised.value.status_code == 409

    session = await auth_service.login("user@example.com", PASSWORD)

    assert session.account.id == account.id
    assert session.account.email == "User@Example.com"


@pytest.mark.anyio
async def test_session_is_refreshed_on_activity_and_the_absolute_expiry_still_applies(
    auth_service: AuthService,
    clock: FakeClock,
) -> None:
    """Activity moves the expiry forward, but the absolute deadline still ends the session."""
    await auth_service.register("owner@example.com", PASSWORD)
    session = await auth_service.login("owner@example.com", PASSWORD)
    assert session.token is not None
    first_expiry = await _stored_expiry(auth_service)

    clock.advance(10 * DAY_IN_SECONDS)
    resolved = await auth_service.resolve_session(session.token)

    assert resolved is not None
    assert resolved.expires_at > first_expiry
    assert await _stored_expiry(auth_service) > first_expiry

    clock.advance(20 * DAY_IN_SECONDS + 1)
    assert await auth_service.resolve_session(session.token) is None


@pytest.mark.anyio
async def test_registered_account_has_no_admin_rights(auth_service: AuthService) -> None:
    """An ordinary registration never grants administrator rights."""
    account = await auth_service.register("visitor@example.com", PASSWORD)

    row = await auth_service.database.fetch_one(
        "SELECT is_admin FROM users WHERE id = ?",
        (account.id,),
    )

    assert row is not None
    assert row_as_int(row, "is_admin") == 0
    assert account.is_admin is False


@pytest.mark.parametrize("length", [7, 257])
@pytest.mark.anyio
async def test_registration_rejects_a_password_outside_the_accepted_length(
    auth_service: AuthService,
    length: int,
) -> None:
    """A password shorter than 8 or longer than 256 characters is rejected."""
    with pytest.raises(AuthError) as raised:
        await auth_service.register("owner@example.com", "x" * length)

    assert raised.value.status_code == 400


@pytest.mark.parametrize("length", [8, 256])
@pytest.mark.anyio
async def test_registration_accepts_a_password_at_the_length_boundaries(
    auth_service: AuthService,
    length: int,
) -> None:
    """A password of 8 or 256 characters is accepted."""
    account = await auth_service.register("owner@example.com", "x" * length)

    assert account.email == "owner@example.com"


@pytest.mark.anyio
async def test_login_failure_is_indistinguishable_for_wrong_and_unknown_emails(
    auth_service: AuthService,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A wrong password and an unknown email fail identically and both hash a candidate."""
    await auth_service.register("owner@example.com", PASSWORD)
    verifications: list[str] = []
    real_verify = auth_module.verify_password

    async def counting_verify(password: str, stored_hash: str) -> bool:
        """Record the verified hash and delegate to the real implementation."""
        verifications.append(stored_hash)
        return await real_verify(password, stored_hash)

    monkeypatch.setattr(auth_module, "verify_password", counting_verify)

    with pytest.raises(InvalidCredentialsError) as wrong_password:
        await auth_service.login("owner@example.com", "a wrong password")
    with pytest.raises(InvalidCredentialsError) as unknown_email:
        await auth_service.login("nobody@example.com", "a wrong password")

    assert wrong_password.value.status_code == unknown_email.value.status_code == 401
    assert wrong_password.value.detail == unknown_email.value.detail
    assert str(wrong_password.value) == str(unknown_email.value)
    assert len(verifications) == 2
    assert verifications[0] != verifications[1]
    assert verifications[1].startswith(f"pbkdf2_sha256${PBKDF2_ITERATIONS}$")


@pytest.mark.anyio
async def test_logout_removes_the_session(auth_service: AuthService) -> None:
    """Logging out deletes the session so its token no longer resolves."""
    await auth_service.register("owner@example.com", PASSWORD)
    session = await auth_service.login("owner@example.com", PASSWORD)
    assert session.token is not None

    assert await auth_service.logout(session.id) is True
    assert await auth_service.resolve_session(session.token) is None


@pytest.mark.anyio
async def test_init_db_creates_the_account_schema(auth_service: AuthService) -> None:
    """The native path creates both tables and both session indexes."""
    rows = await auth_service.database.fetch_all(
        "SELECT name FROM sqlite_master WHERE type IN ('table', 'index')"
    )
    names = {_text(row, "name") for row in rows}

    assert {"users", "sessions", "idx_sessions_expires_at", "idx_sessions_user_id"} <= names


@pytest.mark.anyio
async def test_schema_creation_is_a_no_op_on_the_worker_runtime(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The Worker runtime leaves schema creation to the D1 migration runner."""
    monkeypatch.setattr(auth_module, "_runs_on_worker_runtime", lambda: True)
    database = SqliteDatabase(str(tmp_path / "worker.db"))
    service = AuthService(database)

    await service.init_db()

    row = await database.fetch_one(
        "SELECT COUNT(*) FROM sqlite_master "
        "WHERE type = 'table' AND name IN ('users', 'sessions')"
    )
    assert row_as_int(row, 0) == 0


def test_session_settings_carry_the_documented_defaults(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The session settings default to the documented cookie name and lifetime."""
    monkeypatch.chdir(tmp_path)
    monkeypatch.delenv("SESSION_COOKIE_NAME", raising=False)
    monkeypatch.delenv("SESSION_TTL_DAYS", raising=False)

    settings = Settings()

    assert settings.session_cookie_name == "cf_session"
    assert settings.session_ttl_days == 30


def test_session_cookie_secure_defaults_to_true_in_production_only(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The secure cookie flag follows the environment unless it is set explicitly."""
    monkeypatch.chdir(tmp_path)
    monkeypatch.delenv("SESSION_COOKIE_SECURE", raising=False)

    monkeypatch.setenv("ENVIRONMENT", "production")
    assert Settings().session_cookie_secure is True

    monkeypatch.setenv("ENVIRONMENT", "development")
    assert Settings().session_cookie_secure is False

    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.setenv("SESSION_COOKIE_SECURE", "false")
    assert Settings().session_cookie_secure is False
