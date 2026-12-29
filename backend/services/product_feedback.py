"""Anonymous, explicitly submitted product feedback and bounded retention."""
from __future__ import annotations

import hashlib
import hmac
import json
import re
import secrets
import sys
from collections import OrderedDict
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from backend.services.notifications import now_seconds
from backend.services.operational_metrics import feedback_health_event
from backend.config import get_settings
from backend.storage import D1Database, Database, SqliteDatabase, Statement

Area = Literal["practice", "solve", "analytics", "account", "other"]
Category = Literal["bug", "confusing", "missing", "other"]
MAX_BODY_BYTES = 4096
GLOBAL_WINDOW = 3600
GLOBAL_LIMIT = 100
LOCAL_WINDOW = 900
LOCAL_LIMIT = 5
MAX_LOCAL_BUCKETS = 1000
RETENTION_DAYS = 90
RECEIPT_SECONDS = 86400
Acceptance = Literal["accepted", "duplicate", "conflict", "full"]

SCHEMA = (
    """CREATE TABLE IF NOT EXISTS product_feedback (
       id INTEGER PRIMARY KEY, area TEXT NOT NULL, category TEXT NOT NULL,
       message TEXT NOT NULL, consent_version INTEGER NOT NULL, created_day INTEGER NOT NULL)""",
    "CREATE INDEX IF NOT EXISTS idx_product_feedback_day ON product_feedback(created_day)",
    """CREATE TABLE IF NOT EXISTS feedback_rate_windows (
       window_start INTEGER PRIMARY KEY, hits INTEGER NOT NULL)""",
    """CREATE TABLE IF NOT EXISTS feedback_receipts (
       token_hash TEXT PRIMARY KEY, payload_mac TEXT NOT NULL,
       operation_id TEXT NOT NULL, created_at INTEGER NOT NULL)""",
    "CREATE INDEX IF NOT EXISTS idx_feedback_receipts_created ON feedback_receipts(created_at)",
)


class FeedbackInput(BaseModel):
    """Only fields the person explicitly entered can be stored."""

    model_config = ConfigDict(extra="forbid", strict=True)
    area: Area
    category: Category
    message: str = Field(default="", max_length=500)
    consent: bool

    @field_validator("message")
    @classmethod
    def validate_message(cls, value: str) -> str:
        if re.search(r"[\x00-\x08\x0b-\x1f\x7f]", value):
            raise ValueError("Control characters are not allowed.")
        return value.strip()

    @field_validator("consent")
    @classmethod
    def require_consent(cls, value: bool) -> bool:
        if not value:
            raise ValueError("Consent is required.")
        return value


class LocalFeedbackLimiter:
    """Bounded, isolate-local network buckets. No network identifier is persisted."""

    def __init__(self) -> None:
        self._buckets: OrderedDict[str, tuple[int, int]] = OrderedDict()
        self._window: int | None = None

    def allow(self, address: str, now: int) -> bool:
        window = now - now % LOCAL_WINDOW
        if self._window != window:
            self._buckets.clear()
            self._window = window
        key = hashlib.sha256(f"feedback:{window}:{address}".encode()).hexdigest()
        previous = self._buckets.pop(key, None)
        hits = previous[1] if previous and previous[0] == window else 0
        self._buckets[key] = (window, min(hits + 1, LOCAL_LIMIT))
        while len(self._buckets) > MAX_LOCAL_BUCKETS:
            self._buckets.popitem(last=False)
        return hits < LOCAL_LIMIT


class FeedbackService:
    """Store feedback without account, profile, device or request identifiers."""

    def __init__(self, database: Database | None = None) -> None:
        self.database = database if database is not None else (
            D1Database() if sys.platform == "emscripten" else SqliteDatabase(get_settings().db_path)
        )
        self._ready = False

    async def init_db(self) -> None:
        if not self._ready:
            await self.database.init_schema(SCHEMA)
            self._ready = True

    async def accept(self, feedback: FeedbackInput, now: int, token: str) -> Acceptance:
        """Atomically deduplicate retries and reserve capacity on both databases."""
        await self.init_db()
        token_hash = hashlib.sha256(token.encode("ascii")).hexdigest()
        payload = json.dumps(feedback.model_dump(), sort_keys=True, separators=(",", ":"))
        payload_mac = hmac.new(bytes.fromhex(token), payload.encode(), hashlib.sha256).hexdigest()
        operation = secrets.token_hex(16)
        window = now - now % GLOBAL_WINDOW
        results = await self.database.batch((
            Statement(
                """INSERT OR IGNORE INTO feedback_receipts(token_hash,payload_mac,operation_id,created_at)
                   SELECT ?,?,?,? WHERE COALESCE((SELECT hits FROM feedback_rate_windows
                     WHERE window_start=?),0)<?""",
                (token_hash, payload_mac, operation, now, window, GLOBAL_LIMIT),
            ),
            Statement(
                """INSERT INTO feedback_rate_windows(window_start,hits)
                   SELECT ?,1 FROM feedback_receipts WHERE token_hash=? AND operation_id=?
                   ON CONFLICT(window_start) DO UPDATE SET hits=hits+1""",
                (window, token_hash, operation),
            ),
            Statement(
                """INSERT INTO product_feedback(area,category,message,consent_version,created_day)
                   SELECT ?,?,?,1,? FROM feedback_receipts WHERE token_hash=? AND operation_id=?""",
                (feedback.area, feedback.category, feedback.message, now // 86400, token_hash, operation),
            ),
        ))
        if results[0].rowcount:
            return "accepted"
        receipt = await self.database.fetch_one(
            "SELECT payload_mac FROM feedback_receipts WHERE token_hash=?", (token_hash,),
        )
        if receipt is None:
            return "full"
        saved_mac = receipt["payload_mac"]
        if isinstance(saved_mac, str) and hmac.compare_digest(saved_mac, payload_mac):
            return "duplicate"
        return "conflict"

    async def report_health(self, now: int) -> None:
        """Read bounded backlog and capacity gauges after cleanup."""
        cutoff_day = now // 86400 - RETENTION_DAYS
        window = now - now % GLOBAL_WINDOW
        row = await self.database.fetch_one(
            """SELECT (SELECT MIN(created_day) FROM product_feedback WHERE created_day<?) AS oldest,
                      (SELECT COUNT(*) FROM (SELECT 1 FROM product_feedback WHERE created_day<? LIMIT 201)) AS eligible,
                      COALESCE((SELECT hits FROM feedback_rate_windows WHERE window_start=?), 0) AS capacity""",
            (cutoff_day, cutoff_day, window),
        )
        if row is None:
            raise ValueError("Feedback health unavailable")
        oldest, eligible, capacity = row["oldest"], row["eligible"], row["capacity"]
        if not isinstance(eligible, int) or not isinstance(capacity, int):
            raise ValueError("Feedback health unavailable")
        if oldest is not None and not isinstance(oldest, int):
            raise ValueError("Feedback health unavailable")
        age = max(0, now - (oldest + RETENTION_DAYS + 1) * 86400) if oldest is not None else None
        feedback_health_event(eligible, age, capacity)

    async def prune(self, now: int) -> None:
        """Remove expired records in bounded batches, including old global counters."""
        await self.init_db()
        await self.database.execute(
            """DELETE FROM product_feedback WHERE id IN (
               SELECT id FROM product_feedback WHERE created_day<? ORDER BY created_day LIMIT 200)""",
            (now // 86400 - RETENTION_DAYS,),
        )
        await self.database.execute("DELETE FROM feedback_rate_windows WHERE window_start<?", (now - 86400,))
        await self.database.execute(
            """DELETE FROM feedback_receipts WHERE token_hash IN (
               SELECT token_hash FROM feedback_receipts WHERE created_at<? ORDER BY created_at LIMIT 200)""",
            (now - RECEIPT_SECONDS,),
        )


feedback_service = FeedbackService()
local_feedback_limiter = LocalFeedbackLimiter()


def feedback_now() -> int:
    return int(now_seconds())
