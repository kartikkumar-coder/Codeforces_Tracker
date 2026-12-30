"""The operational monitor handles provider envelopes and missing data safely."""
import json
from typing import Any

import pytest

from scripts.check_operational_alerts import evaluate, payloads


def test_payloads_extract_only_known_events_from_nested_provider_records() -> None:
    event = {"event": "upstream_cache", "outcome": "hit", "elapsed_ms": 5, "depth": 0}
    record = {"provider": {"message": json.dumps(event)}, "other": {"event": "unrelated"}}
    assert payloads(record) == [event]
    assert payloads({"message": "not JSON"}) == []


def test_alerts_require_sustained_degradation_and_report_missing_heartbeats() -> None:
    heartbeat: list[dict[str, Any]] = [{"event": "notification_job", "outcome": "complete"},
                 {"event": "retention_notifications", "oldest_eligible_seconds": None},
                 {"event": "retention_support", "oldest_eligible_seconds": None},
                 {"event": "workflow_watchdog", "workflow": "operational", "outcome": "fresh"},
                 {"event": "workflow_watchdog", "workflow": "availability", "outcome": "fresh"},
                 {"event": "feedback_health", "eligible": 0, "oldest_eligible_seconds": None, "capacity_used": 0}]
    bad = heartbeat + [{"event": "upstream_cache", "outcome": "stale"}] * 10
    alerts, _ = evaluate([bad, heartbeat])
    assert alerts == []
    alerts, summaries = evaluate([bad, bad])
    assert alerts == ["sustained stale or failed cache responses"]
    assert summaries[0]["cacheBadFraction"] == 1
    alerts, _ = evaluate([[], [{"event": "notification_job", "outcome": "error"}]])
    assert "notification job failed" in alerts
    assert "notification heartbeat missing" in alerts
    assert "retention telemetry missing" in alerts


def test_queue_and_retention_alerts_and_invalid_outcomes() -> None:
    events: list[dict[str, Any]] = [
        {"event": "notification_job", "outcome": "complete"},
        {"event": "retention_notifications", "oldest_eligible_seconds": None},
        {"event": "retention_support", "oldest_eligible_seconds": 90000},
        {"event": "workflow_watchdog", "workflow": "operational", "outcome": "fresh"},
        {"event": "workflow_watchdog", "workflow": "availability", "outcome": "fresh"},
        {"event": "feedback_health", "eligible": 0, "oldest_eligible_seconds": None, "capacity_used": 0},
    ]
    events.extend({"event": "upstream_queue", "outcome": "complete", "elapsed_ms": 11000} for _ in range(5))
    alerts, _ = evaluate([events, events])
    assert alerts == ["sustained upstream queue degradation", "sustained retention backlog"]
    with pytest.raises(ValueError):
        evaluate([[{"event": "upstream_cache", "outcome": "unexpected"}], []])


def test_workflow_alert_delivery_failures_are_visible() -> None:
    event = {"event": "workflow_alert", "outcome": "delivery_error"}
    assert payloads({"message": json.dumps(event)}) == [event]
    alerts, _ = evaluate([[event], []])
    assert "workflow alert delivery failed" in alerts
    with pytest.raises(ValueError, match="invalid outcome"):
        evaluate([[{"event": "workflow_alert", "outcome": "private"}], []])
