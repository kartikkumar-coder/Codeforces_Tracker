"""Generate a private, text-only study report from a validated synced snapshot."""
from __future__ import annotations

from collections import Counter
from datetime import datetime, timezone

from backend.services.training_sync import TrainingDocument

_CATEGORY_ACTION = {
    "Understanding": "Restate the input, output and constraints in your own words.",
    "Approach": "Compare a simple solution with the intended approach and state the invariant.",
    "Complexity": "Estimate worst-case time and memory using the largest allowed input.",
    "Implementation": "Trace the implementation on a small example before submitting.",
    "Edge case": "Construct the smallest, largest and boundary cases before coding.",
    "Other": "Describe the first point where your solution diverged from the expected result.",
}
_WEEK_CHECKS = (
    "Explain the approach and its invariant without looking at the worked example.",
    "Solve a related problem independently and write down the complexity.",
    "Try a timed problem, then review the first decision that cost you time.",
    "Revisit a missed problem without notes and compare your new explanation.",
)


def practice_report(handle: str, state: dict, revision: int, now_ms: int) -> str:
    """Summarize the learner's own evidence without exposing journal notes."""
    document = TrainingDocument.model_validate(state)
    training = document.training
    history = training.reviewHistory
    cutoff = now_ms - 28 * 86_400_000
    reviews = [event for event in (history.events if history else [])
               if cutoff <= event.reviewedAt <= now_ms]
    due = [card for card in training.cards if card.pausedAt is None and card.dueAt <= now_ms]
    due.sort(key=lambda card: (card.dueAt, card.problem.contestId, card.problem.index))
    open_errors = Counter(entry.topicId for entry in training.journal if not entry.resolved)
    categories = Counter(entry.category for entry in training.journal if not entry.resolved)
    due_topics = Counter(card.topicId for card in due)
    recent_topics = Counter(event.topicId for event in reviews)
    topics = sorted(set(open_errors) | set(due_topics) | set(recent_topics),
                    key=lambda topic: (-open_errors[topic], -due_topics[topic], recent_topics[topic], topic))
    if document.goal and document.goal.kind == "topic" and document.goal.topicId:
        target = document.goal.topicId
        topics = [target, *(topic for topic in topics if topic != target)]
    goal = document.goal
    budget = goal.weeklyMinutes if goal else training.minutes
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
                         f"{open_errors[topic]} unresolved journal entries, "
                         f"{due_topics[topic]} due reviews, {recent_topics[topic]} recent reviews.")
    else:
        lines.append("No topic evidence is available yet. Choose a foundation topic and record your first review.")
    lines.extend(["", "## Next session", ""])
    if due:
        card = due[0]
        problem = card.problem
        lines.append(f"1. Recall the approach for [{problem.contestId}{problem.index}]"
                     f"(https://codeforces.com/contest/{problem.contestId}/problem/{problem.index}) "
                     "without opening the editorial. Then check and rate your recall.")
    else:
        lines.append("1. Pick one foundation problem and explain the approach before reading its editorial.")
    if topics:
        lines.append(f"2. Study one worked example in {topics[0].replace('-', ' ')}, then solve a related problem.")
    else:
        lines.append("2. Study a worked example, then solve a related problem.")
    lines.append("3. Record the edge case or mistake you would check next time and schedule a review.")
    if due:
        lines.extend(["", "## First due reviews", ""])
        for card in due[:10]:
            problem = card.problem
            lines.append(f"- [{problem.contestId}{problem.index}]"
                         f"(https://codeforces.com/contest/{problem.contestId}/problem/{problem.index})"
                         f" — {card.topicId.replace('-', ' ')}")
    # Each week allocates the same explicit budget. Without a weekly goal,
    # suggest one session at the learner's saved session length.
    study = max(5, (budget // 25) * 5)
    review = study
    practice = budget - study - review
    focus = topics or ["implementation"]
    lines.extend(["", "## Four-week study plan", "",
                  f"Suggested weekly time is {budget} minutes"
                  + (" from your goal." if goal else " using one saved session as a starting budget."),
                  "Adjust the schedule when your available time changes.", ""])
    for week, check in enumerate(_WEEK_CHECKS, 1):
        topic = focus[(week - 1) % len(focus)].replace("-", " ")
        lines.extend([
            f"### Week {week} — {topic}", "",
            f"- Study ({study} min) — Work through one example and explain why it works.",
            f"- Review ({review} min) — Recall a previous approach before opening its explanation.",
            f"- Practice ({practice} min) — Solve a related {topic} problem. {check}",
            "- If stuck, record the first mistake and revisit the approach in your next session.", "",
        ])
    if categories:
        lines.extend(["## Mistake checks", ""])
        for category, count in sorted(categories.items(), key=lambda item: (-item[1], item[0])):
            lines.append(f"- {category} ({count}) — {_CATEGORY_ACTION[category]}")
        lines.append("")
    lines.extend(["", "This report is a study aid based on synced records. It does not predict ratings or earnings.", ""])
    return "\n".join(lines)
