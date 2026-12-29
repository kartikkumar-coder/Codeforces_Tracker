"""Consent-gated, fixed-window Practice experiment with anonymous assignments."""
from __future__ import annotations

import hashlib
import os
import re
import secrets
import sys
from dataclasses import dataclass
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from backend.config import get_settings
from backend.services.first_session import CLOCK_SKEW_SECONDS, SESSION_SECONDS
from backend.storage import D1Database, Database, SqliteDatabase, get_request_environment

EXPERIMENT_ID = "practice-next-step-v1"
EXPERIMENT_V2 = "practice-next-step-v2"
RETENTION_SECONDS = 35 * 86400
GLOBAL_LIMIT = 500
WINDOW_SECONDS = 3600
Arm = Literal["control", "variant"]
Action = Literal["assign", "exposed", "started", "completed", "confusing", "revoke"]

SCHEMA = (
    """CREATE TABLE IF NOT EXISTS practice_experiment_runs (
       id TEXT PRIMARY KEY, starts_at INTEGER NOT NULL, ends_at INTEGER NOT NULL)""",
    """CREATE TABLE IF NOT EXISTS practice_experiment_sessions (
       token_hash TEXT PRIMARY KEY, experiment_id TEXT NOT NULL,
       arm TEXT CHECK (arm IN ('control','variant') OR arm IS NULL), assigned_at INTEGER NOT NULL,
       completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0,1)),
       confusing INTEGER NOT NULL DEFAULT 0 CHECK (confusing IN (0,1)),
       revoked INTEGER NOT NULL DEFAULT 0 CHECK (revoked IN (0,1)))""",
    """CREATE INDEX IF NOT EXISTS idx_practice_experiment_cohort
       ON practice_experiment_sessions(experiment_id, assigned_at)""",
    """CREATE TABLE IF NOT EXISTS practice_experiment_windows (
       window_start INTEGER PRIMARY KEY, hits INTEGER NOT NULL)""",
    """CREATE TABLE IF NOT EXISTS practice_experiment_event_windows (
       window_start INTEGER PRIMARY KEY, hits INTEGER NOT NULL)""",
    """CREATE TABLE IF NOT EXISTS practice_experiment_observations (
       token_hash TEXT PRIMARY KEY,
       exposed INTEGER NOT NULL DEFAULT 0 CHECK (exposed IN (0, 1)),
       started INTEGER NOT NULL DEFAULT 0 CHECK (started IN (0, 1)))""",
)


@dataclass(frozen=True, slots=True)
class ExperimentWindow:
    starts_at: int
    ends_at: int


def experiment_window() -> ExperimentWindow | None:
    """Require an explicit, bounded operator window. Missing configuration fails closed."""
    env = get_request_environment()

    def setting(name: str) -> str:
        return str(getattr(env, name, "") or "") if env is not None else os.getenv(name, "")

    if setting("PRACTICE_EXPERIMENT_ENABLED").strip().lower() != "true":
        return None
    start, end = setting("PRACTICE_EXPERIMENT_START"), setting("PRACTICE_EXPERIMENT_END")
    if not re.fullmatch(r"[0-9]{1,10}", start) or not re.fullmatch(r"[0-9]{1,10}", end):
        return None
    a, b = int(start), int(end)
    if a < 1_600_000_000 or not 3600 <= b - a <= 28 * 86400:
        return None
    return ExperimentWindow(a, b)


class ExperimentInput(BaseModel):
    """Accept only a random, time-bounded token and an explicit consent signal."""

    model_config = ConfigDict(extra="forbid", strict=True)
    token: str = Field(pattern=r"^v2[a-f0-9]{64}$")
    action: Action
    consent: bool
    protocol: Literal[2] | None = None

    @field_validator("consent")
    @classmethod
    def require_consent(cls, value: bool) -> bool:
        if not value:
            raise ValueError("Consent is required.")
        return value


class ExperimentConflict(Exception):
    """The token or configured experiment window cannot be used."""


class ExperimentService:
    """Store no profile, account, address or raw token with an assignment."""

    def __init__(self, database: Database | None = None) -> None:
        self.database = database if database is not None else (
            D1Database() if sys.platform == "emscripten" else SqliteDatabase(get_settings().db_path)
        )
        self.ready = False

    async def init_db(self) -> None:
        if not self.ready:
            await self.database.init_schema(SCHEMA)
            self.ready = True

    async def _window(self, window: ExperimentWindow, experiment_id: str) -> None:
        await self.database.execute(
            "INSERT INTO practice_experiment_runs(id,starts_at,ends_at) VALUES (?,?,?) ON CONFLICT(id) DO NOTHING",
            (experiment_id, window.starts_at, window.ends_at),
        )
        row = await self.database.fetch_one("SELECT starts_at,ends_at FROM practice_experiment_runs WHERE id=?",
                                            (experiment_id,))
        if not row or row["starts_at"] != window.starts_at or row["ends_at"] != window.ends_at:
            raise ExperimentConflict

    async def _reserve(self, now: int, *, events: bool = False) -> bool:
        start = now - now % WINDOW_SECONDS
        table = "practice_experiment_event_windows" if events else "practice_experiment_windows"
        result = await self.database.execute(
            f"""INSERT INTO {table}(window_start,hits) VALUES (?,1)
               ON CONFLICT(window_start) DO UPDATE SET hits=hits+1 WHERE hits<?""", (start, GLOBAL_LIMIT),
        )
        return result.rowcount > 0

    async def record(self, data: ExperimentInput, window: ExperimentWindow | None, now: int) -> Arm | None:
        """Return the stable arm for assignment, and deduplicate all subsequent actions."""
        experiment_id = EXPERIMENT_V2 if data.protocol == 2 else EXPERIMENT_ID
        if data.action in ("exposed", "started") and data.protocol != 2:
            raise ExperimentConflict
        issued = int(data.token[2:10], 16)
        if data.action != "revoke":
            if window is None or not -CLOCK_SKEW_SECONDS <= now - issued <= SESSION_SECONDS + CLOCK_SKEW_SECONDS:
                raise ExperimentConflict
        await self.init_db()
        # Bound fabricated event work independently of assignment and withdrawal capacity.
        if data.action in ("exposed", "started", "completed", "confusing") and not await self._reserve(now, events=True):
            raise ExperimentConflict
        digest = hashlib.sha256(data.token.encode()).hexdigest()
        row = await self.database.fetch_one(
            "SELECT arm,assigned_at,revoked FROM practice_experiment_sessions WHERE token_hash=? AND experiment_id=?",
            (digest, experiment_id),
        )
        if data.action == "revoke" and row:
            await self.database.execute(
                "UPDATE practice_experiment_sessions SET revoked=1,completed=0,confusing=0 WHERE token_hash=?",
                (digest,),
            )
            await self.database.execute("DELETE FROM practice_experiment_observations WHERE token_hash=?", (digest,))
            return None
        if data.action == "revoke" and now - issued > SESSION_SECONDS + CLOCK_SKEW_SECONDS:
            # No new assignment can use this expired token and no retained row exists.
            return None
        if not -CLOCK_SKEW_SECONDS <= now - issued <= SESSION_SECONDS + CLOCK_SKEW_SECONDS:
            raise ExperimentConflict
        if data.action == "revoke" and row is None:
            # An assignment may still be in flight when consent is withdrawn.
            if not await self._reserve(now):
                raise ExperimentConflict
            await self.database.execute(
                """INSERT INTO practice_experiment_sessions(token_hash,experiment_id,arm,assigned_at,revoked)
                   VALUES (?,?,NULL,?,1) ON CONFLICT(token_hash) DO UPDATE SET revoked=1,completed=0,confusing=0""",
                (digest, experiment_id, now),
            )
            return None
        if window is None:
            raise ExperimentConflict
        await self._window(window, experiment_id)
        if data.action == "assign" and row is None:
            if not window.starts_at <= now < window.ends_at:
                raise ExperimentConflict
            if not await self._reserve(now):
                raise ExperimentConflict
            arm: Arm = secrets.choice(("control", "variant"))
            await self.database.execute(
                """INSERT INTO practice_experiment_sessions(token_hash,experiment_id,arm,assigned_at)
                   VALUES (?,?,?,?) ON CONFLICT(token_hash) DO NOTHING""", (digest, experiment_id, arm, now),
            )
        if data.action == "assign" and data.protocol == 2:
            await self.database.execute(
                """INSERT INTO practice_experiment_observations(token_hash)
                   SELECT token_hash FROM practice_experiment_sessions
                   WHERE token_hash=? AND experiment_id=? AND revoked=0 AND arm IS NOT NULL
                   ON CONFLICT(token_hash) DO NOTHING""", (digest, experiment_id),
            )
        if data.action in ("exposed", "started"):
            column = "exposed" if data.action == "exposed" else "started"
            result = await self.database.execute(
                f"""UPDATE practice_experiment_observations SET {column}=1 WHERE token_hash=?
                    AND EXISTS (SELECT 1 FROM practice_experiment_sessions s WHERE s.token_hash=?
                    AND s.experiment_id=? AND s.revoked=0 AND s.assigned_at BETWEEN ? AND ?)""",
                (digest, digest, experiment_id, now - SESSION_SECONDS, now),
            )
            if result.rowcount != 1:
                raise ExperimentConflict
            return None
        elif data.action in ("completed", "confusing"):
            # Only the two literal column names above can enter this statement.
            column = "completed" if data.action == "completed" else "confusing"
            result = await self.database.execute(
                f"""UPDATE practice_experiment_sessions SET {column}=1
                    WHERE token_hash=? AND experiment_id=? AND revoked=0 AND arm IS NOT NULL
                    AND assigned_at<=? AND assigned_at>=?
                    AND (?=0 OR EXISTS (SELECT 1 FROM practice_experiment_observations o
                        WHERE o.token_hash=practice_experiment_sessions.token_hash AND o.started=1))""",
                (digest, experiment_id, now, now - SESSION_SECONDS, int(data.protocol == 2 and data.action == "completed")),
            )
            if result.rowcount != 1:
                raise ExperimentConflict
            return None
        row = await self.database.fetch_one(
            "SELECT arm,assigned_at,revoked FROM practice_experiment_sessions WHERE token_hash=? AND experiment_id=?",
            (digest, experiment_id),
        )
        if (not row or row["revoked"] or row["arm"] not in ("control", "variant")
                or not isinstance(row["assigned_at"], int) or not 0 <= now - row["assigned_at"] <= SESSION_SECONDS):
            raise ExperimentConflict
        return "control" if row["arm"] == "control" else "variant"

    async def prune(self, now: int) -> None:
        await self.init_db()
        await self.database.execute(
            """DELETE FROM practice_experiment_observations WHERE token_hash IN
               (SELECT o.token_hash FROM practice_experiment_observations o
                LEFT JOIN practice_experiment_sessions s ON s.token_hash=o.token_hash
                WHERE s.token_hash IS NULL OR s.revoked=1 OR s.assigned_at<? LIMIT 500)""",
            (now - RETENTION_SECONDS,),
        )
        await self.database.execute(
            """DELETE FROM practice_experiment_sessions WHERE token_hash IN
               (SELECT token_hash FROM practice_experiment_sessions WHERE assigned_at<?
                OR (revoked=1 AND assigned_at<?) ORDER BY assigned_at LIMIT 500)""",
            (now - RETENTION_SECONDS, now - SESSION_SECONDS - CLOCK_SKEW_SECONDS),
        )
        await self.database.execute("DELETE FROM practice_experiment_windows WHERE window_start<?", (now - 86400,))
        await self.database.execute("DELETE FROM practice_experiment_event_windows WHERE window_start<?", (now - 86400,))


experiment_service = ExperimentService()
