"""Generate a private, text-only study report from a validated synced snapshot."""
from __future__ import annotations

import hashlib
import re
from collections import Counter
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import TypedDict

from backend.services.report_curriculum import EXERCISES, GUIDED_ANSWERS
from backend.services.training_sync import Card, ReviewEvent, TrainingDocument

_CATEGORY_ACTION = {
    "Understanding": "Restate the input, output and constraints in your own words.",
    "Approach": "Compare a simple solution with the intended approach and state the invariant.",
    "Complexity": "Estimate worst-case time and memory using the largest allowed input.",
    "Implementation": "Trace the implementation on a small example before submitting.",
    "Edge case": "Construct the smallest, largest and boundary cases before coding.",
    "Other": "Describe the first point where your solution diverged from the expected result.",
}


def _counted(count: int, singular: str, plural: str | None = None) -> str:
    return f"{count} {singular if count == 1 else plural or singular + 's'}"

@dataclass(frozen=True)
class ReportWeek:
    topic: str
    study: int
    review: int
    practice: int
    review_card: Card | None
    focus: str
    exercise: str
    check: str
    stage: str
    reason: str
    answer: str | None


@dataclass(frozen=True)
class ReportEvidence:
    reviews: list[ReviewEvent]
    due: list[Card]
    open_errors: Counter[str]
    categories: Counter[str]
    topics: list[str]
    budget: int


class WeekPreview(TypedDict):
    topicId: str
    stage: str
    focus: str
    exercise: str
    check: str
    reason: str
    study: int
    review: int
    practice: int


class ReportPreview(TypedDict):
    eligible: bool
    topics: int
    focusTopics: list[str]
    dueReviews: int
    recentReviews: int
    unresolvedEntries: int
    firstWeek: WeekPreview | None


def _evidence(document: TrainingDocument, now_ms: int) -> ReportEvidence:
    training = document.training
    history = training.reviewHistory
    reviews = [event for event in (history.events if history else [])
               if now_ms - 28 * 86_400_000 <= event.reviewedAt <= now_ms]
    due = sorted((card for card in training.cards if card.pausedAt is None and card.dueAt <= now_ms),
                 key=lambda card: (card.dueAt, card.problem.contestId, card.problem.index))
    open_errors: Counter[str] = Counter(entry.topicId for entry in training.journal if not entry.resolved)
    categories: Counter[str] = Counter(entry.category for entry in training.journal if not entry.resolved)
    due_topics: Counter[str] = Counter(card.topicId for card in due)
    recent_topics: Counter[str] = Counter(event.topicId for event in reviews)
    topics: list[str] = sorted(set(open_errors) | set(due_topics) | set(recent_topics),
                    key=lambda topic: (-open_errors[topic], -due_topics[topic], recent_topics[topic], topic))
    if document.goal and document.goal.kind == "topic" and document.goal.topicId:
        target = document.goal.topicId
        topics = [target, *(topic for topic in topics if topic != target)]
    return ReportEvidence(reviews, due, open_errors, categories, topics,
                          document.goal.weeklyMinutes if document.goal else training.minutes)


def report_preview(state: dict, now_ms: int) -> ReportPreview:
    """Preview the first suggested week without exposing private notes or problem IDs."""
    evidence = _evidence(TrainingDocument.model_validate(state), now_ms)
    week = _weeks(evidence)[0] if evidence.topics else None
    first: WeekPreview | None = None if week is None else {
        "topicId": week.topic, "stage": week.stage, "focus": week.focus, "exercise": week.exercise,
        "check": week.check, "reason": week.reason, "study": week.study, "review": week.review,
        "practice": week.practice,
    }
    return {"eligible": bool(evidence.topics), "topics": len(evidence.topics), "focusTopics": evidence.topics[:3],
            "dueReviews": len(evidence.due), "recentReviews": len(evidence.reviews),
            "unresolvedEntries": sum(evidence.open_errors.values()), "firstWeek": first}


def _weeks(evidence: ReportEvidence) -> list[ReportWeek]:
    """Plan conditional practice stages using distinct recent self-rated reviews."""
    topics, due, budget = evidence.topics, evidence.due, evidence.budget
    study = max(5, (budget // 25) * 5)
    review = study
    practice = budget - study - review
    focus = topics or ["implementation"]
    assigned: Counter[str] = Counter()
    occurrences: Counter[str] = Counter()
    weeks = []
    for week in range(4):
        topic = focus[week % len(focus)]
        cards = [card for card in due if card.topicId == topic]
        index = assigned[topic]
        card = cards[index] if index < len(cards) else None
        if card:
            assigned[topic] += 1
        recent = sorted((event for event in evidence.reviews if event.topicId == topic),
                        key=lambda event: (event.reviewedAt, event.dueAt, event.key), reverse=True)
        latest: dict[str, str] = {}
        for event in recent:
            latest.setdefault(event.key, event.grade)
        ready = not evidence.open_errors[topic] and len(latest) >= 2 and all(
            grade in ("good", "easy") for grade in list(latest.values())[:2])
        step = int(ready) + occurrences[topic]
        exercise = EXERCISES[topic]
        task = (exercise.guided, exercise.independent, exercise.transfer)[min(step, 2)]
        if step > 2:
            task = "Use fresh inputs or a new example. " + task
        stage = ("Guided", "Independent", "Transfer")[min(step, 2)]
        reason = ("Follow-on suggestion. Repeat the earlier stage if its check is difficult." if occurrences[topic]
                  else f"{_counted(len(latest), 'distinct recent review')}, "
                       f"{_counted(evidence.open_errors[topic], 'unresolved entry', 'unresolved entries')}. "
                       "Independent work is suggested after two distinct recent Good or Easy self-ratings "
                       "with no unresolved entry for this topic.")
        answer = GUIDED_ANSWERS[topic] if step == 0 else None
        weeks.append(ReportWeek(topic, study, review, practice, card, exercise.focus, task, exercise.check, stage,
                                reason, answer))
        occurrences[topic] += 1
    return weeks


def _calendar_text(value: str) -> str:
    return value.replace("\\", "\\\\").replace("\n", "\\n").replace(";", "\\;").replace(",", "\\,")


def _fold_calendar_line(value: str) -> str:
    """Fold at UTF-8 character boundaries, following RFC 5545's 75-octet guidance."""
    lines: list[str] = []
    line = ""
    for char in value:
        if len((line + char).encode("utf-8")) > 75:
            lines.append(line)
            line = " "
        line += char
    lines.append(line)
    return "\r\n".join(lines)


def practice_calendar(handle: str, state: dict, revision: int, now_ms: int, account_id: str) -> str:
    """Export four all-day planning reminders without journal text or account details."""
    document = TrainingDocument.model_validate(state)
    evidence = _evidence(document, now_ms)
    now = datetime.fromtimestamp(now_ms / 1000, timezone.utc)
    lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//CF Tracker//Practice plan//EN", "CALSCALE:GREGORIAN"]
    for number, week in enumerate(_weeks(evidence), 1):
        day = now.date() + timedelta(days=7 * (number - 1))
        uid = hashlib.sha256(f"practice:{account_id}:{handle.lower()}:{revision}:{now.date()}:{number}".encode()).hexdigest()
        review = "Recall a previous approach before opening its explanation."
        if week.review_card:
            review = f"Open your due {week.topic.replace('-', ' ')} reviews in Practice and recall the approach first."
        topic = week.topic.replace("-", " ")
        description = (f"Study ({week.study} min): Review {week.focus}.\n"
                       f"Review ({week.review} min): {review}\n"
                       f"Practice ({week.practice} min): {week.stage} — {week.exercise}\n"
                       f"Check: {week.check} Repeat an earlier stage if the check is difficult.")
        lines.extend(["BEGIN:VEVENT", f"UID:{uid}@cf-tracker", f"DTSTAMP:{now:%Y%m%dT%H%M%SZ}",
                      f"DTSTART;VALUE=DATE:{day:%Y%m%d}", f"DTEND;VALUE=DATE:{day + timedelta(days=1):%Y%m%d}",
                      "SUMMARY:" + _calendar_text(f"Practice week {number} - {topic}"),
                      "DESCRIPTION:" + _calendar_text(description), "END:VEVENT"])
    lines.append("END:VCALENDAR")
    return "\r\n".join(_fold_calendar_line(line) for line in lines) + "\r\n"


def practice_report(handle: str, state: dict, revision: int, now_ms: int,
                    public_origin: str | None = None) -> str:
    """Summarize the learner's own evidence without exposing journal notes."""
    document = TrainingDocument.model_validate(state)
    # Only include links that can be safely embedded in Markdown.
    origin = public_origin if public_origin and re.fullmatch(r"https://[A-Za-z0-9.-]+(?::443)?", public_origin) else None
    evidence = _evidence(document, now_ms)
    reviews, due, open_errors = evidence.reviews, evidence.due, evidence.open_errors
    categories, topics, budget = evidence.categories, evidence.topics, evidence.budget
    due_topics: Counter[str] = Counter(card.topicId for card in due)
    recent_topics: Counter[str] = Counter(event.topicId for event in reviews)
    goal = document.goal
    if goal and goal.kind == "rating":
        goal_text = f"Reach rating {goal.rating}"
    elif goal and goal.topicId:
        goal_text = f"Study {goal.topicId.replace('-', ' ')}"
    else:
        goal_text = "No explicit goal saved"
    date = datetime.fromtimestamp(now_ms / 1000, timezone.utc).date().isoformat()
    recalled = sum(event.grade in ("good", "easy") for event in reviews)
    rate = f"{100 * recalled / len(reviews):.0f}%" if reviews else "No recent reviews"
    lines = [
        f"# Practice report for {handle}", "",
        f"Generated {date} UTC from synced revision {revision}.", "",
        "## Your starting point", "",
        f"- Goal: {goal_text}.",
        f"- Available study time: {budget} minutes {'per week' if goal else 'per session'}.",
        f"- Reviews in the last 28 days: {len(reviews)}.",
        f"- Good or Easy self-ratings: {rate}.",
        f"- Reviews currently due: {len(due)}.",
        f"- Unresolved journal entries: {sum(open_errors.values())}.", "",
        "Review ratings are self-reported. They do not establish Codeforces acceptance.", "",
        "## Suggested study order", "",
    ]
    if topics:
        for index, topic in enumerate(topics[:5], 1):
            lines.append(f"{index}. {topic.replace('-', ' ').title()} — "
                         f"{_counted(open_errors[topic], 'unresolved journal entry', 'unresolved journal entries')}, "
                         f"{_counted(due_topics[topic], 'due review')}, "
                         f"{_counted(recent_topics[topic], 'recent review')}.")
    else:
        lines.append("No topic evidence is available yet. Choose a foundation topic and record your first review.")
    lines.extend(["", "The order prioritizes a saved topic goal, unresolved journal entries and due reviews, then lower recent review counts."])
    lines.extend(["", "## Next session", ""])
    if due:
        card = due[0]
        lines.append(f"1. Open the due {card.topicId.replace('-', ' ')} review in Practice. "
                     "Recall the approach first, then check and rate your recall.")
    else:
        lines.append("1. Pick one foundation problem and explain the approach before reading its editorial.")
    if topics:
        lines.append(f"2. Study one worked example in {topics[0].replace('-', ' ')}, then solve a related problem.")
    else:
        lines.append("2. Study a worked example, then solve a related problem.")
    lines.append("3. Record the edge case or mistake you would check next time and schedule a review.")
    if due:
        lines.extend(["", "## Due reviews by topic", ""])
        for topic, count in due_topics.most_common(10):
            lines.append(f"- {topic.replace('-', ' ')} — {_counted(count, 'due review')}")
    # Each week allocates the same explicit budget. Without a weekly goal,
    # suggest one session at the learner's saved session length.
    lines.extend(["", "## Four-week study plan", "",
                  f"Suggested weekly time is {budget} minutes"
                  + (" from your goal." if goal else " using one saved session as a starting budget."),
                  "Adjust the schedule when your available time changes.", ""])
    for week, plan in enumerate(_weeks(evidence), 1):
        topic_id = plan.topic
        topic_label = topic_id.replace("-", " ")
        lesson = f"[{topic_label}]({origin}/topics/{topic_id}/)" if origin else topic_label
        review_task = "Recall a previous approach before opening its explanation."
        if plan.review_card:
            review_task = f"Open a due {topic_label} review in Practice and recall the approach first."
        lines.extend([
            f"### Week {week} — {topic_label}", "",
            f"- Study ({plan.study} min) — Work through the {lesson} lesson, focusing on {plan.focus}.",
            f"- Review ({plan.review} min) — {review_task}",
            f"- Practice ({plan.practice} min) — {plan.stage} — {plan.exercise}",
            f"- Check — {plan.check}",
            f"- Why this stage — {plan.reason}",
            *([f"- Guided answer, after attempting — {plan.answer}"] if plan.answer else []),
            "- Advance only if you can explain the check without notes. Otherwise repeat the earlier stage.",
            "- If stuck, record the first mistake and revisit the approach in your next session.", "",
        ])
    lines.extend(["Stage suggestions use up to two distinct recent self-rated reviews and unresolved entries.",
                  "They do not certify mastery. Each week is a suggestion that you can adjust.", ""])
    if categories:
        lines.extend(["## Mistake checks", ""])
        for category, count in sorted(categories.items(), key=lambda item: (-item[1], item[0])):
            lines.append(f"- {category} ({count}) — {_CATEGORY_ACTION[category]}")
        lines.append("")
    lines.extend(["", "This report is a study aid based on synced records. It does not predict ratings or earnings.", ""])
    return "\n".join(lines)
