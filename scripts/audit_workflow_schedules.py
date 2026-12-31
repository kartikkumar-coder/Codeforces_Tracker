"""Audit scheduled GitHub run creation times without changing workflow state."""
from __future__ import annotations

import argparse
import json
import subprocess
from datetime import datetime, timedelta, timezone
from typing import Any

from backend.services.workflow_watchdog import WORKFLOW_MAX_AGE

WORKFLOWS = {"operational": "operational-monitoring.yml", "availability": "public-availability.yml"}
RUN_LIMIT = 1000


def summarize(runs: list[dict[str, Any]], now: datetime, hours: int, max_age: int) -> dict[str, Any]:
    """Measure observed gaps, including the edges of the requested UTC window."""
    start = now - timedelta(hours=hours)
    dated = []
    for run in runs:
        if not isinstance(run.get("createdAt"), str):
            raise ValueError("Invalid scheduled run timestamp")
        stamp = datetime.fromisoformat(run["createdAt"].replace("Z", "+00:00"))
        if stamp.tzinfo is None or stamp > now:
            raise ValueError("Invalid scheduled run timestamp")
        dated.append((stamp, run))
    dated.sort(key=lambda item: item[0])
    inside = [(stamp, run) for stamp, run in dated if stamp >= start]
    edges = [start, *(stamp for stamp, _ in inside), now]
    gaps = [(right - left).total_seconds() for left, right in zip(edges, edges[1:])]
    incomplete = len(runs) >= RUN_LIMIT and bool(dated) and dated[0][0] > start
    failed = sum(run.get("status") == "completed" and run.get("conclusion") != "success" for _, run in inside)
    current_age = (now - dated[-1][0]).total_seconds() if dated else None
    overdue = current_age is None or current_age > max_age
    return {
        "windowHours": hours, "runsInWindow": len(inside), "completedNonSuccess": failed,
        "lastCreatedAt": dated[-1][0].isoformat() if dated else None,
        "lastSuccessfulAt": next((stamp.isoformat() for stamp, run in reversed(dated)
                                  if run.get("conclusion") == "success"), None),
        "maxObservedGapMinutes": round(max(gaps) / 60, 1),
        "gapsOverThreshold": sum(gap > max_age for gap in gaps),
        "currentOverdue": overdue,
        "thresholdMinutes": max_age // 60, "historyPossiblyTruncated": incomplete,
        "attentionRequired": incomplete or overdue or failed > 0 or any(gap > max_age for gap in gaps),
    }


def main() -> None:
    """Read GitHub run metadata through the authenticated local GitHub CLI."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", help="GitHub owner/repository, defaults to the current checkout")
    parser.add_argument("--hours", type=int, default=48)
    args = parser.parse_args()
    if not 1 <= args.hours <= 168:
        parser.error("hours must be between 1 and 168")
    try:
        history = {}
        for name, workflow in WORKFLOWS.items():
            command = ["gh", "run", "list", "--workflow", workflow, "--event", "schedule",
                       "--limit", str(RUN_LIMIT), "--json", "createdAt,status,conclusion"]
            if args.repo:
                command.extend(["--repo", args.repo])
            result = subprocess.run(command, check=True, capture_output=True, text=True, timeout=60)
            history[name] = json.loads(result.stdout)
        now = datetime.now(timezone.utc)
        reports = {name: summarize(runs, now, args.hours, WORKFLOW_MAX_AGE[name]) for name, runs in history.items()}
    except (OSError, subprocess.SubprocessError, ValueError, KeyError, TypeError):
        raise SystemExit("Could not read or validate scheduled run metadata") from None
    print(json.dumps(reports, indent=2))
    if any(report["attentionRequired"] for report in reports.values()):
        raise SystemExit(1)


if __name__ == "__main__":
    main()
