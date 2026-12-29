"""Content-free feedback health and rejection telemetry regressions."""
import json
import logging
from pathlib import Path
from typing import Any

import pytest

from backend.services.operational_metrics import FeedbackRejectionSampler, feedback_health_event
from backend.services.product_feedback import GLOBAL_WINDOW, RETENTION_DAYS, FeedbackService
from backend.storage import SqliteDatabase
from d1_fakes import d1_environment, migrated_connection
from scripts.check_operational_alerts import evaluate, payloads

NOW = 1_800_000_000


def operation_events(caplog: pytest.LogCaptureFixture) -> list[dict]:
    return [json.loads(record.message) for record in caplog.records if record.name == "cf_tracker.operations"]


def test_rejection_sampling_is_bounded_and_contains_only_categories(caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.INFO, logger="cf_tracker.operations")
    sampler = FeedbackRejectionSampler()
    for _ in range(100):
        sampler.record("invalid", 0)
    sampler.record("local_limit", 1)
    sampler.record("invalid", 59)
    sampler.record("invalid", 60)
    with pytest.raises(ValueError):
        sampler.record("private message", 60)
    events = operation_events(caplog)
    assert events == [
        {"event": "feedback_rejection", "outcome": "invalid"},
        {"event": "feedback_rejection", "outcome": "local_limit"},
        {"event": "feedback_rejection", "outcome": "invalid"},
    ]
    assert payloads({"message": json.dumps(events[0])}) == [events[0]]


@pytest.mark.anyio
async def test_health_uses_bounded_backlog_and_current_capacity_on_both_stores(
    tmp_path: Path, caplog: pytest.LogCaptureFixture,
) -> None:
    caplog.set_level(logging.INFO, logger="cf_tracker.operations")

    async def exercise(service: FeedbackService) -> None:
        await service.init_db()
        caplog.clear()
        await service.report_health(NOW)
        assert operation_events(caplog) == [{"event": "feedback_health", "eligible": 0,
                                             "oldest_eligible_seconds": None, "capacity_used": 0}]
        old_day = NOW // 86400 - RETENTION_DAYS - 2
        for _ in range(202):
            await service.database.execute(
                "INSERT INTO product_feedback(area,category,message,consent_version,created_day) VALUES (?,?,?,1,?)",
                ("practice", "bug", "private fixture text", old_day),
            )
        window = NOW - NOW % GLOBAL_WINDOW
        await service.database.execute("INSERT INTO feedback_rate_windows(window_start,hits) VALUES (?,?)", (window, 100))
        await service.database.execute("INSERT INTO feedback_rate_windows(window_start,hits) VALUES (?,?)",
                                       (window - GLOBAL_WINDOW, 99))
        caplog.clear()
        await service.report_health(NOW)
        expected_age = NOW - (old_day + RETENTION_DAYS + 1) * 86400
        assert operation_events(caplog) == [{"event": "feedback_health", "eligible": 201,
                                             "oldest_eligible_seconds": expected_age, "capacity_used": 100}]
        assert "private fixture text" not in caplog.text
        await service.prune(NOW)
        caplog.clear()
        await service.report_health(NOW)
        assert operation_events(caplog)[0]["eligible"] == 2
        assert operation_events(caplog)[0]["oldest_eligible_seconds"] == expected_age

    await exercise(FeedbackService(SqliteDatabase(str(tmp_path / "health.db"))))
    async with d1_environment(migrated_connection()) as d1:
        await exercise(FeedbackService(d1))


def test_health_clamps_and_monitor_requires_sustained_signals(caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.INFO, logger="cf_tracker.operations")
    feedback_health_event(999, 999_999_999, 999)
    health = operation_events(caplog)[0]
    assert health == {"event": "feedback_health", "eligible": 201,
                      "oldest_eligible_seconds": 315_360_000, "capacity_used": 100}
    baseline: list[dict[str, Any]] = [
        {"event": "notification_job", "outcome": "complete"},
        {"event": "retention_notifications", "oldest_eligible_seconds": None},
        {"event": "retention_support", "oldest_eligible_seconds": None},
        {"event": "workflow_watchdog", "workflow": "operational", "outcome": "fresh"},
        {"event": "workflow_watchdog", "workflow": "availability", "outcome": "fresh"},
        {"event": "feedback_health", "eligible": 0, "oldest_eligible_seconds": None, "capacity_used": 0},
    ]
    bad = baseline + [health, {"event": "feedback_rejection", "outcome": "storage_error"}]
    assert evaluate([baseline, baseline])[0] == []
    assert evaluate([bad, baseline])[0] == []
    alerts, summaries = evaluate([bad, bad])
    assert alerts == ["sustained feedback capacity exhaustion", "sustained feedback storage failures",
                      "sustained feedback cleanup backlog"]
    assert summaries[0]["feedbackBacklogMax"] == 201
    assert "feedback health telemetry missing" in evaluate([baseline[:-1], baseline])[0]
    invalid_cases: list[dict[str, Any]] = [{"eligible": True}, {"eligible": 202}, {"capacity_used": -1},
                                      {"oldest_eligible_seconds": 1}]
    for invalid in invalid_cases:
        with pytest.raises(ValueError, match="feedback gauges"):
            evaluate([[{**baseline[-1], **invalid}], baseline])
    with pytest.raises(ValueError, match="invalid outcome"):
        evaluate([[{"event": "feedback_rejection", "outcome": "private"}], baseline])
