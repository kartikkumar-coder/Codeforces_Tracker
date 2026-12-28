"""Validated, account scoped training snapshots with atomic revision checks."""
from __future__ import annotations

import json
import sys
from typing import Annotated, Any, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

from backend.config import get_settings
from backend.storage import D1Database, Database, SqliteDatabase, row_as_int

MAX_STATE_BYTES = 262_144
MAX_REQUEST_BYTES = MAX_STATE_BYTES + 1024
MAX_REVISION = 9_007_199_254_740_990
SCHEMA = """
CREATE TABLE IF NOT EXISTS training_sync (
    user_id TEXT NOT NULL,
    handle_key TEXT NOT NULL,
    revision INTEGER NOT NULL CHECK (revision > 0),
    state_json TEXT,
    PRIMARY KEY (user_id, handle_key)
)
"""

Text100 = Annotated[str, Field(min_length=1, max_length=100)]
Topic = Literal[
    "implementation", "brute-force", "sorting", "prefix-sums", "two-pointers", "binary-search",
    "greedy", "data-structures", "backtracking", "number-theory", "strings", "graphs", "trees",
    "shortest-paths", "dsu", "dp", "bitmasks", "combinatorics", "segment-tree", "divide-conquer",
]
Timestamp = Annotated[int, Field(ge=0, le=8_640_000_000_000_000)]
Revision = Annotated[int, Field(ge=0, le=MAX_REVISION)]
Level = Literal["foundation", "developing", "proficient", "advanced"]
Minutes = Literal[30, 60, 90]


class StrictModel(BaseModel):
    """Reject unexpected fields and type coercion in synced data."""

    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False)


class Problem(StrictModel):
    contestId: Annotated[int, Field(gt=0, le=9_007_199_254_740_991)]
    index: Annotated[str, Field(pattern=r"^[A-Z][0-9]{0,2}$")]
    name: Annotated[str, Field(min_length=1, max_length=200)]
    rating: Annotated[float, Field(ge=0, le=10000)] | None = None


class Card(StrictModel):
    problem: Problem
    topicId: Topic
    source: Literal["accepted", "self-reported", "manual"]
    stage: Annotated[int, Field(ge=0, le=6)]
    dueAt: Timestamp
    lastReviewedAt: Timestamp | None
    revision: Revision
    pausedAt: Timestamp | None = None


class JournalEntry(StrictModel):
    id: Text100
    topicId: Topic
    problem: Problem | None = None
    category: Literal["Understanding", "Approach", "Complexity", "Implementation", "Edge case", "Other"]
    note: Annotated[str, Field(min_length=1, max_length=2000)]
    resolved: bool
    createdAt: Timestamp
    updatedAt: Timestamp

    @model_validator(mode="after")
    def check_problem(self) -> Self:
        if "problem" in self.model_fields_set and self.problem is None:
            raise ValueError("problem must be omitted when unavailable")
        return self


class Task(StrictModel):
    id: Text100
    kind: Literal["study", "review", "practice", "stretch"]
    topicId: Topic
    level: Level
    minutes: Annotated[int, Field(ge=1, le=90)]
    reason: Annotated[str, Field(min_length=1, max_length=400)]
    problem: Problem | None = None

    @model_validator(mode="after")
    def check_problem(self) -> Self:
        if self.problem is None and (self.kind != "study" or "problem" in self.model_fields_set):
            raise ValueError("task requires a valid problem")
        return self


class Plan(StrictModel):
    date: Annotated[str, Field(pattern=r"^[0-9]{4}-[0-9]{2}-[0-9]{2}$")]
    createdAt: Timestamp
    topicId: Topic
    level: Level
    target: Annotated[float, Field(ge=0, le=10000)]
    effectiveTarget: Annotated[int, Field(ge=800, le=10000)] | None = None
    minutes: Minutes
    tasks: Annotated[list[Task], Field(max_length=100)]
    done: Annotated[list[Text100], Field(max_length=100)]

    @model_validator(mode="after")
    def check_tasks(self) -> Self:
        if "effectiveTarget" in self.model_fields_set and self.effectiveTarget is None:
            raise ValueError("effective target must be omitted when unavailable")
        ids = {task.id for task in self.tasks}
        if len(ids) != len(self.tasks) or any(item not in ids for item in self.done):
            raise ValueError("invalid task references")
        return self


class ReviewEvent(StrictModel):
    """One completed review cycle, without journal text."""

    key: Annotated[str, Field(pattern=r"^[1-9][0-9]{0,15}/[A-Z][0-9]{0,2}$")]
    topicId: Topic
    dueAt: Timestamp
    reviewedAt: Timestamp
    grade: Literal["again", "hard", "good", "easy"]

    @model_validator(mode="after")
    def check_key(self) -> Self:
        if int(self.key.split("/")[0]) > 9_007_199_254_740_991:
            raise ValueError("invalid contest id")
        return self


class ReviewHistory(StrictModel):
    since: Timestamp
    events: Annotated[list[ReviewEvent], Field(max_length=1000)]

    @model_validator(mode="after")
    def check_cycles(self) -> Self:
        if len({(event.key, event.dueAt) for event in self.events}) != len(self.events):
            raise ValueError("duplicate review cycle")
        return self


class TrainingState(StrictModel):
    version: Literal[1]
    minutes: Minutes
    cards: Annotated[list[Card], Field(max_length=2000)]
    dismissed: Annotated[list[Annotated[str, Field(pattern=r"^[1-9][0-9]*/[A-Z][0-9]{0,2}$")]], Field(max_length=10000)]
    journal: Annotated[list[JournalEntry], Field(max_length=2000)]
    plan: Plan | None
    reviewHistory: ReviewHistory | None = None

    @model_validator(mode="after")
    def check_history(self) -> Self:
        if "reviewHistory" in self.model_fields_set and self.reviewHistory is None:
            raise ValueError("review history must be an object when provided")
        return self


class LearningGoal(StrictModel):
    """A single goal for the learner's weekly path."""

    kind: Literal["rating", "topic"]
    rating: Annotated[int, Field(ge=800, le=3500)] | None
    topicId: Topic | None
    weeklyMinutes: Literal[60, 120, 180, 300]
    updatedAt: Timestamp

    @model_validator(mode="after")
    def check_kind(self) -> Self:
        """Require exactly the target appropriate to the selected goal."""
        if self.kind == "rating":
            if self.rating is None or self.rating % 100 != 0 or self.topicId is not None:
                raise ValueError("rating goals require a rating in steps of 100 and no topic")
        elif self.topicId is None or self.rating is not None:
            raise ValueError("topic goals require a topic and no rating")
        return self


class TrainingDocument(StrictModel):
    """The synchronized learning state and the user's target settings."""

    version: Literal[1]
    training: TrainingState
    target: Annotated[int, Field(ge=800, le=10000)] | None
    adaptive: bool
    # Older clients omit this field. Preserve their original JSON on round trip.
    goal: LearningGoal | None = None


class TrainingUpdate(StrictModel):
    state: dict[str, Any]
    expected_revision: Revision


class TrainingDelete(StrictModel):
    expected_revision: Revision


class TrainingSnapshot(BaseModel):
    state: dict[str, Any] | None
    revision: int


class TrainingConflictError(Exception):
    """The supplied revision no longer matches the stored snapshot."""


class TrainingSizeError(Exception):
    """The serialized state exceeds the storage limit."""


class TrainingSyncService:
    """Store one snapshot per account and normalized Codeforces handle."""

    def __init__(self, database: Database | None = None) -> None:
        self.database = database if database is not None else (
            D1Database() if sys.platform == "emscripten" else SqliteDatabase(get_settings().db_path)
        )
        self._schema_ready = False

    async def init_db(self) -> None:
        """Create the local schema; D1 uses its migration runner."""
        if not self._schema_ready:
            await self.database.init_schema((SCHEMA,))
            self._schema_ready = True

    async def get(self, user_id: str, handle: str) -> TrainingSnapshot:
        await self.init_db()
        row = await self.database.fetch_one(
            "SELECT revision, state_json FROM training_sync WHERE user_id = ? AND handle_key = ?",
            (user_id, handle.lower()),
        )
        if row is None:
            return TrainingSnapshot(state=None, revision=0)
        raw = row["state_json"]
        if raw is not None and not isinstance(raw, str):
            raise ValueError("Invalid stored training snapshot")
        state = json.loads(raw) if raw is not None else None
        return TrainingSnapshot(state=state, revision=row_as_int(row, "revision"))

    async def replace(
        self, user_id: str, handle: str, state: dict[str, Any] | None, expected_revision: int,
    ) -> TrainingSnapshot:
        """Compare and swap in one SQL statement, retaining deletion tombstones."""
        raw = None
        if state is not None:
            TrainingDocument.model_validate(state)
            plan = state["training"]["plan"]
            if expected_revision > 0 and ("goal" not in state or "reviewHistory" not in state["training"]
                                          or (plan is not None and "effectiveTarget" not in plan)
                                          or any("pausedAt" not in card for card in state["training"]["cards"])):
                # Older clients omit newer fields. Preserve them at the matching
                # revision; the SQL comparison guards races with other writers.
                previous = await self.get(user_id, handle)
                if previous.revision == expected_revision and previous.state is not None:
                    if "goal" not in state and "goal" in previous.state:
                        state = {**state, "goal": previous.state["goal"]}
                    prior_training = previous.state["training"]
                    prior_plan = prior_training["plan"]
                    # An older client may update checklist marks without knowing
                    # the effective target. Preserve it only for the same plan.
                    if (plan is not None and "effectiveTarget" not in plan and prior_plan is not None
                            and "effectiveTarget" in prior_plan and all(plan.get(key) == prior_plan.get(key)
                            for key in ("date", "createdAt", "topicId", "level", "target"))):
                        state = {**state, "training": {**state["training"],
                                 "plan": {**plan, "effectiveTarget": prior_plan["effectiveTarget"]}}}
                    if "reviewHistory" not in state["training"] and "reviewHistory" in prior_training:
                        state = {**state, "training": {**state["training"], "reviewHistory": prior_training["reviewHistory"]}}
                    # Legacy clients omit pause state. Preserve it for retained cards.
                    pauses = {(c["problem"]["contestId"], c["problem"]["index"]): c["pausedAt"]
                              for c in prior_training["cards"] if c.get("pausedAt") is not None}
                    cards = state["training"]["cards"]
                    merged = [{**c, "pausedAt": pauses[(c["problem"]["contestId"], c["problem"]["index"])]}
                              if "pausedAt" not in c and (c["problem"]["contestId"], c["problem"]["index"]) in pauses
                              else c for c in cards]
                    if merged != cards:
                        state = {**state, "training": {**state["training"], "cards": merged}}
            raw = json.dumps(state, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
            if len(raw.encode("utf-8")) > MAX_STATE_BYTES:
                raise TrainingSizeError
        await self.init_db()
        if expected_revision == 0:
            result = await self.database.execute(
                "INSERT OR IGNORE INTO training_sync (user_id, handle_key, revision, state_json) VALUES (?, ?, 1, ?)",
                (user_id, handle.lower(), raw),
            )
        else:
            result = await self.database.execute(
                "UPDATE training_sync SET state_json = ?, revision = revision + 1 "
                "WHERE user_id = ? AND handle_key = ? AND revision = ?",
                (raw, user_id, handle.lower(), expected_revision),
            )
        if result.rowcount != 1:
            raise TrainingConflictError
        return TrainingSnapshot(state=state, revision=expected_revision + 1)


training_sync_service = TrainingSyncService()
