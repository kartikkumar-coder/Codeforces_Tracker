"""The operator report contains only sufficiently large, closed aggregates."""
from __future__ import annotations

import json
import sqlite3
from pathlib import Path

import pytest

from scripts.report_practice_experiment import FOLLOWUP_SECONDS, build_report, timestamp

ROOT = Path(__file__).resolve().parents[2]


def test_report_filters_and_suppresses(tmp_path: Path) -> None:
    plan = json.loads((ROOT / "docs/experiments/practice-next-step-plan.example.json").read_text(encoding="utf-8"))
    start, end = timestamp(plan["startsAt"]), timestamp(plan["endsAt"])
    path = tmp_path / "report.db"
    with sqlite3.connect(path) as db:
        db.executescript((ROOT / "migrations/0015_practice_experiment.sql").read_text(encoding="utf-8"))
        db.execute("INSERT INTO practice_experiment_runs VALUES (?,?,?)", (plan["experimentId"], start, end))
        for arm in ("control", "variant"):
            for i in range(10):
                db.execute(
                    "INSERT INTO practice_experiment_sessions VALUES (?,?,?,?,?,?,?)",
                    (f"{arm}-{i}", plan["experimentId"], arm, start + i, int(i < 5), int(i == 0), 0),
                )
        db.execute("INSERT INTO practice_experiment_sessions VALUES (?,?,?,?,?,?,?)",
                   ("withdrawn", plan["experimentId"], "variant", start, 0, 0, 1))
        db.execute("INSERT INTO practice_experiment_sessions VALUES (?,?,?,?,?,?,?)",
                   ("outside", plan["experimentId"], "variant", end, 1, 1, 0))
    with pytest.raises(ValueError, match="follow-up"):
        build_report(path, plan, end + FOLLOWUP_SECONDS - 1)
    with pytest.raises(ValueError, match="four hours"):
        build_report(path, {**plan, "followUpSeconds": 0}, end + FOLLOWUP_SECONDS)
    report = build_report(path, plan, end + FOLLOWUP_SECONDS)
    assert report["control"] == report["variant"] == {"assigned": 10, "completed": 5, "guardrailEvents": 1}
    assert "withdrawn" not in json.dumps(report)
    query = (ROOT / "scripts/aggregate-practice-experiment.sql").read_text(encoding="utf-8")
    with sqlite3.connect(path) as db:
        params = {"starts_at": start, "ends_at": end, "as_of": end + FOLLOWUP_SECONDS}
        assert db.execute(query, params).fetchall() == [("control", 10, 5, 1), ("variant", 10, 5, 1)]
        assert db.execute(query, {**params, "as_of": end}).fetchall() == []
    with pytest.raises(ValueError, match="pruned"):
        build_report(path, plan, start + 35 * 86400 + 1)
    with pytest.raises(ValueError, match="does not match"):
        build_report(path, {**plan, "endsAt": "2027-02-16T00:00:00Z"}, end + 2 * 86400)
    with sqlite3.connect(path) as db:
        db.execute("UPDATE practice_experiment_sessions SET revoked=1 WHERE token_hash='control-0'")
    with pytest.raises(ValueError, match="suppressed"):
        build_report(path, plan, end + FOLLOWUP_SECONDS)
    with sqlite3.connect(path) as db:
        assert db.execute(query, params).fetchall() == []


def test_v2_reports_exposure_and_starts_without_mixing_legacy_rows(tmp_path: Path) -> None:
    plan = json.loads((ROOT / "docs/experiments/practice-next-step-v2-plan.example.json").read_text(encoding="utf-8"))
    start, end = timestamp(plan["startsAt"]), timestamp(plan["endsAt"])
    path = tmp_path / "v2-report.db"
    with sqlite3.connect(path) as db:
        for migration in ("0015_practice_experiment.sql", "0020_practice_experiment_observations.sql"):
            db.executescript((ROOT / "migrations" / migration).read_text(encoding="utf-8"))
        db.execute("INSERT INTO practice_experiment_runs VALUES (?,?,?)", (plan["experimentId"], start, end))
        for arm in ("control", "variant"):
            for i in range(10):
                token = f"{arm}-{i}"
                db.execute("INSERT INTO practice_experiment_sessions VALUES (?,?,?,?,?,?,?)",
                           (token, plan["experimentId"], arm, start + i, int(i < 3), 0, 0))
                db.execute("INSERT INTO practice_experiment_observations VALUES (?,?,?)", (token, int(i < 8), int(i < 5)))
        db.execute("INSERT INTO practice_experiment_sessions VALUES (?,?,?,?,?,?,?)",
                   ("legacy", "practice-next-step-v1", "control", start, 1, 1, 0))
    report = build_report(path, plan, end + FOLLOWUP_SECONDS)
    assert report["control"] == report["variant"] == {
        "assigned": 10, "completed": 3, "guardrailEvents": 0, "exposed": 8, "started": 5, "exposedStarted": 5,
    }
    query = (ROOT / "scripts/aggregate-practice-experiment-v2.sql").read_text(encoding="utf-8")
    params = {"starts_at": start, "ends_at": end, "as_of": end + FOLLOWUP_SECONDS}
    with sqlite3.connect(path) as db:
        assert db.execute(query, params).fetchall() == [("control", 10, 3, 0, 8, 5, 5), ("variant", 10, 3, 0, 8, 5, 5)]
        db.execute("DELETE FROM practice_experiment_observations WHERE token_hash='control-0'")
        assert db.execute(query, params).fetchall() == []
    with pytest.raises(ValueError, match="incomplete"):
        build_report(path, plan, end + FOLLOWUP_SECONDS)
