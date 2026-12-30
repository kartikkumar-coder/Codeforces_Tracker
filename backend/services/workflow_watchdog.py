"""Check scheduled workflow heartbeats without external network requests."""
from backend.services.operational_metrics import workflow_event
from backend.storage import Database

WORKFLOW_MAX_AGE = {"operational": 3 * 3600, "availability": 18 * 3600}


def workflow_outcome(scheduled_at: object, now: float, max_age: int) -> str:
    """A missing schedule is overdue and a future or invalid timestamp is unknown."""
    if scheduled_at is None:
        return "overdue"
    if isinstance(scheduled_at, bool) or not isinstance(scheduled_at, int) or scheduled_at < 0 or scheduled_at > now + 300:
        return "unavailable"
    return "fresh" if now - scheduled_at <= max_age else "overdue"


async def read_heartbeat_status(database: Database, now: float) -> list[dict[str, object]]:
    """Read only the fixed workflow markers for an operator or the watchdog."""
    rows = await database.fetch_all(
        "SELECT workflow, scheduled_at FROM workflow_heartbeats WHERE workflow IN ('operational', 'availability')"
    )
    timestamps = {str(row["workflow"]): row["scheduled_at"] for row in rows}
    result: list[dict[str, object]] = []
    for workflow, max_age in WORKFLOW_MAX_AGE.items():
        stamp = timestamps.get(workflow)
        outcome = workflow_outcome(stamp, now, max_age)
        result.append({"workflow": workflow, "outcome": outcome, "maxAgeSeconds": max_age,
                       "scheduledAt": stamp if outcome != "unavailable" else None})
    return result


async def check_heartbeats(database: Database, now: float) -> None:
    """Read the two fixed operational markers and emit bounded outcomes."""
    try:
        statuses = await read_heartbeat_status(database, now)
    except Exception:
        for workflow in WORKFLOW_MAX_AGE:
            workflow_event(workflow, "unavailable", "storage_error")
        return
    for status in statuses:
        workflow = str(status["workflow"])
        outcome = str(status["outcome"])
        workflow_event(workflow, outcome, "invalid_payload" if outcome == "unavailable" else None)
