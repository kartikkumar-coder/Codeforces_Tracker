"""Low-cardinality operational events. Never include request inputs."""
import json
import logging
import time

logger = logging.getLogger("cf_tracker.operations")


def upstream_event(kind: str, outcome: str, elapsed_ms: int, depth: int = 0) -> None:
    """Emit a bounded event for platform log-based monitoring."""
    if kind not in {"cache", "queue"} or outcome not in {
        "hit", "miss", "stale", "error", "complete", "overloaded", "expired",
    }:
        raise ValueError("Unknown operational event")
    logger.info(json.dumps({
        "event": "upstream_" + kind,
        "outcome": outcome,
        "elapsed_ms": max(0, min(120_000, int(elapsed_ms))),
        "depth": max(0, min(1000, int(depth))),
    }, separators=(",", ":")))


def scheduled_event(outcome: str, elapsed_ms: int) -> None:
    """Emit the outcome of a scheduled job without account data."""
    if outcome not in {"complete", "error"}:
        raise ValueError("Unknown scheduled outcome")
    logger.info(json.dumps({
        "event": "notification_job",
        "outcome": outcome,
        "elapsed_ms": max(0, min(3_600_000, int(elapsed_ms))),
    }, separators=(",", ":")))


def retention_event(kind: str, removed: int, oldest_eligible_seconds: int | None) -> None:
    """Report bounded cleanup counts and lag without record identifiers."""
    if kind not in {"notifications", "support"}:
        raise ValueError("Unknown retention event")
    logger.info(json.dumps({
        "event": "retention_" + kind,
        "removed": max(0, min(500, int(removed))),
        "oldest_eligible_seconds": None if oldest_eligible_seconds is None else max(0, min(315_360_000, int(oldest_eligible_seconds))),
    }, separators=(",", ":")))


def workflow_alert_event(outcome: str) -> None:
    """Report alert delivery outcomes without recipient or provider details."""
    if outcome not in {"sent", "delivery_error", "storage_error"}:
        raise ValueError("Unknown workflow alert outcome")
    logger.info(json.dumps({"event": "workflow_alert", "outcome": outcome}, separators=(",", ":")))


WORKFLOW_FAILURES = {"timeout", "http_403", "http_429", "http_error", "fetch_error", "invalid_json",
                     "invalid_payload", "storage_error"}


def workflow_event(workflow: str, outcome: str, reason: str | None = None) -> None:
    """Report a public workflow check without run details or credentials."""
    if workflow not in {"operational", "availability"} or outcome not in {"fresh", "overdue", "unavailable"}:
        raise ValueError("Unknown workflow check")
    if reason is not None and (outcome != "unavailable" or reason not in WORKFLOW_FAILURES):
        raise ValueError("Unknown workflow failure")
    event = {"event": "workflow_watchdog", "workflow": workflow, "outcome": outcome}
    if reason is not None:
        event["reason"] = reason
    logger.info(json.dumps(event, separators=(",", ":")))


FEEDBACK_REJECTIONS = {"invalid", "local_limit", "global_limit", "conflict", "storage_error"}


class FeedbackRejectionSampler:
    """Emit at most one event per reason per minute per runtime isolate."""

    def __init__(self) -> None:
        self._last: dict[str, float] = {}

    def record(self, reason: str, now: float) -> None:
        if reason not in FEEDBACK_REJECTIONS:
            raise ValueError("Unknown feedback rejection")
        previous = self._last.get(reason)
        if previous is not None and now - previous < 60:
            return
        self._last[reason] = now
        logger.info(json.dumps({"event": "feedback_rejection", "outcome": reason}, separators=(",", ":")))


_feedback_rejections = FeedbackRejectionSampler()


def feedback_rejection_event(reason: str) -> None:
    """Sample rejection categories without request or message data."""
    _feedback_rejections.record(reason, time.monotonic())


def feedback_health_event(eligible: int, oldest_seconds: int | None, capacity_used: int) -> None:
    """Report bounded cleanup and capacity gauges without feedback text."""
    logger.info(json.dumps({
        "event": "feedback_health",
        "eligible": max(0, min(201, int(eligible))),
        "oldest_eligible_seconds": None if oldest_seconds is None else max(0, min(315_360_000, int(oldest_seconds))),
        "capacity_used": max(0, min(100, int(capacity_used))),
    }, separators=(",", ":")))
