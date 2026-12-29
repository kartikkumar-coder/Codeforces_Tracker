"""The operational monitor handles provider envelopes and missing data safely."""
import json

import pytest

from scripts.check_operational_alerts import evaluate, payloads


def test_payloads_extract_only_known_events_from_nested_provider_records() -> None:
    event = {"event": "upstream_cache", "outcome": "hit", "elapsed_ms": 5, "depth": 0}
    record = {"provider": {"message": json.dumps(event)}, "other": {"event": "unrelated"}}
    assert payloads(record) == [event]
    assert payloads({"message": "not JSON"}) == []


def test_alerts_require_sustained_degradation_and_report_missing_heartbeats() -> None:
    heartbeat = [{"event": "notification_job", "outcome": "complete"},
                 {"event": "retention_notifications", "oldest_eligible_seconds": None},
                 {"event": "retention_support", "oldest_eligible_seconds": None}]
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
    events = ([{"event": "notification_job", "outcome": "complete"},
               {"event": "retention_notifications", "oldest_eligible_seconds": None}]
              + [{"event": "upstream_queue", "outcome": "complete", "elapsed_ms": 11000}] * 5
              + [{"event": "retention_support", "oldest_eligible_seconds": 90000}])
    alerts, _ = evaluate([events, events])
    assert alerts == ["sustained upstream queue degradation", "sustained retention backlog"]
    with pytest.raises(ValueError):
        evaluate([[{"event": "upstream_cache", "outcome": "unexpected"}], []])
