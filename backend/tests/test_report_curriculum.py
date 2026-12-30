"""Topic-specific report stages and calendar parity using fictional snapshots."""
from typing import get_args

from backend.services.practice_report import practice_calendar, practice_report, report_preview
from backend.services.report_curriculum import EXERCISES, GUIDED_ANSWERS
from backend.services.training_sync import Topic

NOW = 1_800_000_000_000


def snapshot(topic: str, events: list[dict] | None = None, unresolved: bool = False) -> dict:
    journal = [{"id": "entry", "topicId": topic, "category": "Approach", "note": "private fixture note",
                "resolved": False, "createdAt": NOW - 1000, "updatedAt": NOW - 1000}] if unresolved else []
    return {"version": 1, "target": None, "adaptive": False,
            "goal": {"kind": "topic", "topicId": topic, "rating": None, "weeklyMinutes": 120, "updatedAt": NOW},
            "training": {"version": 1, "minutes": 60, "cards": [], "dismissed": [], "journal": journal,
                         "plan": None, "reviewHistory": {"since": NOW - 10000, "events": events or []}}}


def review(topic: str, key: str, grade: str, age: int) -> dict:
    return {"key": key, "topicId": topic, "dueAt": NOW - age - 1, "reviewedAt": NOW - age, "grade": grade}


def test_every_curriculum_topic_has_distinct_original_stages_and_checks() -> None:
    assert set(EXERCISES) == set(GUIDED_ANSWERS) == set(get_args(Topic))
    for topic, exercise in EXERCISES.items():
        assert len(set(exercise[1:4])) == 3
        state = snapshot(topic)
        report = practice_report("Example", state, 1, NOW)
        calendar = practice_calendar("Example", state, 1, NOW, "private-account").replace("\r\n ", "")
        calendar = calendar.replace("\\,", ",").replace("\\;", ";")
        for text in (exercise.focus, exercise.guided, exercise.independent, exercise.transfer, exercise.check):
            assert text in report and text in calendar
        assert "Guided —" in report and "Independent —" in report and "Transfer —" in report
        assert GUIDED_ANSWERS[topic] in report and GUIDED_ANSWERS[topic] not in calendar
        assert "Use fresh inputs" in report
        assert "private-account" not in calendar


def test_stage_uses_distinct_recent_self_ratings_and_respects_unresolved_errors() -> None:
    topic = "graphs"
    events = [review(topic, "1/A", "good", 1000), review(topic, "2/A", "easy", 2000)]
    report = practice_report("Example", snapshot(topic, events), 1, NOW)
    assert "Independent — " + EXERCISES[topic].independent in report
    assert "do not certify mastery" in report
    same_problem = [review(topic, "1/A", "good", 1000), review(topic, "1/A", "easy", 2000)]
    assert "Guided — " + EXERCISES[topic].guided in practice_report("Example", snapshot(topic, same_problem), 1, NOW)
    changed = [review(topic, "1/A", "again", 500), *events]
    assert "Guided — " + EXERCISES[topic].guided in practice_report("Example", snapshot(topic, changed), 1, NOW)
    report = practice_report("Example", snapshot(topic, events, unresolved=True), 1, NOW)
    assert "Guided — " + EXERCISES[topic].guided in report
    assert "private fixture note" not in report


def test_future_and_old_reviews_do_not_advance_a_stage() -> None:
    topic = "graphs"
    events = [review(topic, "1/A", "good", -1), review(topic, "2/A", "easy", 29 * 86400000)]
    assert "Guided — " + EXERCISES[topic].guided in practice_report("Example", snapshot(topic, events), 1, NOW)


def test_preview_matches_first_report_week_without_private_evidence() -> None:
    for topic in get_args(Topic):
        state = snapshot(topic, [review(topic, "981234/A", "good", 1000),
                                 review(topic, "981235/B", "easy", 2000)], unresolved=True)
        preview = report_preview(state, NOW)
        week = preview["firstWeek"]
        assert preview["eligible"] and week is not None
        assert week["topicId"] == topic and week["stage"] == "Guided"
        assert week["study"] + week["review"] + week["practice"] == 120
        report = practice_report("Example", state, 1, NOW)
        first_section = report.split("### Week 1", 1)[1].split("### Week 2", 1)[0]
        for text in (week["focus"], week["exercise"], week["check"], week["reason"]):
            assert text in first_section
        assert "private fixture note" not in str(preview)
        assert "981234/A" not in str(preview)
        assert "981235/B" not in str(preview)


def test_preview_empty_and_ready_stages() -> None:
    empty = snapshot("graphs")
    empty["goal"] = None
    assert report_preview(empty, NOW)["firstWeek"] is None
    assert report_preview(empty, NOW)["eligible"] is False
    events = [review("graphs", "1/A", "good", 1000), review("graphs", "2/A", "easy", 2000)]
    week = report_preview(snapshot("graphs", events), NOW)["firstWeek"]
    assert week is not None and week["stage"] == "Independent"
    assert week["exercise"] == EXERCISES["graphs"].independent
