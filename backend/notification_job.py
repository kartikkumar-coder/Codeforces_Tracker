"""Scheduled, retry-safe notification generation and weekly email delivery."""
from __future__ import annotations

import asyncio
import logging
import re
import time
from datetime import datetime, timezone

from backend.services import cf_api_service
from backend.services.auth_retention import prune_auth_limits
from backend.services.performance import PerformanceService
from backend.services.operational_metrics import scheduled_event
from backend.services.notification_email import email_configured, send_email
from backend.services.notification_retention import prune_notifications, report_support_retention
from backend.services.product_feedback import FeedbackService
from backend.services.first_session import FirstSessionService
from backend.services.practice_experiment import ExperimentService
from backend.services.practice_reminders import practice_reminder_key
from backend.services.notifications import (
    PREFERENCE_SELECT, NotificationPreferences, notification_service, now_seconds, preferences_from_row,
)
from backend.services.support_conversations import prune_support_conversations

logger = logging.getLogger(__name__)
SCAN_SIZE = 10
FEATURES = (
    ("workspace-motion-v1", "Workspace motion controls",
     "Explore animated backgrounds and motion settings in Appearance.", "/settings"),
)


async def _generate(user_id: str, prefs: NotificationPreferences, now: float) -> None:
    service = notification_service
    if prefs.new_features:
        for key, title, body, href in FEATURES:
            await service.create_feature_event(user_id, "feature:" + key, title, body, href)
    if prefs.practice_reminder:
        reminder_key = practice_reminder_key(now, prefs.time_zone, prefs.practice_hour, prefs.quiet_start, prefs.quiet_end)
        if reminder_key:
            await service.create_practice_reminder(user_id, reminder_key, now, prefs)
    if not prefs.handle:
        return
    date = datetime.fromtimestamp(now, timezone.utc)
    if prefs.rating_change:
        try:
            changes = await cf_api_service.get_user_rating_history(prefs.handle)
            for change in changes:
                if 0 <= now - change.ratingUpdateTimeSeconds <= 48 * 3600:
                    delta = change.newRating - change.oldRating
                    await service.create_activity_event(
                        user_id, f"rating:{prefs.handle.lower()}:{change.contestId}", "rating_change",
                        f"Rating {delta:+d} after {change.contestName}",
                        f"Your rating is now {change.newRating}.", "/contests", prefs,
                    )
        except Exception:
            logger.warning("Rating notification check failed", exc_info=True)
    week = date.strftime("%G-W%V")
    weekly_key = f"weekly:{prefs.handle.lower()}:{week}"
    weekly_due = prefs.weekly_summary and (date.weekday() > 0 or date.hour >= prefs.reminder_hour)
    if weekly_due and await service.event_exists(user_id, weekly_key):
        weekly_due = False
    streak_due = prefs.streak_reminder and date.hour >= prefs.reminder_hour
    if not (weekly_due or streak_due):
        return
    try:
        submissions = await cf_api_service.get_user_submissions(prefs.handle, count=1000)
    except Exception:
        logger.warning("Activity notification check failed", exc_info=True)
        return
    accepted = [item for item in submissions if item.verdict == "OK"]
    today_start = date.replace(hour=0, minute=0, second=0, microsecond=0).timestamp()
    if streak_due and any(today_start - 86400 <= s.creationTimeSeconds < today_start for s in accepted):
        if not any(today_start <= s.creationTimeSeconds <= now for s in accepted):
            await service.create_activity_event(
                user_id, "streak:" + date.date().isoformat(), "streak_reminder",
                "Keep your streak going", "Solve a problem today to continue your activity streak.",
                "/practice", prefs,
            )
    if weekly_due:
        recent = [s for s in submissions if now - 7 * 86400 <= s.creationTimeSeconds <= now]
        solved = {(s.contestId, s.problem["index"]) for s in recent
                  if s.verdict == "OK" and s.contestId is not None and s.contestId > 0
                  and isinstance(s.problem.get("index"), str) and re.fullmatch(r"[A-Z][0-9]{0,2}", s.problem["index"])}
        submission_label = "submission" if len(recent) == 1 else "submissions"
        problem_label = "problem" if len(solved) == 1 else "problems"
        await service.create_activity_event(
            user_id, weekly_key, "weekly_summary",
            "Your weekly activity summary",
            f"{len(recent)} {submission_label} and {len(solved)} distinct accepted {problem_label} "
            "in the last 7 days (up to 1,000 recent submissions).",
            "/practice#weekly-dashboard", prefs, email=prefs.weekly_email,
        )


async def _contest_reminders(now: float) -> None:
    """Contest announcements are shared, so fan out independently of the profile scan."""
    db = notification_service.database
    enabled = await db.fetch_one(
        "SELECT user_id FROM notification_preferences WHERE contest_reminder=1 AND handle<>'' LIMIT 1"
    )
    if not enabled:
        return
    try:
        for contest in await cf_api_service.get_contests(fresh=True):
            if contest.phase == "BEFORE" and 0 < contest.startTimeSeconds - now <= 3600:
                await notification_service.broadcast_contest(
                    contest.id, "Upcoming contest: " + contest.name,
                    "Starts at " + datetime.fromtimestamp(
                        contest.startTimeSeconds, timezone.utc
                    ).strftime("%H:%M UTC") + ".",
                )
    except Exception:
        logger.warning("Contest notification check failed", exc_info=True)


async def deliver_email() -> None:
    """Retry pending messages with bounded backoff and a stable provider key."""
    if not email_configured():
        return
    db = notification_service.database
    now = now_seconds()
    rows = await db.fetch_all(
        """SELECT n.id, n.title, n.body, n.email_attempts, u.email FROM notifications n
           JOIN users u ON u.id=n.user_id
           JOIN notification_preferences p ON p.user_id=n.user_id
           WHERE n.email_state='pending' AND n.next_attempt_at<=?
             AND p.weekly_email=1 AND p.email_verified_at IS NOT NULL
           ORDER BY n.created_at LIMIT 20""", (now,),
    )
    for row in rows:
        event_id = str(row["id"])
        attempts = int(str(row["email_attempts"])) + 1
        # Claim before sending so overlapping scheduled invocations cannot duplicate work.
        claim = await db.execute(
            """UPDATE notifications SET email_attempts=?, next_attempt_at=?
               WHERE id=? AND email_state='pending' AND email_attempts=? AND next_attempt_at<=?
                 AND EXISTS (SELECT 1 FROM notification_preferences p WHERE p.user_id=notifications.user_id
                   AND p.weekly_email=1 AND p.weekly_summary=1 AND p.email_verified_at IS NOT NULL)""",
            (attempts, now + 300, event_id, attempts - 1, now),
        )
        if not claim.rowcount:
            continue
        try:
            await send_email(str(row["email"]), str(row["title"]), str(row["body"]), "weekly/" + event_id)
        except Exception:
            logger.warning("Notification email delivery failed", exc_info=True)
            await db.execute(
                """UPDATE notifications SET email_state=?, next_attempt_at=?
                   WHERE id=? AND email_attempts=? AND email_state='pending'""",
                ("failed" if attempts >= 5 else "pending",
                 now + min(3600, 60 * 2 ** attempts), event_id, attempts),
            )
        else:
            await db.execute(
                "UPDATE notifications SET email_state='sent' WHERE id=? AND email_attempts=?",
                (event_id, attempts),
            )


async def run_notifications() -> None:
    """Run the job and record an aggregate outcome for operational monitoring."""
    started = time.monotonic()
    outcome = "error"
    try:
        await _run_notifications()
        outcome = "complete"
    finally:
        scheduled_event(outcome, round((time.monotonic() - started) * 1000))


async def _run_notifications() -> None:
    """Scan a bounded page each quarter hour, rotating fairly through accounts."""
    try:
        await PerformanceService(notification_service.database).prune(int(now_seconds()) // 86400)
    except Exception:
        logger.warning("Performance histogram retention cleanup failed")
    try:
        await prune_auth_limits(notification_service.database, int(now_seconds()))
    except Exception:
        logger.warning("Authentication throttle retention cleanup failed")
    try:
        feedback = FeedbackService(notification_service.database)
        feedback_now = int(now_seconds())
        await feedback.prune(feedback_now)
        await feedback.report_health(feedback_now)
    except Exception:
        # Retention failures must not stop notification delivery or log feedback.
        logger.warning("Product feedback cleanup or health reporting failed")
    try:
        await FirstSessionService(notification_service.database).prune(int(now_seconds()))
    except Exception:
        logger.warning("Practice measurement retention cleanup failed")
    try:
        await ExperimentService(notification_service.database).prune(int(now_seconds()))
    except Exception:
        logger.warning("Practice experiment retention cleanup failed")
    try:
        retention_now = int(now_seconds())
        removed = await prune_support_conversations(notification_service.database, retention_now)
        await report_support_retention(notification_service.database, retention_now, removed)
    except Exception:
        logger.warning("Support conversation retention cleanup failed")
    db = notification_service.database
    await db.execute("INSERT OR IGNORE INTO notification_scan(id, cursor) VALUES (1, '')")
    cursor_row = await db.fetch_one("SELECT cursor FROM notification_scan WHERE id=1")
    cursor = str(cursor_row["cursor"]) if cursor_row else ""
    rows = await db.fetch_all(
        PREFERENCE_SELECT + " WHERE p.user_id > ? ORDER BY p.user_id LIMIT ?", (cursor, SCAN_SIZE),
    )
    now = now_seconds()
    await _contest_reminders(now)
    for row in rows:
        try:
            await _generate(str(row["user_id"]), preferences_from_row(row), now)
        except Exception:
            logger.warning("Notification generation failed", exc_info=True)
    next_cursor = str(rows[-1]["user_id"]) if len(rows) == SCAN_SIZE else ""
    await db.execute("UPDATE notification_scan SET cursor=? WHERE id=1", (next_cursor,))
    await deliver_email()
    await prune_notifications(db, now)


async def local_notification_loop() -> None:
    """Run on quarter-hour boundaries in the native development server."""
    while True:
        await asyncio.sleep(900 - now_seconds() % 900)
        try:
            await run_notifications()
        except Exception:
            logger.exception("Local notification job failed")
