"""Bounded notification cleanup and aggregate retention lag measurements."""
from backend.services.operational_metrics import retention_event
from backend.services.support_conversations import RETENTION_SECONDS as SUPPORT_RETENTION_SECONDS
from backend.storage import Database

NOTIFICATION_RETENTION_SECONDS = 90 * 86400
NOTIFICATION_CLEANUP_BATCH = 500
_ELIGIBLE_NOTIFICATIONS = "created_at<? AND kind<>'new_features' AND email_state IN ('none','sent','failed','cancelled')"


async def prune_notifications(database: Database, now: float) -> int:
    """Delete one oldest-first batch, retaining pending mail and feature announcements."""
    cutoff = now - NOTIFICATION_RETENTION_SECONDS
    result = await database.execute(
        f"""DELETE FROM notifications WHERE id IN (
            SELECT id FROM notifications WHERE {_ELIGIBLE_NOTIFICATIONS}
            ORDER BY created_at, id LIMIT ?)""",
        (cutoff, NOTIFICATION_CLEANUP_BATCH),
    )
    await report_notification_retention(database, now, result.rowcount)
    return result.rowcount


async def report_notification_retention(database: Database, now: float, removed: int) -> None:
    cutoff = now - NOTIFICATION_RETENTION_SECONDS
    row = await database.fetch_one(f"SELECT MIN(created_at) AS oldest FROM notifications WHERE {_ELIGIBLE_NOTIFICATIONS}", (cutoff,))
    oldest = row["oldest"] if row else None
    lag = int(cutoff - oldest) if isinstance(oldest, (float, int)) else None
    retention_event("notifications", removed, lag)


async def report_support_retention(database: Database, now: float, removed: int) -> None:
    cutoff = now - SUPPORT_RETENTION_SECONDS
    row = await database.fetch_one(
        "SELECT MIN(updated_at) AS oldest FROM support_conversations WHERE status='closed' AND updated_at<?", (cutoff,),
    )
    oldest = row["oldest"] if row else None
    lag = int(cutoff - oldest) if isinstance(oldest, (float, int)) else None
    retention_event("support", removed, lag)
