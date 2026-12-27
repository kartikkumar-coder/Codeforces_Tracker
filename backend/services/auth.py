"""Account, password and session service over the portable database seam."""

from __future__ import annotations

import hashlib
import secrets
import sys
import time
from dataclasses import dataclass, replace
from typing import TYPE_CHECKING, Final

from backend.config import get_settings
from backend.security.password_hash import PBKDF2_ITERATIONS, hash_password, password_needs_rehash, verify_password
from backend.storage import Database, InvalidDatabaseArgumentError, InvalidRowError
from backend.storage import D1Database, SqliteDatabase, row_as_int

PASSWORD_RESET_SCHEMA: Final = (
    """CREATE TABLE IF NOT EXISTS password_reset_tokens (
       user_id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE,
       expires_at REAL NOT NULL, requested_at REAL NOT NULL)""",
    """CREATE TABLE IF NOT EXISTS password_reset_limits (
       bucket TEXT PRIMARY KEY, window_start INTEGER NOT NULL, hits INTEGER NOT NULL)""",
    "CREATE INDEX IF NOT EXISTS idx_password_reset_limits_window ON password_reset_limits(window_start)",
)

LOGIN_THROTTLE_SCHEMA: Final = (
    """CREATE TABLE IF NOT EXISTS login_attempt_limits (
       bucket TEXT PRIMARY KEY, window_start INTEGER NOT NULL, hits INTEGER NOT NULL)""",
    "CREATE INDEX IF NOT EXISTS idx_login_attempt_limits_window ON login_attempt_limits(window_start)",
)

if TYPE_CHECKING:
    from collections.abc import Callable

    from backend.storage import Row

USERS_SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    is_admin INTEGER NOT NULL DEFAULT 0,
    created_at REAL NOT NULL,
    last_login_at REAL
)
"""

SESSIONS_SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    created_at REAL NOT NULL,
    expires_at REAL NOT NULL
)
"""

SESSIONS_INDEX_SQL = """
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at)
"""

SESSIONS_USER_INDEX_SQL = """
CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id)
"""

ACCOUNT_SCHEMA_STATEMENTS: Final = (
    USERS_SCHEMA_SQL, SESSIONS_SCHEMA_SQL, SESSIONS_INDEX_SQL, SESSIONS_USER_INDEX_SQL,
    *PASSWORD_RESET_SCHEMA, *LOGIN_THROTTLE_SCHEMA,
)

MIN_PASSWORD_LENGTH: Final = 8
MAX_PASSWORD_LENGTH: Final = 256
SESSION_TOKEN_BYTES: Final = 32
ACCOUNT_ID_BYTES: Final = 16
PASSWORD_POLICY_MESSAGE: Final = (
    f"Password must be between {MIN_PASSWORD_LENGTH} and {MAX_PASSWORD_LENGTH} characters."
)
DUMMY_PASSWORD_HASH: Final = (
    "pbkdf2_sha256$100000$Y2YtZHVtbXktc2FsdC0xNg==$3SYIEVNBNEyh666l/J/CMw+9GmPLp+hNSbzi6cW4zM8="
)


class AuthError(Exception):
    """An account failure carrying the status and message the API returns."""

    def __init__(self, status_code: int, detail: str) -> None:
        """Store the response status and message on the exception."""
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


class InvalidCredentialsError(AuthError):
    """Raised when an email and password pair does not identify an account."""

    def __init__(self) -> None:
        """Report one fixed message so unknown and wrong emails look identical."""
        super().__init__(401, "Incorrect email or password.")


@dataclass(frozen=True, slots=True)
class Account:
    """A stored account and its administrator flag."""

    id: str
    email: str
    is_admin: bool
    created_at: float
    last_login_at: float | None = None


@dataclass(frozen=True, slots=True)
class Session:
    """One session: its identity, its account, its expiry and its one-time token."""

    id: str
    account: Account
    expires_at: float
    token: str | None = None


def _read_text(row: Row, key: str) -> str:
    """Read a required text column."""
    value = row[key]
    if isinstance(value, str):
        return value
    raise InvalidRowError(f"Database value for {key!r} is not text.")


def _read_timestamp(row: Row, key: str) -> float:
    """Read a required timestamp column."""
    value = row[key]
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise InvalidRowError(f"Database value for {key!r} is not a timestamp.")
    return float(value)


def _read_optional_timestamp(row: Row, key: str) -> float | None:
    """Read a timestamp column that may be NULL."""
    value = row[key]
    if value is None:
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise InvalidRowError(f"Database value for {key!r} is not a timestamp.")
    return float(value)


def _read_account(row: Row) -> Account:
    """Build an account from a stored row."""
    return Account(
        id=_read_text(row, "id"),
        email=_read_text(row, "email"),
        is_admin=row_as_int(row, "is_admin") != 0,
        created_at=_read_timestamp(row, "created_at"),
        last_login_at=_read_optional_timestamp(row, "last_login_at"),
    )


def _validate_password(password: str) -> None:
    """Reject a password outside the accepted length range."""
    if not MIN_PASSWORD_LENGTH <= len(password) <= MAX_PASSWORD_LENGTH:
        raise AuthError(400, PASSWORD_POLICY_MESSAGE)


def _hash_session_token(token: str) -> str:
    """Return the SHA-256 hash stored for a session token."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


async def _dummy_password_hash() -> str:
    """Return a hash whose derivation cost matches a real account's."""
    if DUMMY_PASSWORD_HASH.split("$")[1] == str(PBKDF2_ITERATIONS):
        return DUMMY_PASSWORD_HASH
    return await hash_password(secrets.token_urlsafe(SESSION_TOKEN_BYTES))


def _runs_on_worker_runtime() -> bool:
    """Report whether the service runs on the Cloudflare Worker runtime."""
    return sys.platform == "emscripten"


class AuthService:
    """Register accounts, verify credentials and issue opaque sessions."""

    def __init__(
        self,
        database: Database | str | None = None,
        *,
        db_path: str | None = None,
        clock: Callable[[], float] = time.time,
    ) -> None:
        """Bind the service to one database and one clock."""
        self.settings = get_settings()
        self._clock = clock
        self._database: Database | None = None
        match database, db_path:
            case None, None:
                self.db_path = self.settings.db_path
            case str() as path, None:
                self.db_path = path
            case None, str() as path:
                self.db_path = path
            case Database() as injected, None:
                self.db_path = ""
                self._database = injected
            case _:
                raise InvalidDatabaseArgumentError("Provide a Database or one database path.")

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

    def _session_ttl_seconds(self) -> float:
        """Return the configured session lifetime in seconds."""
        return float(self.settings.session_ttl_days) * 86_400

    async def init_db(self) -> None:
        """Create the account schema natively; the D1 path owns schema in migrations."""
        if _runs_on_worker_runtime():
            return
        await self.database.init_schema(ACCOUNT_SCHEMA_STATEMENTS)

    async def _find_stored_account(self, email: str) -> tuple[Account, str] | None:
        """Return the account and its stored password hash for an email."""
        if not email.strip():
            raise AuthError(400, "Email must not be empty.")
        row = await self.database.fetch_one(
            "SELECT id, email, password_hash, is_admin, created_at, last_login_at "
            "FROM users WHERE email = ? COLLATE NOCASE",
            (email,),
        )
        if row is None:
            return None
        return _read_account(row), _read_text(row, "password_hash")

    async def _create_account(self, email: str, password: str, is_admin: bool) -> Account:
        """Create one account row holding a freshly derived password hash."""
        if await self._find_stored_account(email) is not None:
            raise AuthError(409, "An account with that email already exists.")
        account = Account(
            id=secrets.token_hex(ACCOUNT_ID_BYTES),
            email=email,
            is_admin=is_admin,
            created_at=self._clock(),
        )
        inserted = await self.database.execute(
            "INSERT INTO users (id, email, password_hash, is_admin, created_at, last_login_at) "
            "VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(email) DO NOTHING",
            (
                account.id, account.email, await hash_password(password),
                int(account.is_admin), account.created_at, None,
            ),
        )
        if not inserted.rowcount:
            # Another registration can win after the initial existence check.
            raise AuthError(409, "An account with that email already exists.")
        return account

    async def register(self, email: str, password: str) -> Account:
        """Create an ordinary account; only the operator command grants admin rights."""
        _validate_password(password)
        return await self._create_account(email, password, is_admin=False)

    async def login(self, email: str, password: str) -> Session:
        """Verify credentials and issue one opaque session token."""
        stored = await self._find_stored_account(email)
        stored_hash = stored[1] if stored is not None else await _dummy_password_hash()
        password_matches = await verify_password(password, stored_hash)
        if stored is not None and not password_matches and password_needs_rehash(stored_hash):
            # Legacy hashes are cheaper to verify. Pad failed attempts so their
            # accounts are less distinguishable from unknown addresses.
            await verify_password(password, DUMMY_PASSWORD_HASH)
        if stored is None or not password_matches:
            raise InvalidCredentialsError

        if password_needs_rehash(stored_hash):
            # Never overwrite a password changed by a concurrent reset.
            upgraded_hash = await hash_password(password)
            updated = await self.database.execute(
                "UPDATE users SET password_hash=? WHERE id=? AND password_hash=?",
                (upgraded_hash, stored[0].id, stored_hash),
            )
            if not updated.rowcount:
                raise InvalidCredentialsError
            stored_hash = upgraded_hash

        return await self.create_session(stored[0], expected_hash=stored_hash)

    async def create_session(self, account: Account, expected_hash: str | None = None) -> Session:
        """Issue one opaque session token for an already-verified account."""
        now = self._clock()
        expires_at = now + self._session_ttl_seconds()
        session_id = secrets.token_hex(ACCOUNT_ID_BYTES)
        token = secrets.token_urlsafe(SESSION_TOKEN_BYTES)
        values = (session_id, account.id, _hash_session_token(token), now, expires_at)
        if expected_hash is None:
            await self.database.execute(
                "INSERT INTO sessions (id, user_id, token_hash, created_at, expires_at) VALUES (?, ?, ?, ?, ?)",
                values,
            )
        else:
            result = await self.database.execute(
                "INSERT INTO sessions (id, user_id, token_hash, created_at, expires_at) "
                "SELECT ?, ?, ?, ?, ? FROM users WHERE id=? AND password_hash=?",
                (*values, account.id, expected_hash),
            )
            if not result.rowcount:
                raise InvalidCredentialsError
        await self.database.execute(
            "UPDATE users SET last_login_at = ? WHERE id = ?", (now, account.id)
        )
        return Session(
            id=session_id,
            account=replace(account, last_login_at=now),
            expires_at=expires_at,
            token=token,
        )

    async def logout(self, session_id: str) -> bool:
        """Delete one session and report whether a row was removed."""
        result = await self.database.execute("DELETE FROM sessions WHERE id = ?", (session_id,))
        return result.rowcount > 0

    async def resolve_session(self, token: str) -> Session | None:
        """Resolve an opaque token into its account and refresh its expiry."""
        row = await self.database.fetch_one(
            "SELECT s.id AS session_id, s.created_at AS session_created_at, "
            "s.expires_at AS session_expires_at, u.id AS id, u.email AS email, "
            "u.is_admin AS is_admin, u.created_at AS created_at, "
            "u.last_login_at AS last_login_at FROM sessions s "
            "JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?",
            (_hash_session_token(token),),
        )
        if row is None:
            return None

        now = self._clock()
        ttl_seconds = self._session_ttl_seconds()
        session_id = _read_text(row, "session_id")
        expires_at = _read_timestamp(row, "session_expires_at")
        absolute_expires_at = _read_timestamp(row, "session_created_at") + ttl_seconds
        if now >= expires_at or now >= absolute_expires_at:
            await self.database.execute(
                "DELETE FROM sessions WHERE id = ? AND (expires_at <= ? OR created_at <= ?)",
                (session_id, now, now - ttl_seconds),
            )
            return None

        refreshed_expires_at = now + ttl_seconds
        # A logout, password reset, or account removal may have revoked this
        # session after the read. Authenticate only if the live row still exists.
        refreshed = await self.database.execute(
            "UPDATE sessions SET expires_at = ? WHERE id = ? AND expires_at > ? AND created_at > ? "
            "AND EXISTS (SELECT 1 FROM users WHERE users.id = sessions.user_id AND users.is_admin = ?)",
            (refreshed_expires_at, session_id, now, now - ttl_seconds, row_as_int(row, "is_admin")),
        )
        if not refreshed.rowcount:
            return None
        return Session(id=session_id, account=_read_account(row), expires_at=refreshed_expires_at)

    async def provision_admin(self, email: str, password: str) -> Account:
        """Create the owner's account or promote the account that owns the password."""
        _validate_password(password)
        stored = await self._find_stored_account(email)
        if stored is None:
            return await self._create_account(email, password, is_admin=True)

        account, stored_hash = stored
        if not await verify_password(password, stored_hash):
            raise AuthError(409, "An account with that email exists with another password.")
        await self.database.execute("UPDATE users SET is_admin = 1 WHERE id = ?", (account.id,))
        return replace(account, is_admin=True)


auth_service = AuthService()
