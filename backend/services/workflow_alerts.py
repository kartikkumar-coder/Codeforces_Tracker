"""Opt-in delivery of fixed operational schedule incidents to an operator."""
import asyncio
import os
import re
import uuid

from backend.services.notification_email import email_configured, send_email
from backend.services.operational_metrics import workflow_alert_event
from backend.storage import Database, get_request_environment, row_as_int


def alert_recipient() -> str | None:
    """Require an explicitly configured single address and working email settings."""
    env = get_request_environment()
    value = getattr(env, "WORKFLOW_ALERT_EMAIL", "") if env is not None else os.getenv("WORKFLOW_ALERT_EMAIL", "")
    address = str(value).strip() if value else ""
    if len(address) > 254 or not re.fullmatch(r"[^@\s<>;,]+@[^@\s<>;,]+\.[^@\s<>;,]+", address):
        return None
    return address if email_configured() else None


async def deliver_workflow_alerts(database: Database, now: float) -> None:
    """Claim each open incident once, retry failures with backoff, and never log addresses."""
    recipient = alert_recipient()
    if recipient is None:
        return
    stamp = max(0, int(now))
    try:
        incidents = await database.fetch_all("""SELECT workflow, started_at, initial_outcome
            FROM workflow_incidents WHERE recovered_at IS NULL ORDER BY started_at LIMIT 2""")
        for incident in incidents:
            workflow = str(incident["workflow"])
            started = row_as_int(incident, "started_at")
            outcome = str(incident["initial_outcome"])
            if workflow not in {"operational", "availability"} or outcome not in {"overdue", "unavailable"}:
                continue
            token = uuid.uuid4().hex
            claim = await database.execute("""INSERT INTO workflow_alert_deliveries
                (workflow, started_at, attempts, next_attempt_at, claim_token, sent_at)
                SELECT workflow, started_at, 1, ?, ?, NULL FROM workflow_incidents
                WHERE workflow=? AND started_at=? AND recovered_at IS NULL
                ON CONFLICT(workflow, started_at) DO UPDATE SET
                  attempts=MIN(workflow_alert_deliveries.attempts+1, 1000),
                  next_attempt_at=? + MIN(21600, 900 * (1 << MIN(workflow_alert_deliveries.attempts, 5))),
                  claim_token=excluded.claim_token
                WHERE workflow_alert_deliveries.sent_at IS NULL
                  AND workflow_alert_deliveries.next_attempt_at <= ?""",
                (stamp + 900, token, workflow, started, stamp, stamp))
            if claim.rowcount != 1:
                continue
            try:
                await asyncio.wait_for(send_email(
                    recipient, "CF Tracker workflow incident",
                    f"The {workflow} schedule was detected as {outcome} at Unix time {started}. "
                    "Check the administrator support queue and the workflow run history. "
                    "This alert covers schedule freshness only.",
                    f"workflow-alert/{workflow}/{started}",
                ), timeout=25)
            except Exception:
                workflow_alert_event("delivery_error")
                continue
            marked = await database.execute("""UPDATE workflow_alert_deliveries SET sent_at=?, claim_token=NULL
                WHERE workflow=? AND started_at=? AND claim_token=? AND sent_at IS NULL""",
                (stamp, workflow, started, token))
            workflow_alert_event("sent" if marked.rowcount == 1 else "storage_error")
    except Exception:
        workflow_alert_event("storage_error")
