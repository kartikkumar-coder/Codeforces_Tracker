"""Operational events never contain request inputs."""
import json
import logging

import pytest

from backend.services.operational_metrics import scheduled_event, upstream_event


def test_upstream_events_are_bounded_and_have_only_aggregate_fields(caplog: pytest.LogCaptureFixture) -> None:
    with caplog.at_level(logging.INFO, logger="cf_tracker.operations"):
        upstream_event("queue", "complete", 999999, 5000)
    assert json.loads(caplog.records[-1].message) == {
        "event": "upstream_queue", "outcome": "complete", "elapsed_ms": 120000, "depth": 1000,
    }
    with pytest.raises(ValueError):
        upstream_event("cache", "private input", 0)


def test_scheduled_event_is_bounded(caplog: pytest.LogCaptureFixture) -> None:
    with caplog.at_level(logging.INFO, logger="cf_tracker.operations"):
        scheduled_event("error", 4000000)
    assert json.loads(caplog.records[-1].message) == {
        "event": "notification_job", "outcome": "error", "elapsed_ms": 3600000,
    }
