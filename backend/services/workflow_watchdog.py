"""Check public scheduled workflow freshness without credentials or account data."""
from collections.abc import Awaitable, Callable
from datetime import datetime

from backend.services.operational_metrics import WORKFLOW_FAILURES, workflow_event

REPOSITORY = "kartikkumar-coder/Codeforces_Tracker"
WORKFLOWS = {"operational": ("operational-monitoring.yml", 3 * 3600),
             "availability": ("public-availability.yml", 18 * 3600)}
FetchJson = Callable[[str], Awaitable[object]]


class WorkflowFetchError(Exception):
    """A bounded failure category safe for operational logs."""

    def __init__(self, reason: str) -> None:
        if reason not in WORKFLOW_FAILURES:
            raise ValueError("Unknown workflow failure")
        super().__init__(reason)
        self.reason = reason


def workflow_request_options(signal: object) -> dict[str, object]:
    """Reject redirects by inspecting their status on all Worker compatibility dates."""
    return {
        "method": "GET",
        "headers": {"Accept": "application/vnd.github+json", "User-Agent": "cf-tracker-schedule-watchdog"},
        "redirect": "manual",
        "signal": signal,
    }


def workflow_http_failure(status: int) -> str | None:
    """Reject redirects and errors without following or logging response details."""
    if 200 <= status < 300:
        return None
    return {403: "http_403", 429: "http_429"}.get(status, "http_error")


def workflow_url(filename: str) -> str:
    """Build a URL from the fixed list of public workflows."""
    if filename not in {entry[0] for entry in WORKFLOWS.values()}:
        raise ValueError("Unknown workflow")
    return (f"https://api.github.com/repos/{REPOSITORY}/actions/workflows/"
            f"{filename}/runs?event=schedule&per_page=5")


def workflow_outcome(data: object, now: float, max_age: int) -> str:
    """Check schedule liveness independently of the workflow's own result."""
    if not isinstance(data, dict) or not isinstance(data.get("workflow_runs"), list):
        return "unavailable"
    timestamps: list[float] = []
    for run in data["workflow_runs"]:
        if not isinstance(run, dict) or run.get("event") != "schedule":
            return "unavailable"
        try:
            created = datetime.fromisoformat(run["created_at"].replace("Z", "+00:00"))
            if created.tzinfo is None:
                return "unavailable"
            timestamp = created.timestamp()
        except (KeyError, AttributeError, TypeError, ValueError, OverflowError):
            return "unavailable"
        if timestamp > now + 300:
            return "unavailable"
        timestamps.append(timestamp)
    if not timestamps or now - max(timestamps) > max_age:
        return "overdue"
    return "fresh"


async def check_workflows(fetch_json: FetchJson, now: float) -> None:
    """Probe each fixed public endpoint and emit only bounded outcomes."""
    for name, (filename, max_age) in WORKFLOWS.items():
        reason = None
        try:
            data = await fetch_json(workflow_url(filename))
            outcome = workflow_outcome(data, now, max_age)
            if outcome == "unavailable":
                reason = "invalid_payload"
        except WorkflowFetchError as exc:
            outcome, reason = "unavailable", exc.reason
        except Exception:
            # Network and malformed responses never interrupt notifications.
            outcome, reason = "unavailable", "fetch_error"
        workflow_event(name, outcome, reason)
