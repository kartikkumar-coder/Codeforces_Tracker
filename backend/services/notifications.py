"""Account notifications, preferences and a durable email outbox."""
from __future__ import annotations

import hashlib
import re
import secrets
import sys
import time
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from backend.services.account_data import account_data_service
from backend.services.practice_reminders import local_datetime
from backend.storage import Database, Row, Statement, row_as_int

Kind = Literal["contest_reminder", "rating_change", "streak_reminder", "weekly_summary", "practice_reminder", "new_features", "support_reply", "test"]
ActivityKind = Literal["rating_change", "streak_reminder", "weekly_summary"]
_ACTIVITY_FLAGS = {"rating_change": "rating_change", "streak_reminder": "streak_reminder",
                   "weekly_summary": "weekly_summary"}

SCHEMA = (
    """CREATE TABLE IF NOT EXISTS practice_reminder_preferences (
       user_id TEXT PRIMARY KEY REFERENCES notification_preferences(user_id) ON DELETE CASCADE,
       enabled INTEGER NOT NULL DEFAULT 0,
       time_zone TEXT NOT NULL DEFAULT 'UTC', reminder_hour INTEGER NOT NULL DEFAULT 18,
       quiet_start INTEGER NOT NULL DEFAULT 22,
       quiet_end INTEGER NOT NULL DEFAULT 8)""",
    """CREATE TABLE IF NOT EXISTS notification_preferences (
       user_id TEXT PRIMARY KEY, handle TEXT NOT NULL DEFAULT '',
       contest_reminder INTEGER NOT NULL DEFAULT 1, rating_change INTEGER NOT NULL DEFAULT 1,
       streak_reminder INTEGER NOT NULL DEFAULT 1, weekly_summary INTEGER NOT NULL DEFAULT 0,
       weekly_email INTEGER NOT NULL DEFAULT 0, new_features INTEGER NOT NULL DEFAULT 0,
       reminder_hour INTEGER NOT NULL DEFAULT 18, updated_at REAL NOT NULL,
       email_verified_at REAL, verification_hash TEXT, verification_expires REAL,
       verification_requested_at REAL)""",
    """CREATE TABLE IF NOT EXISTS notifications (
       id TEXT PRIMARY KEY, user_id TEXT NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL,
       body TEXT NOT NULL, href TEXT NOT NULL, created_at REAL NOT NULL, read_at REAL,
       email_state TEXT NOT NULL DEFAULT 'none', email_attempts INTEGER NOT NULL DEFAULT 0,
       next_attempt_at REAL NOT NULL DEFAULT 0)""",
    "CREATE INDEX IF NOT EXISTS idx_notifications_owner ON notifications(user_id, created_at DESC)",
    "CREATE INDEX IF NOT EXISTS idx_notifications_email ON notifications(email_state, next_attempt_at)",
    "CREATE INDEX IF NOT EXISTS idx_notifications_retention ON notifications(created_at, id)",
    "CREATE TABLE IF NOT EXISTS notification_scan (id INTEGER PRIMARY KEY, cursor TEXT NOT NULL DEFAULT '')",
)


def now_seconds() -> float:
    """Use the live Worker clock when running from a deployment snapshot."""
    if sys.platform == "emscripten":
        from js import Date  # type: ignore[import-not-found]

        return float(Date.now()) / 1000
    return time.time()


class NotificationPreferences(BaseModel):
    """The complete set of account notification settings."""

    model_config = ConfigDict(extra="forbid")
    handle: str = Field(default="", max_length=24)
    contest_reminder: bool = True
    rating_change: bool = True
    streak_reminder: bool = True
    weekly_summary: bool = False
    weekly_email: bool = False
    new_features: bool = False
    reminder_hour: int = Field(default=18, ge=0, le=23)
    practice_reminder: bool = False
    time_zone: str = Field(default="UTC", max_length=64)
    practice_hour: int = Field(default=18, ge=0, le=23)
    quiet_start: int = Field(default=22, ge=0, le=23)
    quiet_end: int = Field(default=8, ge=0, le=23)

    @field_validator("time_zone")
    @classmethod
    def validate_zone(cls, value: str) -> str:
        """Require a timezone supported by the scheduling runtime."""
        local_datetime(0, value)
        return value

    @field_validator("handle")
    @classmethod
    def validate_handle(cls, value: str) -> str:
        """Accept an empty handle or a Codeforces-style handle."""
        value = value.strip()
        if value and not re.fullmatch(r"[A-Za-z0-9_.-]{3,24}", value):
            raise ValueError("Enter a valid Codeforces handle.")
        return value


def preferences_from_row(row: Row | None) -> NotificationPreferences:
    """Decode stored SQLite booleans consistently on D1 and SQLite."""
    if row is None:
        return NotificationPreferences()
    return NotificationPreferences(
        handle=str(row["handle"]),
        contest_reminder=bool(row["contest_reminder"]),
        rating_change=bool(row["rating_change"]),
        streak_reminder=bool(row["streak_reminder"]),
        weekly_summary=bool(row["weekly_summary"]),
        weekly_email=bool(row["weekly_email"]),
        new_features=bool(row["new_features"]),
        reminder_hour=int(str(row["reminder_hour"])),
        practice_reminder=bool(row["practice_reminder"]),
        time_zone=str(row["time_zone"]),
        practice_hour=int(str(row["practice_hour"])),
        quiet_start=int(str(row["quiet_start"])),
        quiet_end=int(str(row["quiet_end"])),
    )


PREFERENCE_SELECT = """SELECT p.*, COALESCE(r.enabled, 0) AS practice_reminder,
    COALESCE(r.time_zone, 'UTC') AS time_zone, COALESCE(r.quiet_start, 22) AS quiet_start,
    COALESCE(r.quiet_end, 8) AS quiet_end, COALESCE(r.reminder_hour, 18) AS practice_hour
    FROM notification_preferences p
    LEFT JOIN practice_reminder_preferences r ON r.user_id=p.user_id"""


class NotificationService:
    """Store account-owned events using stable IDs for retry-safe generation."""

    def __init__(self, database: Database | None = None) -> None:
        self._database = database

    @property
    def database(self) -> Database:
        return self._database if self._database is not None else account_data_service.database

    async def init_db(self) -> None:
        if sys.platform != "emscripten":
            await self.database.init_schema(SCHEMA)

    async def preferences(self, user_id: str) -> NotificationPreferences:
        row = await self.database.fetch_one(
            PREFERENCE_SELECT + " WHERE p.user_id = ?", (user_id,)
        )
        return preferences_from_row(row)

    async def save_preferences(self, user_id: str, prefs: NotificationPreferences) -> None:
        await self.database.batch((Statement(
            """UPDATE notifications SET email_state='cancelled' WHERE user_id=? AND email_state='pending'
               AND (?=0 OR EXISTS (SELECT 1 FROM notification_preferences p
                 WHERE p.user_id=? AND lower(p.handle)<>lower(?)))""",
            (user_id, int(prefs.weekly_email), user_id, prefs.handle),
        ), Statement(
            """INSERT INTO notification_preferences
               (user_id, handle, contest_reminder, rating_change, streak_reminder,
                weekly_summary, weekly_email, new_features, reminder_hour, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(user_id) DO UPDATE SET handle=excluded.handle,
               contest_reminder=excluded.contest_reminder, rating_change=excluded.rating_change,
               streak_reminder=excluded.streak_reminder, weekly_summary=excluded.weekly_summary,
               weekly_email=excluded.weekly_email, new_features=excluded.new_features,
               reminder_hour=excluded.reminder_hour, updated_at=excluded.updated_at""",
            (user_id, prefs.handle, int(prefs.contest_reminder), int(prefs.rating_change),
             int(prefs.streak_reminder), int(prefs.weekly_summary), int(prefs.weekly_email),
             int(prefs.new_features), prefs.reminder_hour, now_seconds()),
        ), Statement(
            """INSERT INTO practice_reminder_preferences
               (user_id, enabled, time_zone, reminder_hour, quiet_start, quiet_end)
               VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET enabled=excluded.enabled,
               time_zone=excluded.time_zone, reminder_hour=excluded.reminder_hour,
               quiet_start=excluded.quiet_start, quiet_end=excluded.quiet_end""",
            (user_id, int(prefs.practice_reminder), prefs.time_zone, prefs.practice_hour,
             prefs.quiet_start, prefs.quiet_end),
        )))

    async def create_activity_event(
        self, user_id: str, key: str, kind: ActivityKind, title: str, body: str, href: str,
        prefs: NotificationPreferences, *, email: bool = False,
    ) -> None:
        """Insert only if the settings used to fetch activity are still current."""
        flag = _ACTIVITY_FLAGS[kind]
        hour = prefs.reminder_hour if kind in ("streak_reminder", "weekly_summary") else None
        event_id = hashlib.sha256(f"{user_id}:{key}".encode()).hexdigest()
        await self.database.execute(
            f"""INSERT OR IGNORE INTO notifications (id, user_id, kind, title, body, href, created_at, email_state)
               SELECT ?, user_id, ?, ?, ?, ?, ?,
                 CASE WHEN ?=1 AND weekly_email=1 AND email_verified_at IS NOT NULL THEN 'pending' ELSE 'none' END
               FROM notification_preferences WHERE user_id=? AND lower(handle)=lower(?) AND {flag}=1
                 AND (? IS NULL OR reminder_hour=?)""",
            (event_id, kind, title, body, href, now_seconds(), int(email), user_id, prefs.handle, hour, hour),
        )

    async def email_verified(self, user_id: str) -> bool:
        row = await self.database.fetch_one(
            "SELECT email_verified_at FROM notification_preferences WHERE user_id = ?", (user_id,)
        )
        return row is not None and row["email_verified_at"] is not None

    async def create_event(
        self, user_id: str, key: str, kind: Kind, title: str, body: str, href: str,
        *, email: bool = False,
    ) -> None:
        event_id = hashlib.sha256(f"{user_id}:{key}".encode()).hexdigest()
        await self.database.execute(
            """INSERT OR IGNORE INTO notifications
               (id, user_id, kind, title, body, href, created_at, email_state)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
            (event_id, user_id, kind, title, body, href, now_seconds(), "pending" if email else "none"),
        )

    async def create_feature_event(self, user_id: str, key: str, title: str, body: str, href: str) -> None:
        """Insert an announcement only while the account still wants announcements."""
        event_id = hashlib.sha256(f"{user_id}:{key}".encode()).hexdigest()
        await self.database.execute(
            """INSERT OR IGNORE INTO notifications (id, user_id, kind, title, body, href, created_at)
               SELECT ?, user_id, 'new_features', ?, ?, ?, ? FROM notification_preferences
               WHERE user_id=? AND new_features=1""",
            (event_id, title, body, href, now_seconds(), user_id),
        )

    async def inbox(self, user_id: str, offset: int = 0, limit: int = 100) -> list[dict[str, object]]:
        rows = await self.database.fetch_all(
            """SELECT id, kind, title, body, href, created_at, read_at FROM notifications
               WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?""", (user_id, limit, offset),
        )
        return [{key: row[key] for key in (
            "id", "kind", "title", "body", "href", "created_at", "read_at"
        )} for row in rows]

    async def unread_count(self, user_id: str) -> int:
        row = await self.database.fetch_one(
            "SELECT COUNT(*) AS count FROM notifications WHERE user_id=? AND read_at IS NULL", (user_id,)
        )
        return row_as_int(row, "count")

    async def broadcast_contest(self, contest_id: int, title: str, body: str) -> None:
        """Create one reminder per opted-in account in a single database statement."""
        await self.database.execute(
            """INSERT OR IGNORE INTO notifications (id, user_id, kind, title, body, href, created_at)
               SELECT user_id || ':contest:' || ?, user_id, 'contest_reminder', ?, ?, '/contests', ?
               FROM notification_preferences WHERE contest_reminder=1 AND handle<>''""",
            (contest_id, title, body, now_seconds()),
        )

    async def event_exists(self, user_id: str, key: str) -> bool:
        event_id = hashlib.sha256(f"{user_id}:{key}".encode()).hexdigest()
        return await self.database.fetch_one(
            "SELECT id FROM notifications WHERE id=? AND user_id=?", (event_id, user_id),
        ) is not None

    async def create_practice_reminder(self, user_id: str, key: str, now: float, prefs: NotificationPreferences) -> None:
        """Check current consent and schedule atomically with retry deduplication."""
        event_id = hashlib.sha256(f"{user_id}:{key}".encode()).hexdigest()
        await self.database.execute(
            """INSERT OR IGNORE INTO notifications (id, user_id, kind, title, body, href, created_at)
               SELECT ?, ?, 'practice_reminder', 'Plan your practice week',
               'Review your weekly goal, due reviews and contest plans.', '/practice#weekly-dashboard', ?
               WHERE EXISTS (SELECT 1 FROM practice_reminder_preferences WHERE user_id=? AND enabled=1
                   AND time_zone=? AND reminder_hour=? AND quiet_start=? AND quiet_end=?)
               AND NOT EXISTS (SELECT 1 FROM notifications
                   WHERE user_id=? AND kind='practice_reminder' AND created_at>?)""",
            (event_id, user_id, now, user_id, prefs.time_zone, prefs.practice_hour,
             prefs.quiet_start, prefs.quiet_end, user_id, now - 6 * 86400),
        )

    async def mark_read(self, user_id: str, event_id: str | None = None) -> None:
        sql = "UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL"
        params: tuple[str | float, ...] = (now_seconds(), user_id)
        if event_id is not None:
            sql += " AND id = ?"
            params += (event_id,)
        await self.database.execute(sql, params)

    async def request_verification(self, user_id: str) -> str | None:
        await self.database.execute(
            """INSERT OR IGNORE INTO notification_preferences (user_id, updated_at)
               VALUES (?, ?)""", (user_id, now_seconds()),
        )
        token = secrets.token_urlsafe(32)
        digest = hashlib.sha256(token.encode()).hexdigest()
        now = now_seconds()
        result = await self.database.execute(
            """UPDATE notification_preferences SET verification_hash=?, verification_expires=?,
               verification_requested_at=? WHERE user_id=? AND email_verified_at IS NULL
               AND (verification_requested_at IS NULL OR verification_requested_at <= ?)""",
            (digest, now + 3600, now, user_id, now - 3600),
        )
        return token if result.rowcount else None

    async def verify_email(self, user_id: str, token: str) -> bool:
        digest = hashlib.sha256(token.encode()).hexdigest()
        now = now_seconds()
        result = await self.database.execute(
            """UPDATE notification_preferences SET email_verified_at=?, verification_hash=NULL,
               verification_expires=NULL WHERE user_id=? AND verification_hash=? AND verification_expires>?""",
            (now, user_id, digest, now),
        )
        return result.rowcount > 0

    async def cancel_verification(self, user_id: str) -> None:
        await self.database.execute(
            """UPDATE notification_preferences SET verification_hash=NULL, verification_expires=NULL,
               verification_requested_at=NULL WHERE user_id=?""", (user_id,),
        )

    async def email_failures(self, user_id: str) -> int:
        row = await self.database.fetch_one(
            "SELECT COUNT(*) AS count FROM notifications WHERE user_id=? AND email_state='failed'",
            (user_id,),
        )
        return row_as_int(row, "count")

    async def retry_email(self, user_id: str) -> None:
        await self.database.execute(
            """UPDATE notifications SET email_state='pending', email_attempts=0, next_attempt_at=0
               WHERE user_id=? AND email_state='failed'""", (user_id,),
        )


notification_service = NotificationService()
