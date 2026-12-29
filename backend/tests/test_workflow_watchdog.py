"""Public workflow freshness is checked with controlled responses."""
import json
import logging
from datetime import datetime, timezone

import anyio
import pytest

from backend.services.operational_metrics import workflow_event
from backend.services.workflow_watchdog import (
    WorkflowFetchError, check_workflows, workflow_http_failure, workflow_outcome, workflow_request_options, workflow_url,
)
from scripts.check_operational_alerts import evaluate, payloads

NOW = datetime(2026, 12, 29, 12, tzinfo=timezone.utc).timestamp()


def run_at(value: str) -> dict[str, object]:
    return {"event": "schedule", "created_at": value, "status": "in_progress"}


@pytest.mark.parametrize(("data", "expected"), [
    ({"workflow_runs": []}, "overdue"),
    ({"workflow_runs": [run_at("2026-12-29T09:00:00Z")]}, "fresh"),
    ({"workflow_runs": [run_at("2026-12-29T08:59:59Z")]}, "overdue"),
    ({"workflow_runs": [run_at("2026-12-29T12:06:00Z")]}, "unavailable"),
    ({"workflow_runs": [run_at("2026-12-29T12:00:00")]}, "unavailable"),
    ({"workflow_runs": [{"event": "workflow_dispatch", "created_at": "2026-12-29T12:00:00Z"}]}, "unavailable"),
    ({"workflow_runs": [None]}, "unavailable"),
    ({"workflow_runs": "invalid"}, "unavailable"),
    (None, "unavailable"),
])
def test_schedule_liveness(data: object, expected: str) -> None:
    assert workflow_outcome(data, NOW, 3 * 3600) == expected


def test_failed_or_in_progress_runs_still_prove_schedule_liveness() -> None:
    run = run_at("2026-12-29T11:00:00Z")
    run["status"] = "completed"
    run["conclusion"] = "failure"
    assert workflow_outcome({"workflow_runs": [run]}, NOW, 3 * 3600) == "fresh"


def test_probes_are_fixed_and_fail_independently_without_logging_errors(caplog: pytest.LogCaptureFixture) -> None:
    calls: list[str] = []

    async def fetch(url: str) -> object:
        calls.append(url)
        if "operational-monitoring" in url:
            raise OSError("private upstream diagnostic")
        return {"workflow_runs": [run_at("2026-12-29T11:00:00Z")]}

    with caplog.at_level(logging.INFO, logger="cf_tracker.operations"):
        anyio.run(check_workflows, fetch, NOW)
    events = [json.loads(record.message) for record in caplog.records]
    assert [e["outcome"] for e in events] == ["unavailable", "fresh"]
    assert [e["workflow"] for e in events] == ["operational", "availability"]
    assert len(calls) == 2 and all(url.startswith("https://api.github.com/repos/") for url in calls)
    assert "private" not in caplog.text
    assert payloads({"message": json.dumps(events[0])}) == [events[0]]
    with pytest.raises(ValueError):
        workflow_url("../other")
    with pytest.raises(ValueError):
        workflow_event("private", "fresh")


def test_watchdog_requires_both_workflows_in_each_window() -> None:
    events = [{"event": "notification_job", "outcome": "complete"},
              {"event": "retention_notifications"}, {"event": "retention_support"},
              {"event": "workflow_watchdog", "workflow": "operational", "outcome": "fresh"},
              {"event": "workflow_watchdog", "workflow": "availability", "outcome": "fresh"}]
    missing = events[:-1] + [{"event": "workflow_watchdog", "workflow": "availability", "outcome": "overdue"}]
    alerts, _ = evaluate([events, missing])
    assert alerts == ["availability workflow schedule not confirmed fresh"]
    with pytest.raises(ValueError):
        evaluate([[{"event": "workflow_watchdog", "workflow": "unknown", "outcome": "fresh"}], []])
    with pytest.raises(ValueError):
        evaluate([[{"event": "workflow_watchdog", "workflow": "operational", "outcome": "unknown"}], []])


def test_failure_categories_are_bounded_and_reported(caplog: pytest.LogCaptureFixture) -> None:
    async def fetch(url: str) -> object:
        if "operational-monitoring" in url:
            raise WorkflowFetchError("http_403")
        return {"workflow_runs": "invalid"}

    with caplog.at_level(logging.INFO, logger="cf_tracker.operations"):
        anyio.run(check_workflows, fetch, NOW)
    events = [json.loads(record.message) for record in caplog.records]
    assert [e["reason"] for e in events] == ["http_403", "invalid_payload"]
    alerts, summaries = evaluate([events, events])
    assert summaries[0]["counts"]["workflow_watchdog:operational:http_403"] == 1
    assert "operational workflow schedule not confirmed fresh" in alerts
    with pytest.raises(ValueError):
        WorkflowFetchError("private error")
    with pytest.raises(ValueError):
        workflow_event("operational", "fresh", "http_403")
    with pytest.raises(ValueError):
        evaluate([[{"event": "workflow_watchdog", "workflow": "operational",
                    "outcome": "unavailable", "reason": "private error"}], []])


def test_worker_request_rejects_redirects_and_classifies_http_errors() -> None:
    signal = object()
    options = workflow_request_options(signal)
    assert options["redirect"] == "manual"
    assert options["signal"] is signal
    assert options["method"] == "GET"
    assert workflow_http_failure(200) is None
    assert workflow_http_failure(302) == "http_error"
    assert workflow_http_failure(403) == "http_403"
    assert workflow_http_failure(429) == "http_429"
    assert workflow_http_failure(500) == "http_error"
