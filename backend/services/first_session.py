"""Anonymous, opt-in first Practice session measurement."""
from __future__ import annotations

import hashlib
import sys
from collections import OrderedDict
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from backend.config import get_settings
from backend.services.notifications import now_seconds
from backend.storage import D1Database, Database, SqliteDatabase

SESSION_SECONDS = 4 * 3600
CLOCK_SKEW_SECONDS = 300
RETENTION_SECONDS = 30 * 86400
WINDOW_SECONDS = 3600
GLOBAL_LIMIT = 500
LOCAL_LIMIT = 60
MAX_BUCKETS = 1000
MAX_BODY = 512
Event = Literal["started", "completed", "revoked"]

SCHEMA = (
    """CREATE TABLE IF NOT EXISTS practice_first_sessions (
       session_hash TEXT PRIMARY KEY, started_at INTEGER NOT NULL,
       completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0,1)),
       revoked INTEGER NOT NULL DEFAULT 0 CHECK (revoked IN (0,1)))""",
    "CREATE INDEX IF NOT EXISTS idx_practice_first_sessions_start ON practice_first_sessions(started_at)",
    """CREATE TABLE IF NOT EXISTS practice_measurement_windows (
       window_start INTEGER PRIMARY KEY, hits INTEGER NOT NULL)""",
)


class MeasurementInput(BaseModel):
    """No free text, account identifiers or profile fields are accepted."""

    model_config = ConfigDict(extra="forbid", strict=True)
    session: str = Field(min_length=64, max_length=66, pattern=r"^(?:v2)?[a-f0-9]{64}$")
    event: Event
    consent: bool

    @field_validator("consent")
    @classmethod
    def require_consent(cls, value: bool) -> bool:
        if not value:
            raise ValueError("Consent is required.")
        return value


class LocalMeasurementLimiter:
    """Bounded isolate-local buckets, with no persisted network addresses."""

    def __init__(self) -> None:
        self.buckets: OrderedDict[str, int] = OrderedDict()
        self.window: int | None = None

    def allow(self, address: str, now: int) -> bool:
        window = now - now % WINDOW_SECONDS
        if self.window != window:
            self.buckets.clear()
            self.window = window
        key = hashlib.sha256(f"practice-measurement:{window}:{address}".encode()).hexdigest()
        hits = self.buckets.pop(key, 0)
        self.buckets[key] = min(hits + 1, LOCAL_LIMIT)
        while len(self.buckets) > MAX_BUCKETS:
            self.buckets.popitem(last=False)
        return hits < LOCAL_LIMIT


class FirstSessionService:
    """Store only hashed random tokens, server timestamps and completion flags."""

    def __init__(self, database: Database | None = None) -> None:
        self.database = database if database is not None else (
            D1Database() if sys.platform == "emscripten" else SqliteDatabase(get_settings().db_path)
        )
        self.ready = False

    async def init_db(self) -> None:
        if not self.ready:
            await self.database.init_schema(SCHEMA)
            self.ready = True

    async def reserve(self, now: int) -> bool:
        await self.init_db()
        window = now - now % WINDOW_SECONDS
        result = await self.database.execute(
            """INSERT INTO practice_measurement_windows(window_start,hits) VALUES (?,1)
               ON CONFLICT(window_start) DO UPDATE SET hits=hits+1 WHERE hits<?""",
            (window, GLOBAL_LIMIT),
        )
        return result.rowcount > 0

    async def revoke_existing(self, token: str) -> bool:
        """Honor withdrawal of a known session even when the creation quota is full."""
        await self.init_db()
        digest = hashlib.sha256(token.encode()).hexdigest()
        result = await self.database.execute(
            """UPDATE practice_first_sessions SET completed=0,revoked=1
               WHERE session_hash=? AND revoked=0""", (digest,),
        )
        if result.rowcount > 0:
            return True
        row = await self.database.fetch_one(
            "SELECT revoked FROM practice_first_sessions WHERE session_hash=?", (digest,),
        )
        return row is not None and row["revoked"] == 1

    async def record(self, data: MeasurementInput, now: int) -> bool:
        await self.init_db()
        digest = hashlib.sha256(data.session.encode()).hexdigest()
        if data.event == "started":
            # The token carries its creation second. Once a tombstone expires, an
            # old start cannot recreate it. Existing legacy tokens can still retry.
            issued = int(data.session[2:10], 16) if data.session.startswith("v2") else None
            if issued is not None and now - SESSION_SECONDS <= issued <= now + CLOCK_SKEW_SECONDS:
                await self.database.execute(
                    """INSERT INTO practice_first_sessions(session_hash,started_at,completed,revoked)
                       VALUES (?,?,0,0) ON CONFLICT(session_hash) DO NOTHING""", (digest, now),
                )
            row = await self.database.fetch_one(
                "SELECT started_at,revoked FROM practice_first_sessions WHERE session_hash=?", (digest,),
            )
            started = row["started_at"] if row else None
            return (row is not None and row["revoked"] == 0 and isinstance(started, int)
                    and 0 <= now - started <= SESSION_SECONDS)
        if data.event == "revoked":
            # A tombstone prevents an earlier in-flight start from re-creating the record.
            await self.database.execute(
                """INSERT INTO practice_first_sessions(session_hash,started_at,completed,revoked)
                   VALUES (?,?,0,1) ON CONFLICT(session_hash) DO UPDATE SET completed=0,revoked=1""", (digest, now),
            )
            return True
        result = await self.database.execute(
            """UPDATE practice_first_sessions SET completed=1
               WHERE session_hash=? AND revoked=0 AND started_at>=? AND started_at<=?""",
            (digest, now - SESSION_SECONDS, now),
        )
        return result.rowcount > 0

    async def prune(self, now: int) -> None:
        await self.init_db()
        await self.database.execute(
            """DELETE FROM practice_first_sessions WHERE session_hash IN (
               SELECT session_hash FROM practice_first_sessions
               WHERE (revoked=1 AND started_at<?) OR started_at<? ORDER BY started_at LIMIT 500)""",
            (now - SESSION_SECONDS - CLOCK_SKEW_SECONDS, now - RETENTION_SECONDS),
        )
        await self.database.execute("DELETE FROM practice_measurement_windows WHERE window_start<?", (now - 86400,))


first_session_service = FirstSessionService()
local_measurement_limiter = LocalMeasurementLimiter()


def measurement_now() -> int:
    return int(now_seconds())
