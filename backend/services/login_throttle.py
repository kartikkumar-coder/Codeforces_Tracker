"""Shared, fixed-window sign-in budgets for SQLite and D1."""
from __future__ import annotations

import hashlib
from dataclasses import dataclass

from backend.services.auth import AuthService
from backend.services.notifications import now_seconds

WINDOW_SECONDS = 15 * 60
ADDRESS_LIMIT = 200
ACCOUNT_ADDRESS_LIMIT = 8


@dataclass(frozen=True, slots=True)
class Reservation:
    """The two reserved buckets and their original window."""

    address_bucket: str
    account_bucket: str
    window_start: int


def _bucket(kind: str, *parts: str) -> str:
    """Avoid retaining raw addresses or email addresses in the counter table."""
    return hashlib.sha256("\0".join((kind, *parts)).encode()).hexdigest()


async def _reserve_bucket(auth: AuthService, bucket: str, window: int, limit: int) -> bool:
    result = await auth.database.execute(
        """INSERT INTO login_attempt_limits (bucket, window_start, hits) VALUES (?, ?, 1)
           ON CONFLICT(bucket) DO UPDATE SET
             hits=CASE WHEN window_start<>excluded.window_start THEN 1 ELSE hits+1 END,
             window_start=excluded.window_start
           WHERE window_start<>excluded.window_start OR hits<?""",
        (bucket, window, limit),
    )
    return result.rowcount > 0


async def reserve(auth: AuthService, address: str, email: str) -> Reservation | None:
    """Reserve before password verification, including across Worker isolates."""
    now = int(now_seconds())
    window = now - now % WINDOW_SECONDS
    db = auth.database
    # Bound cleanup work per request even after an unusually large burst.
    await db.execute(
        """DELETE FROM login_attempt_limits WHERE bucket IN (
           SELECT bucket FROM login_attempt_limits WHERE window_start<? LIMIT 100)""",
        (now - 86400,),
    )
    address_bucket = _bucket("address", address)
    account_bucket = _bucket("account-address", address, email.lower())
    if not await _reserve_bucket(auth, address_bucket, window, ADDRESS_LIMIT):
        return None
    if not await _reserve_bucket(auth, account_bucket, window, ACCOUNT_ADDRESS_LIMIT):
        # A blocked account should not consume the shared network's budget.
        await db.execute(
            "UPDATE login_attempt_limits SET hits=MAX(0, hits-1) WHERE bucket=? AND window_start=?",
            (address_bucket, window),
        )
        return None
    return Reservation(address_bucket, account_bucket, window)


async def release_success(auth: AuthService, reservation: Reservation) -> None:
    """Refund only this successful attempt, leaving previous failures counted."""
    await auth.database.execute(
        """UPDATE login_attempt_limits SET hits=MAX(0, hits-1)
           WHERE bucket IN (?, ?) AND window_start=?""",
        (reservation.address_bucket, reservation.account_bucket, reservation.window_start),
    )


def retry_after() -> int:
    """Return the seconds until the next fixed window."""
    return WINDOW_SECONDS - int(now_seconds()) % WINDOW_SECONDS
