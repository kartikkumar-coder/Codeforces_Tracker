"""Bounded, reauthenticated export of account-owned application data."""
from __future__ import annotations

import json
from typing import Any

from backend.security.password_hash import verify_password
from backend.services.auth import AuthService
from backend.services.notifications import now_seconds

MAX_ROWS = 500
MAX_BYTES = 4 * 1024 * 1024

# Explicit projections keep credentials, tokens, provider checkout URLs and other
# people's account data out of the export. Every query is scoped to the owner.
EXPORT_QUERIES = {
    "sessions": ("created_at, expires_at", "sessions", "user_id=?", "created_at, id"),
    "saved_handles": ("handle, created_at", "saved_handles", "user_id=?", "handle_key"),
    "appearance": ("theme, color_scheme, atmosphere, motion, updated_at", "user_preferences", "user_id=?", "user_id"),
    "friends": ("friend_handle, created_at", "friends", "user_id=?", "friend_handle_key"),
    "practice_queue": ("handle_key, contest_id, problem_index, name, solved, saved_at, solved_at", "practice_queue", "user_id=?", "handle_key, contest_id, problem_index"),
    "practice_activity": ("handle_key, contest_id, problem_index, kind, occurred_at", "practice_activity", "user_id=?", "handle_key, contest_id, problem_index, kind"),
    "training": ("handle_key, revision, state_json", "training_sync", "user_id=?", "handle_key"),
    "notification_preferences": ("handle, contest_reminder, rating_change, streak_reminder, weekly_summary, weekly_email, new_features, reminder_hour, email_verified_at, updated_at", "notification_preferences", "user_id=?", "user_id"),
    "practice_reminders": ("enabled, time_zone, reminder_hour, quiet_start, quiet_end", "practice_reminder_preferences", "user_id=?", "user_id"),
    "notifications": ("kind, title, body, href, created_at, read_at", "notifications", "user_id=?", "created_at, id"),
    "support_conversations": ("id, category, subject, status, created_at, updated_at", "support_conversations", "user_id=?", "created_at, id"),
    "support_messages": ("conversation_id, author, message, position, created_at", "support_messages", "conversation_id IN (SELECT id FROM support_conversations WHERE user_id=?)", "conversation_id, position"),
    "checkouts": ("created_at, expires_at, amount, live, state", "billing_checkouts", "user_id=?", "created_at, token"),
    "purchases": ("amount, live", "billing_purchases", "user_id=?", "payment_intent, live"),
    "study_invitations": ("topic_id, owner_friend_key AS friend_key, owner_target AS target, owner_completed AS completed, owner_goal_updated_at AS goal_updated_at, created_at, invite_expires", "study_challenges", "owner_id=?", "created_at, id"),
    "shared_study_goals": ("topic_id, peer_friend_key AS friend_key, peer_target AS target, peer_completed AS completed, peer_goal_updated_at AS goal_updated_at, created_at", "study_challenges", "peer_id=?", "created_at, id"),
}


class ExportError(Exception):
    """An export cannot safely be returned."""


class ExportTooLarge(ExportError):
    """The account exceeds the bounded download size."""


class ExportAuthenticationError(ExportError):
    """The password or session is no longer valid."""


async def export_account(auth: AuthService, user_id: str, session_id: str, password: str) -> dict[str, Any]:
    db = auth.database
    account = await db.fetch_one("SELECT id, email, created_at, last_login_at, password_hash FROM users WHERE id=?", (user_id,))
    if account is None or not isinstance(account["password_hash"], str):
        raise ExportAuthenticationError
    password_hash = account["password_hash"]
    if not await verify_password(password, password_hash):
        raise ExportAuthenticationError

    data: dict[str, Any] = {"account": {"id": account["id"], "email": account["email"], "created_at": account["created_at"],
                                       "last_login_at": account["last_login_at"]}}
    size = 0
    for name, (columns, table, condition, order) in EXPORT_QUERIES.items():
        # Training snapshots can each contain 256 KiB. Bound them before
        # fetching so a large account cannot exhaust the Worker memory limit.
        limit = 15 if name == "training" else MAX_ROWS
        rows = await db.fetch_all(f"SELECT {columns} FROM {table} WHERE {condition} ORDER BY {order} LIMIT ?", (user_id, limit + 1))
        if len(rows) > limit:
            raise ExportTooLarge
        fields = [column.strip().rsplit(" AS ", 1)[-1] for column in columns.split(",")]
        values = [{field: row[field] for field in fields} for row in rows]
        if name == "training":
            for value in values:
                if value["state_json"] is not None:
                    value["state_json"] = json.loads(str(value["state_json"]))
        size += len(json.dumps(values, ensure_ascii=False).encode("utf-8"))
        if size > MAX_BYTES - 4096:
            raise ExportTooLarge
        data[name] = values

    # A logout, deletion or password reset during the export invalidates it.
    valid = await db.fetch_one("""SELECT 1 FROM users WHERE id=? AND password_hash=?
        AND EXISTS (SELECT 1 FROM sessions WHERE id=? AND user_id=? AND expires_at>?)""",
        (user_id, password_hash, session_id, user_id, now_seconds()))
    if valid is None:
        raise ExportAuthenticationError
    return {"version": 1, "data": data}
