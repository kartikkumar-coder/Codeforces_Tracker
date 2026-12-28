"""Low-cardinality operational events. Never include request inputs."""
import json
import logging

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
