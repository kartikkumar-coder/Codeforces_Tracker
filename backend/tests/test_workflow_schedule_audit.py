"""Check the read-only workflow history audit with controlled timestamps."""
from datetime import datetime, timedelta, timezone

import pytest

from scripts.audit_workflow_schedules import RUN_LIMIT, summarize

NOW = datetime(2026, 12, 31, 12, tzinfo=timezone.utc)


def run(hours_ago: float, conclusion: str = "success") -> dict[str, str]:
    """Create a synthetic GitHub run."""
    return {"createdAt": (NOW - timedelta(hours=hours_ago)).isoformat(),
            "status": "completed", "conclusion": conclusion}


def test_gaps_include_window_edges_and_unsuccessful_runs() -> None:
    report = summarize([run(1), run(6, "failure"), run(8)], NOW, 12, 3 * 3600)
    assert report["runsInWindow"] == 3
    assert report["completedNonSuccess"] == 1
    assert report["maxObservedGapMinutes"] == 300
    assert report["gapsOverThreshold"] == 2
    assert report["attentionRequired"] is True
    healthy = summarize([run(2), run(4), run(6)], NOW, 8, 3 * 3600)
    assert healthy["attentionRequired"] is False
    assert summarize([run(2)], NOW, 1, 3 * 3600)["attentionRequired"] is False
    assert summarize([run(4)], NOW, 1, 3 * 3600)["currentOverdue"] is True


def test_missing_invalid_and_truncated_history_are_not_reported_healthy() -> None:
    assert summarize([], NOW, 48, 3 * 3600)["attentionRequired"] is True
    assert summarize([run(1)] * RUN_LIMIT, NOW, 48, 3 * 3600)["historyPossiblyTruncated"] is True
    for invalid in (run(-1), {"createdAt": "2026-12-31T11:00:00"}, {"createdAt": "invalid"}, {}):
        with pytest.raises(ValueError):
            summarize([invalid], NOW, 48, 3 * 3600)
