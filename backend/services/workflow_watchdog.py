"""Check scheduled workflow heartbeats without external network requests."""
from backend.services.operational_metrics import workflow_event
from backend.storage import Database, Statement, row_as_int

WORKFLOW_MAX_AGE = {"operational": 3 * 3600, "availability": 18 * 3600}
INCIDENT_RETENTION_SECONDS = 30 * 86400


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


async def read_workflow_incidents(database: Database) -> list[dict[str, object]]:
    """Return at most 20 detected incidents, with active incidents first."""
    rows = await database.fetch_all(
        """SELECT workflow, started_at, initial_outcome, recovered_at FROM workflow_incidents
           ORDER BY (recovered_at IS NULL) DESC, started_at DESC, workflow LIMIT 20"""
    )
    return [{"workflow": str(row["workflow"]), "startedAt": row_as_int(row, "started_at"),
             "initialOutcome": str(row["initial_outcome"]),
             "recoveredAt": None if row["recovered_at"] is None else row_as_int(row, "recovered_at")}
            for row in rows]


async def record_workflow_incidents(database: Database, statuses: list[dict[str, object]], now: float) -> None:
    """Atomically retain transitions and ignore duplicate or older observations."""
    observed = int(now)
    statements: list[Statement] = []
    for status in statuses:
        workflow, outcome = str(status["workflow"]), str(status["outcome"])
        if workflow not in WORKFLOW_MAX_AGE or outcome not in {"fresh", "overdue", "unavailable"}:
            raise ValueError("Unknown workflow observation")
        statements.extend((
            Statement("""INSERT INTO workflow_watch_state (workflow, observed_at, outcome) VALUES (?,?,?)
                ON CONFLICT(workflow) DO UPDATE SET observed_at=excluded.observed_at, outcome=excluded.outcome
                WHERE excluded.observed_at > workflow_watch_state.observed_at""", (workflow, observed, outcome)),
            Statement("""INSERT INTO workflow_incidents (workflow, started_at, initial_outcome)
                SELECT workflow, observed_at, outcome FROM workflow_watch_state s
                WHERE workflow=? AND observed_at=? AND outcome IN ('overdue','unavailable')
                  AND NOT EXISTS (SELECT 1 FROM workflow_incidents i
                                  WHERE i.workflow=s.workflow AND i.recovered_at IS NULL)""", (workflow, observed)),
            Statement("""UPDATE workflow_incidents SET recovered_at=? WHERE workflow=? AND recovered_at IS NULL
                AND EXISTS (SELECT 1 FROM workflow_watch_state WHERE workflow=? AND observed_at=? AND outcome='fresh')""",
                      (observed, workflow, workflow, observed)),
        ))
    statements.append(Statement("""DELETE FROM workflow_incidents WHERE (workflow, started_at) IN (
        SELECT workflow, started_at FROM workflow_incidents WHERE recovered_at < ?
        ORDER BY recovered_at LIMIT 100)""", (observed - INCIDENT_RETENTION_SECONDS,)))
    statements.append(Statement("""DELETE FROM workflow_alert_deliveries WHERE (workflow, started_at) IN (
        SELECT d.workflow, d.started_at FROM workflow_alert_deliveries d
        WHERE NOT EXISTS (SELECT 1 FROM workflow_incidents i
                          WHERE i.workflow=d.workflow AND i.started_at=d.started_at)
        LIMIT 100)"""))
    await database.batch(statements)


async def check_heartbeats(database: Database, now: float) -> bool:
    """Read the two fixed operational markers and emit bounded outcomes."""
    try:
        statuses = await read_heartbeat_status(database, now)
        await record_workflow_incidents(database, statuses, now)
    except Exception:
        for workflow in WORKFLOW_MAX_AGE:
            workflow_event(workflow, "unavailable", "storage_error")
        return False
    for status in statuses:
        workflow = str(status["workflow"])
        outcome = str(status["outcome"])
        workflow_event(workflow, outcome, "invalid_payload" if outcome == "unavailable" else None)
    return True
