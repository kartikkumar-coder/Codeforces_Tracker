"""Account-scoped persistence and wire shapes for saved handles and preferences."""

from __future__ import annotations

import sys
import time
from dataclasses import dataclass
from typing import Annotated, Final, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

from backend.config import get_settings
from backend.storage import (
    D1Database,
    Database,
    InvalidDatabaseArgumentError,
    InvalidRowError,
    Row,
    row_as_int,
    SqliteDatabase,
)

Theme = Literal["light", "dark"]
ColorScheme = Literal[
    "default",
    "ocean",
    "forest",
    "sunset",
    "midnight",
    "rose",
    "amber",
    "violet",
    "emerald",
    "crimson",
]
Atmosphere = Literal[
    "meridian", "strata", "blueprint", "nebula", "contour", "void",
    "aurora", "circuit", "prism", "paper",
]
Motion = Literal["full", "subtle", "off"]

DEFAULT_THEME: Final[Theme] = "light"
DEFAULT_COLOR_SCHEME: Final[ColorScheme] = "default"
DEFAULT_ATMOSPHERE: Final[Atmosphere] = "meridian"
DEFAULT_MOTION: Final[Motion] = "full"

SavedHandleText = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        min_length=1,
        max_length=24,
    ),
]

SAVED_HANDLES_SCHEMA_SQL: Final = """
CREATE TABLE IF NOT EXISTS saved_handles (
    user_id TEXT NOT NULL,
    handle TEXT NOT NULL,
    handle_key TEXT NOT NULL,
    created_at REAL NOT NULL,
    PRIMARY KEY (user_id, handle_key)
);
"""

USER_PREFERENCES_SCHEMA_SQL: Final = """
CREATE TABLE IF NOT EXISTS user_preferences (
    user_id TEXT PRIMARY KEY,
    theme TEXT NOT NULL,
    color_scheme TEXT NOT NULL,
    atmosphere TEXT NOT NULL,
    motion TEXT NOT NULL,
    updated_at REAL NOT NULL
);
"""

PRACTICE_SCHEMA_SQL: Final = """
CREATE TABLE IF NOT EXISTS practice_queue (
    user_id TEXT NOT NULL,
    handle_key TEXT NOT NULL,
    contest_id INTEGER NOT NULL,
    problem_index TEXT NOT NULL,
    name TEXT NOT NULL,
    solved INTEGER NOT NULL DEFAULT 0,
    saved_at REAL,
    solved_at REAL,
    PRIMARY KEY (user_id, handle_key, contest_id, problem_index)
);
"""

PRACTICE_ACTIVITY_0: Final = """
CREATE TABLE IF NOT EXISTS practice_activity (
 user_id TEXT NOT NULL, handle_key TEXT NOT NULL, contest_id INTEGER NOT NULL,
 problem_index TEXT NOT NULL, kind TEXT NOT NULL, occurred_at REAL NOT NULL,
 PRIMARY KEY(user_id, handle_key, contest_id, problem_index, kind)
)
"""

PRACTICE_ACTIVITY_1: Final = """
CREATE TRIGGER IF NOT EXISTS practice_activity_insert AFTER INSERT ON practice_queue
BEGIN
 INSERT INTO practice_activity SELECT NEW.user_id, NEW.handle_key, NEW.contest_id, NEW.problem_index, 'saved', NEW.saved_at
 WHERE NEW.saved_at IS NOT NULL
 ON CONFLICT(user_id, handle_key, contest_id, problem_index, kind) DO UPDATE SET occurred_at = MAX(occurred_at, excluded.occurred_at);
 INSERT INTO practice_activity SELECT NEW.user_id, NEW.handle_key, NEW.contest_id, NEW.problem_index, 'solved', NEW.solved_at
 WHERE NEW.solved = 1 AND NEW.solved_at IS NOT NULL
 ON CONFLICT(user_id, handle_key, contest_id, problem_index, kind) DO UPDATE SET occurred_at = MAX(occurred_at, excluded.occurred_at);
END
"""

PRACTICE_ACTIVITY_2: Final = """
CREATE TRIGGER IF NOT EXISTS practice_activity_update AFTER UPDATE ON practice_queue
BEGIN
 INSERT INTO practice_activity SELECT NEW.user_id, NEW.handle_key, NEW.contest_id, NEW.problem_index, 'saved', NEW.saved_at
 WHERE NEW.saved_at IS NOT NULL
 ON CONFLICT(user_id, handle_key, contest_id, problem_index, kind) DO UPDATE SET occurred_at = MAX(occurred_at, excluded.occurred_at);
 INSERT INTO practice_activity SELECT NEW.user_id, NEW.handle_key, NEW.contest_id, NEW.problem_index, 'solved', NEW.solved_at
 WHERE NEW.solved = 1 AND NEW.solved_at IS NOT NULL
 ON CONFLICT(user_id, handle_key, contest_id, problem_index, kind) DO UPDATE SET occurred_at = MAX(occurred_at, excluded.occurred_at);
END
"""

PRACTICE_ACTIVITY_3: Final = """
INSERT OR IGNORE INTO practice_activity SELECT user_id, handle_key, contest_id, problem_index, 'saved', saved_at FROM practice_queue WHERE saved_at IS NOT NULL
"""

PRACTICE_ACTIVITY_4: Final = """
INSERT OR IGNORE INTO practice_activity SELECT user_id, handle_key, contest_id, problem_index, 'solved', solved_at FROM practice_queue WHERE solved = 1 AND solved_at IS NOT NULL
"""

ACCOUNT_DATA_SCHEMA_STATEMENTS: Final = (
    SAVED_HANDLES_SCHEMA_SQL,
    USER_PREFERENCES_SCHEMA_SQL,
    PRACTICE_SCHEMA_SQL,
    PRACTICE_ACTIVITY_0,
    PRACTICE_ACTIVITY_1,
    PRACTICE_ACTIVITY_2,
    PRACTICE_ACTIVITY_3,
    PRACTICE_ACTIVITY_4,
)


class PracticeItem(BaseModel):
    model_config = ConfigDict(extra="forbid")
    contestId: int = Field(gt=0)
    index: str = Field(min_length=1, max_length=32)
    name: str = Field(min_length=1, max_length=300)
    solved: bool = False
    savedAt: float | None = Field(default=None, ge=0, allow_inf_nan=False)
    solvedAt: float | None = Field(default=None, ge=0, allow_inf_nan=False)

    @field_validator("index", "name", mode="before")
    @classmethod
    def trim_text_fields(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value


class PracticeItems(BaseModel):
    items: list[PracticeItem]


class SavedHandleInput(BaseModel):
    """One handle the account wants to keep."""

    model_config = ConfigDict(extra="forbid")

    handle: SavedHandleText


class SavedHandlesResponse(BaseModel):
    """The handles one account keeps."""

    handles: list[str]


class AppearanceInput(BaseModel):
    """The submitted appearance values; the vocabulary is checked on write."""

    model_config = ConfigDict(extra="forbid")

    theme: str
    color_scheme: str
    atmosphere: str
    motion: str


class AppearancePreferences(BaseModel):
    """The frozen appearance vocabulary one account stored."""

    model_config = ConfigDict(frozen=True)

    theme: Theme
    color_scheme: ColorScheme
    atmosphere: Atmosphere
    motion: Motion


class PreferencesPayload(BaseModel):
    """The request body that replaces the account's appearance preferences."""

    model_config = ConfigDict(extra="forbid")

    preferences: AppearanceInput


class PreferencesResponse(BaseModel):
    """The account's stored appearance preferences."""

    preferences: AppearancePreferences


DEFAULT_PREFERENCES: Final[AppearancePreferences] = AppearancePreferences(
    theme=DEFAULT_THEME,
    color_scheme=DEFAULT_COLOR_SCHEME,
    atmosphere=DEFAULT_ATMOSPHERE,
    motion=DEFAULT_MOTION,
)


@dataclass(frozen=True, slots=True)
class SavedHandle:
    """One saved handle and its normalisation key."""

    handle: str
    handle_key: str
    created_at: float


def _runs_on_worker_runtime() -> bool:
    """Report whether the service runs on the Cloudflare Worker runtime."""
    return sys.platform == "emscripten"


def _read_text(row: Row, key: str) -> str:
    """Read a required text column."""
    value = row[key]
    if isinstance(value, str):
        return value
    raise InvalidRowError(f"Database value for {key!r} is not text.")


def _read_timestamp(row: Row, key: str) -> float:
    """Read a required timestamp column."""
    value = row[key]
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise InvalidRowError(f"Database value for {key!r} is not a timestamp.")
    return float(value)


class AccountDataService:
    """Persist the saved handles and appearance preferences one account owns."""

    def __init__(
        self,
        database: Database | str | None = None,
        *,
        db_path: str | None = None,
    ) -> None:
        """Bind the service to one database."""
        self._database: Database | None = None
        match database, db_path:
            case None, None:
                self.db_path = get_settings().db_path
            case str() as path, None:
                self.db_path = path
            case None, str() as path:
                self.db_path = path
            case Database() as injected, None:
                self.db_path = ""
                self._database = injected
            case _:
                raise InvalidDatabaseArgumentError(
                    "Provide a Database or one database path, not both."
                )
        self._schema_ready = False

    @property
    def database(self) -> Database:
        """Return the injected database, the Worker binding, or a local file.

        Native runs read a SQLite file. The Worker runtime has no writable
        disk, so there the binding is the only database that works.
        """
        if self._database is not None:
            return self._database
        if _runs_on_worker_runtime():
            return D1Database()
        return SqliteDatabase(self.db_path)

    async def init_db(self) -> None:
        """Create the account tables natively; the D1 path owns its schema."""
        if self._schema_ready or _runs_on_worker_runtime():
            return
        await self.database.init_schema(ACCOUNT_DATA_SCHEMA_STATEMENTS)
        self._schema_ready = True

    async def list_saved_handles(self, user_id: str) -> list[SavedHandle]:
        """List the handles one account keeps, oldest first."""
        await self.init_db()
        rows = await self.database.fetch_all(
            "SELECT handle, handle_key, created_at FROM saved_handles"
            " WHERE user_id = ? ORDER BY created_at, rowid",
            (user_id,),
        )
        return [
            SavedHandle(
                handle=_read_text(row, "handle"),
                handle_key=_read_text(row, "handle_key"),
                created_at=_read_timestamp(row, "created_at"),
            )
            for row in rows
        ]

    async def list_practice(self, user_id: str, handle: str) -> list[PracticeItem]:
        await self.init_db()
        rows = await self.database.fetch_all(
            "SELECT contest_id, problem_index, name, solved, saved_at, solved_at FROM practice_queue"
            " WHERE user_id = ? AND handle_key = ? ORDER BY saved_at, contest_id, problem_index",
            (user_id, handle.lower()),
        )
        return [PracticeItem.model_validate({
            "contestId": row["contest_id"], "index": row["problem_index"], "name": row["name"],
            "solved": row["solved"], "savedAt": row["saved_at"], "solvedAt": row["solved_at"],
        }) for row in rows]

    async def practice_progress(self, user_id: str, handle: str) -> dict[str, int]:
        await self.init_db()
        rows = await self.database.fetch_all(
            "SELECT kind, COUNT(*) AS total FROM practice_activity"
            " WHERE user_id = ? AND handle_key = ? AND occurred_at >= ? AND occurred_at <= ? GROUP BY kind",
            (user_id, handle.lower(), (time.time() - 7 * 86400) * 1000, time.time() * 1000),
        )
        result = {"saved": 0, "solved": 0}
        for row in rows:
            kind = _read_text(row, "kind")
            if kind in result:
                result[kind] = row_as_int(row, "total")
        return result

    async def save_practice(self, user_id: str, handle: str, item: PracticeItem) -> None:
        await self.init_db()
        await self.database.execute(
            "INSERT INTO practice_queue (user_id, handle_key, contest_id, problem_index, name, solved, saved_at, solved_at)"
            " VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(user_id, handle_key, contest_id, problem_index) DO UPDATE SET"
            " solved = MAX(practice_queue.solved, excluded.solved),"
            " saved_at = COALESCE(MIN(practice_queue.saved_at, excluded.saved_at), practice_queue.saved_at, excluded.saved_at),"
            " solved_at = COALESCE(MIN(practice_queue.solved_at, excluded.solved_at), practice_queue.solved_at, excluded.solved_at)",
            (user_id, handle.lower(), item.contestId, item.index, item.name, int(item.solved), item.savedAt, item.solvedAt),
        )

    async def remove_practice(self, user_id: str, handle: str, contest_id: int, index: str) -> None:
        await self.init_db()
        await self.database.execute(
            "DELETE FROM practice_queue WHERE user_id = ? AND handle_key = ? AND contest_id = ? AND problem_index = ?",
            (user_id, handle.lower(), contest_id, index),
        )

    async def mark_practice_solved(self, user_id: str, handle: str, item: PracticeItem) -> None:
        await self.init_db()
        await self.database.execute(
            "UPDATE practice_queue SET solved = 1,"
            " solved_at = COALESCE(MIN(solved_at, ?), solved_at, ?)"
            " WHERE user_id = ? AND handle_key = ? AND contest_id = ? AND problem_index = ?",
            (item.solvedAt, item.solvedAt, user_id, handle.lower(), item.contestId, item.index),
        )

    async def add_saved_handle(self, user_id: str, handle: str) -> None:
        """Save one handle for an account, keeping the first save time."""
        await self.init_db()
        display_handle = handle.strip()
        await self.database.execute(
            "INSERT INTO saved_handles (user_id, handle, handle_key, created_at)"
            " VALUES (?, ?, ?, ?)"
            " ON CONFLICT(user_id, handle_key) DO UPDATE SET handle = excluded.handle",
            (user_id, display_handle, display_handle.lower(), time.time()),
        )

    async def remove_saved_handle(self, user_id: str, handle: str) -> None:
        """Remove one saved handle from an account."""
        await self.init_db()
        await self.database.execute(
            "DELETE FROM saved_handles WHERE user_id = ? AND handle_key = ?",
            (user_id, handle.strip().lower()),
        )

    async def get_preferences(self, user_id: str) -> AppearancePreferences:
        """Read one account's appearance preferences, or the frozen defaults."""
        await self.init_db()
        row = await self.database.fetch_one(
            "SELECT theme, color_scheme, atmosphere, motion FROM user_preferences"
            " WHERE user_id = ?",
            (user_id,),
        )
        if row is None:
            return DEFAULT_PREFERENCES
        return AppearancePreferences.model_validate(
            {
                "theme": _read_text(row, "theme"),
                "color_scheme": _read_text(row, "color_scheme"),
                "atmosphere": _read_text(row, "atmosphere"),
                "motion": _read_text(row, "motion"),
            }
        )

    async def set_preferences(
        self,
        user_id: str,
        preferences: AppearancePreferences,
    ) -> AppearancePreferences:
        """Replace one account's appearance preferences."""
        await self.init_db()
        await self.database.execute(
            "INSERT INTO user_preferences"
            " (user_id, theme, color_scheme, atmosphere, motion, updated_at)"
            " VALUES (?, ?, ?, ?, ?, ?)"
            " ON CONFLICT(user_id) DO UPDATE SET"
            " theme = excluded.theme,"
            " color_scheme = excluded.color_scheme,"
            " atmosphere = excluded.atmosphere,"
            " motion = excluded.motion,"
            " updated_at = excluded.updated_at",
            (
                user_id,
                preferences.theme,
                preferences.color_scheme,
                preferences.atmosphere,
                preferences.motion,
                time.time(),
            ),
        )
        return preferences


account_data_service = AccountDataService()
