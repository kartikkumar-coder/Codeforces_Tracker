"""Bounded cleanup for pseudonymous authentication throttle counters."""
from __future__ import annotations

from backend.services.auth import LOGIN_THROTTLE_SCHEMA, PASSWORD_RESET_SCHEMA
from backend.storage import Database

RETENTION_SECONDS = 86400
BATCH_SIZE = 100


async def prune_auth_limits(database: Database, now: int) -> tuple[int, int]:
    """Remove at most one batch of expired counters from each throttle table."""
    # Native databases initialize these objects on first use. D1 uses migrations.
    await database.init_schema((*LOGIN_THROTTLE_SCHEMA, *PASSWORD_RESET_SCHEMA))
    counts = []
    for table in ("login_attempt_limits", "password_reset_limits"):
        # Table names are fixed above and never come from requests.
        result = await database.execute(
            f"""DELETE FROM {table} WHERE bucket IN (
                SELECT bucket FROM {table} WHERE window_start<? ORDER BY window_start LIMIT ?)""",
            (now - RETENTION_SECONDS, BATCH_SIZE),
        )
        counts.append(result.rowcount)
    return counts[0], counts[1]
