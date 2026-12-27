"""Single-use password recovery over SQLite and D1."""
from __future__ import annotations

import hashlib
import secrets

from backend.security.password_hash import hash_password
from backend.services.auth import AuthService, _validate_password
from backend.services.notifications import now_seconds
from backend.storage import Statement

RESET_TTL = 30 * 60
REQUEST_COOLDOWN = 60
RATE_WINDOW = 15 * 60
RATE_LIMIT = 15


def retry_after(window_seconds: int = RATE_WINDOW) -> int:
    """Return the remaining seconds in the current fixed window."""
    return window_seconds - int(now_seconds()) % window_seconds


def token_hash(token: str) -> str:
    """Store only a digest of the high-entropy recovery token."""
    return hashlib.sha256(token.encode()).hexdigest()


async def allow_attempt(
    auth: AuthService, address: str, action: str, *, limit: int = RATE_LIMIT, window_seconds: int = RATE_WINDOW,
) -> bool:
    """Apply an atomic, shared fixed-window limit across Worker isolates."""
    now = int(now_seconds())
    window = now - now % window_seconds
    bucket = token_hash(action + ":" + address)
    db = auth.database
    await db.execute(
        """DELETE FROM password_reset_limits WHERE bucket IN (
           SELECT bucket FROM password_reset_limits WHERE window_start < ? LIMIT 100)""",
        (now - 86400,),
    )
    result = await db.execute(
        """INSERT INTO password_reset_limits (bucket, window_start, hits) VALUES (?, ?, 1)
           ON CONFLICT(bucket) DO UPDATE SET
             hits=CASE WHEN window_start<>excluded.window_start THEN 1 ELSE hits+1 END,
             window_start=excluded.window_start
           WHERE window_start<>excluded.window_start OR hits<?""",
        (bucket, window, limit),
    )
    return result.rowcount > 0


async def issue_token(auth: AuthService, email: str) -> tuple[str, str] | None:
    """Issue at most one token per account per cooldown, invalidating older links."""
    db = auth.database
    now = now_seconds()
    await db.execute(
        """DELETE FROM password_reset_tokens WHERE user_id IN (
           SELECT user_id FROM password_reset_tokens WHERE expires_at<=? LIMIT 100)""",
        (now,),
    )
    row = await db.fetch_one("SELECT id, email FROM users WHERE email=? COLLATE NOCASE", (email,))
    if row is None:
        return None
    token = secrets.token_urlsafe(32)
    result = await db.execute(
        """INSERT INTO password_reset_tokens (user_id, token_hash, expires_at, requested_at)
           VALUES (?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET
           token_hash=excluded.token_hash, expires_at=excluded.expires_at, requested_at=excluded.requested_at
           WHERE password_reset_tokens.requested_at<=?""",
        (str(row["id"]), token_hash(token), now + RESET_TTL, now, now - REQUEST_COOLDOWN),
    )
    return (str(row["email"]), token) if result.rowcount else None


async def revoke_token(auth: AuthService, token: str) -> None:
    """Remove a token whose delivery failed, without touching a newer token."""
    await auth.database.execute("DELETE FROM password_reset_tokens WHERE token_hash=?", (token_hash(token),))


async def reset_password(auth: AuthService, token: str, password: str) -> bool:
    """Atomically consume a valid token, change the password and revoke every session."""
    _validate_password(password)
    db = auth.database
    digest = token_hash(token)
    now = now_seconds()
    row = await db.fetch_one(
        "SELECT user_id FROM password_reset_tokens WHERE token_hash=? AND expires_at>?", (digest, now)
    )
    if row is None:
        return False
    password_hash = await hash_password(password)
    now = now_seconds()
    valid_user = "SELECT user_id FROM password_reset_tokens WHERE token_hash=? AND expires_at>?"
    results = await db.batch((
        Statement(f"UPDATE users SET password_hash=? WHERE id=({valid_user})", (password_hash, digest, now)),
        Statement(f"DELETE FROM sessions WHERE user_id IN ({valid_user})", (digest, now)),
        Statement("DELETE FROM password_reset_tokens WHERE token_hash=? AND expires_at>?", (digest, now)),
    ))
    return results[0].rowcount > 0
