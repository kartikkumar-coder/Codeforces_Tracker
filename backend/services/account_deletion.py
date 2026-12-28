"""Reauthenticated, atomic account removal over SQLite and D1."""
from __future__ import annotations

from typing import Literal

from backend.security.password_hash import verify_password
from backend.services.account_data import ACCOUNT_DATA_SCHEMA_STATEMENTS
from backend.services.account_deletion_schema import ACCOUNT_REMOVAL_SCHEMA, OWNED_TABLES
from backend.services.auth import ACCOUNT_SCHEMA_STATEMENTS, AuthService
from backend.services.billing import BILLING_SCHEMA
from backend.services.friends import _FRIENDS_INDEX_SQL, _FRIENDS_TABLE_SQL
from backend.services.notifications import SCHEMA as NOTIFICATION_SCHEMA, now_seconds
from backend.services.peer_study_schema import PEER_STUDY_SCHEMA
from backend.services.support_schema import SUPPORT_SCHEMA, SUPPORT_TRIGGER_NAMES
from backend.services.training_sync import SCHEMA as TRAINING_SCHEMA
from backend.storage import D1Database

DeleteResult = Literal["deleted", "invalid", "pending", "changed"]

# Match the grace period used when retiring an unsaved checkout in BillingService.
CHECKOUT_EXPIRY_GRACE = 300

# A saved provider session can still require reconciliation after expiry. Only
# abandon attempts for which no checkout URL or session was ever saved.
_BLOCKING_CHECKOUT = """state='pending' AND
    (session_id IS NOT NULL OR checkout_url IS NOT NULL OR expires_at>?)"""


class DeletionUnavailableError(Exception):
    """The schema cannot safely remove every account-owned record."""


async def _prepare(auth: AuthService) -> None:
    db = auth.database
    if not isinstance(db, D1Database):
        columns = await db.fetch_all("PRAGMA table_info(friends)")
        if any(row["name"] == "owner_handle" for row in columns):
            # Legacy rows have no reliable account owner. Preserve them for the
            # existing operator-run migration before enabling deletion.
            raise DeletionUnavailableError("Legacy friends migration required")
        await db.init_schema((
            *ACCOUNT_SCHEMA_STATEMENTS, _FRIENDS_TABLE_SQL, _FRIENDS_INDEX_SQL,
            *(sql for sql in ACCOUNT_DATA_SCHEMA_STATEMENTS if sql.lstrip().upper().startswith("CREATE")),
            *NOTIFICATION_SCHEMA, TRAINING_SCHEMA,
            *PEER_STUDY_SCHEMA, *BILLING_SCHEMA, *SUPPORT_SCHEMA, *ACCOUNT_REMOVAL_SCHEMA,
        ))
    # A missing migration must never turn a delete into a partial cleanup.
    names = ("remove_account_owned_data", *("require_account_" + table for table in OWNED_TABLES),
             "require_study_accounts_insert", "require_study_account_update", *SUPPORT_TRIGGER_NAMES)
    placeholders = ",".join("?" for _ in names)
    rows = await db.fetch_all(f"SELECT name FROM sqlite_master WHERE type='trigger' AND name IN ({placeholders})", names)
    if len(rows) != len(names):
        raise DeletionUnavailableError("Account removal migration required")


async def delete_account(auth: AuthService, user_id: str, session_id: str, password: str) -> DeleteResult:
    """Verify the current password, then delete only the same live session and hash."""
    db = auth.database
    row = await db.fetch_one("SELECT password_hash FROM users WHERE id=?", (user_id,))
    if row is None or not isinstance(row["password_hash"], str):
        return "changed"
    password_hash = row["password_hash"]
    if not await verify_password(password, password_hash):
        return "invalid"
    await _prepare(auth)
    now = now_seconds()
    # One DELETE invokes the cleanup trigger in the same transaction. The
    # password and session predicates also reject a concurrent reset or logout.
    cutoff = now - CHECKOUT_EXPIRY_GRACE
    result = await db.execute(
        f"""DELETE FROM users WHERE id=? AND password_hash=?
           AND EXISTS (SELECT 1 FROM sessions WHERE id=? AND user_id=? AND expires_at>?)
           AND NOT EXISTS (SELECT 1 FROM billing_checkouts WHERE user_id=? AND {_BLOCKING_CHECKOUT})""",
        (user_id, password_hash, session_id, user_id, now, user_id, cutoff),
    )
    if result.rowcount:
        return "deleted"
    pending = await db.fetch_one(
        f"SELECT 1 FROM billing_checkouts WHERE user_id=? AND {_BLOCKING_CHECKOUT} LIMIT 1", (user_id, cutoff),
    )
    return "pending" if pending else "changed"
