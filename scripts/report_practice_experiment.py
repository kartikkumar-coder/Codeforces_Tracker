"""Read a local SQLite study cohort and emit aggregate evaluator input."""
from __future__ import annotations

import argparse
import json
import re
import sqlite3
import sys
import time
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

EXPERIMENT_ID = "practice-next-step-v1"
EXPERIMENT_V2 = "practice-next-step-v2"
FOLLOWUP_SECONDS = 4 * 3600
RETENTION_SECONDS = 35 * 86400
MINIMUM_PRIVATE_CELL = 10


def timestamp(value: object) -> int:
    """Accept the same second-resolution UTC format as the evaluator."""
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ", value):
        raise ValueError("Plan timestamps must use UTC seconds.")
    parsed = datetime.strptime(value, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
    return int(parsed.timestamp())


def build_report(database: Path, plan: dict[str, Any], now: int) -> dict[str, Any]:
    """Never export tokens or partial cohorts. Open the database read-only."""
    experiment_id = plan.get("experimentId")
    if experiment_id not in (EXPERIMENT_ID, EXPERIMENT_V2):
        raise ValueError("Unexpected experiment ID.")
    if (plan.get("primaryMetric") != "Full Practice checklist completed within four hours"
            or plan.get("guardrailMetric") != "Confusing guidance reported within four hours"):
        raise ValueError("Plan metrics do not match the recorded events.")
    if plan.get("followUpSeconds", FOLLOWUP_SECONDS) != FOLLOWUP_SECONDS:
        raise ValueError("Practice guidance requires four hours of follow-up.")
    start, end = timestamp(plan.get("startsAt")), timestamp(plan.get("endsAt"))
    if not 3600 <= end - start <= 28 * 86400:
        raise ValueError("Invalid fixed window.")
    if now < end + FOLLOWUP_SECONDS:
        raise ValueError("Wait for the fixed window and four-hour follow-up to finish.")
    if now - start > RETENTION_SECONDS:
        raise ValueError("The cohort may have been pruned. The report cannot be verified.")
    uri = database.resolve().as_uri() + "?mode=ro"
    with closing(sqlite3.connect(uri, uri=True)) as connection:
        connection.execute("PRAGMA query_only = ON")
        run = connection.execute(
            "SELECT starts_at,ends_at FROM practice_experiment_runs WHERE id=?", (experiment_id,),
        ).fetchone()
        if run != (start, end):
            raise ValueError("Stored window does not match the predeclared plan.")
        if experiment_id == EXPERIMENT_V2:
            rows = connection.execute(
                """SELECT s.arm,COUNT(*),SUM(s.completed),SUM(s.confusing),COUNT(o.token_hash),
                          SUM(o.exposed),SUM(o.started),SUM(o.exposed*o.started)
                   FROM practice_experiment_sessions s LEFT JOIN practice_experiment_observations o
                     ON o.token_hash=s.token_hash
                   WHERE s.experiment_id=? AND s.assigned_at>=? AND s.assigned_at<?
                     AND s.revoked=0 AND s.arm IS NOT NULL GROUP BY s.arm""", (experiment_id, start, end),
            ).fetchall()
            if any(count != observed for _, count, _, _, observed, _, _, _ in rows):
                raise ValueError("Observation records are incomplete. The report cannot be verified.")
            counts = {arm: {"assigned": count, "completed": completed, "guardrailEvents": confusing,
                            "exposed": exposed, "started": started, "exposedStarted": both}
                      for arm, count, completed, confusing, _, exposed, started, both in rows}
        else:
            rows = connection.execute(
                """SELECT arm,COUNT(*),SUM(completed),SUM(confusing)
                   FROM practice_experiment_sessions
                   WHERE experiment_id=? AND assigned_at>=? AND assigned_at<?
                     AND revoked=0 AND arm IS NOT NULL GROUP BY arm""", (experiment_id, start, end),
            ).fetchall()
            counts = {arm: {"assigned": count, "completed": completed, "guardrailEvents": confusing}
                      for arm, count, completed, confusing in rows}
    if any(counts.get(arm, {}).get("assigned", 0) < MINIMUM_PRIVATE_CELL for arm in ("control", "variant")):
        raise ValueError("Cohort suppressed because an arm has fewer than ten participants.")
    return {"experimentId": experiment_id, "startsAt": plan["startsAt"], "endsAt": plan["endsAt"],
            "asOf": datetime.fromtimestamp(now, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "control": counts["control"], "variant": counts["variant"]}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", type=Path, required=True)
    parser.add_argument("--plan", type=Path, required=True)
    args = parser.parse_args()
    try:
        plan = json.loads(args.plan.read_text(encoding="utf-8"))
        if not isinstance(plan, dict):
            raise ValueError("Plan must be an object.")
        print(json.dumps(build_report(args.database, plan, int(time.time())), indent=2))
        return 0
    except (OSError, ValueError, sqlite3.Error) as error:
        print(str(error), file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
