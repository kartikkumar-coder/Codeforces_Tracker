"""Opt-in, account-scoped study invitations and explicitly shared goals."""
from __future__ import annotations

import hashlib
import secrets
import sys
import time
from typing import Annotated

from pydantic import Field, model_validator

from backend.services.friends import friends_service, normalize_handle
from backend.services.peer_study_schema import PEER_STUDY_SCHEMA
from backend.services.training_sync import StrictModel, Topic
from backend.storage import Database, Row

INVITE_SECONDS = 7 * 24 * 60 * 60
MAX_OUTGOING = 20
Handle = Annotated[str, Field(min_length=1, max_length=24)]
Token = Annotated[str, Field(pattern=r"^[A-Za-z0-9_-]{43}$")]


class SharedGoal(StrictModel):
    target: Annotated[int, Field(ge=1, le=20)]
    completed: Annotated[int, Field(ge=0, le=20)]

    @model_validator(mode="after")
    def validate_progress(self) -> SharedGoal:
        if self.completed > self.target:
            raise ValueError("Completed must not exceed the target.")
        return self


class CreateChallenge(StrictModel):
    friendHandle: Handle
    topicId: Topic
    goal: SharedGoal


class InviteLookup(StrictModel):
    token: Token


class AcceptChallenge(InviteLookup):
    friendHandle: Handle
    goal: SharedGoal


class PeerStudyError(Exception):
    """An operation was unavailable or did not pass an ownership check."""


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode("ascii")).hexdigest()


def _view(row: Row, account: str) -> dict[str, object]:
    owner = row["owner_id"] == account
    return {
        "id": row["id"],
        "topicId": row["topic_id"],
        "role": "owner" if owner else "peer",
        "status": "pending" if row["peer_id"] is None else "active",
        "otherHandle": row["owner_handle"] if owner else row["peer_handle"],
        "ownGoal": {
            "target": row["owner_target"] if owner else row["peer_target"],
            "completed": row["owner_completed"] if owner else row["peer_completed"],
        },
        "otherGoal": None if row["peer_id"] is None else {
            "target": row["peer_target"] if owner else row["owner_target"],
            "completed": row["peer_completed"] if owner else row["owner_completed"],
        },
        "ownGoalUpdatedAt": row["owner_goal_updated_at"] if owner else row["peer_goal_updated_at"],
        "otherGoalUpdatedAt": row["peer_goal_updated_at"] if owner else row["owner_goal_updated_at"],
        "expiresAt": row["invite_expires"] if row["peer_id"] is None else None,
    }


class PeerStudyService:
    """Use single-statement guards so the same operations are atomic on D1."""

    def __init__(self, database: Database | None = None) -> None:
        self._database = database

    @property
    def database(self) -> Database:
        return self._database or friends_service.database

    async def init_db(self) -> None:
        """Initialize and upgrade local storage. D1 uses migrations 0009 and 0018."""
        if sys.platform == "emscripten" and self._database is None:
            return
        if self._database is None and await friends_service._holds_legacy_shape():
            return
        async with self.database.transaction(immediate=True) as database:
            await database.init_schema(PEER_STUDY_SCHEMA)
            columns = await database.fetch_all("PRAGMA table_info(study_challenges)")
            names = {str(column["name"]) for column in columns}
            # Old goals have no reliable modification time. Leave them unknown.
            for name in ("owner_goal_updated_at", "peer_goal_updated_at"):
                if name not in names:
                    await database.execute(f"ALTER TABLE study_challenges ADD COLUMN {name} INTEGER")

    async def create(self, account: str, payload: CreateChallenge) -> dict[str, str]:
        now = int(time.time())
        token = secrets.token_urlsafe(32)
        challenge_id = secrets.token_hex(16)
        await self.database.execute(
            "DELETE FROM study_challenges WHERE owner_id = ? AND peer_id IS NULL AND invite_expires <= ?",
            (account, now),
        )
        result = await self.database.execute(
            """
            INSERT INTO study_challenges
                (id, owner_id, owner_friend_key, topic_id, owner_target, owner_completed,
                 invite_hash, invite_expires, created_at, owner_goal_updated_at)
            SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
            WHERE EXISTS (SELECT 1 FROM friends WHERE user_id = ? AND friend_handle_key = ?)
              AND (SELECT COUNT(*) FROM study_challenges WHERE owner_id = ?) < ?
            """,
            (challenge_id, account, normalize_handle(payload.friendHandle), payload.topicId,
             payload.goal.target, payload.goal.completed, _hash(token), now + INVITE_SECONDS, now, now,
             account, normalize_handle(payload.friendHandle), account, MAX_OUTGOING),
        )
        if result.rowcount != 1:
            raise PeerStudyError("Choose a saved friend or revoke an existing invitation.")
        return {"id": challenge_id, "token": token}

    async def preview(self, account: str, token: str) -> dict[str, object]:
        row = await self.database.fetch_one(
            """
            SELECT c.topic_id, c.owner_target, c.owner_completed
            FROM study_challenges c
            JOIN friends f ON f.user_id = c.owner_id AND f.friend_handle_key = c.owner_friend_key
            WHERE c.invite_hash = ? AND c.peer_id IS NULL AND c.owner_id <> ? AND c.invite_expires > ?
            """,
            (_hash(token), account, int(time.time())),
        )
        if row is None:
            raise PeerStudyError("Invitation is unavailable or expired.")
        return {"topicId": row[0], "goal": {"target": row[1], "completed": row[2]}}

    async def accept(self, account: str, payload: AcceptChallenge) -> None:
        result = await self.database.execute(
            """
            UPDATE study_challenges
            SET peer_id = ?, peer_friend_key = ?, peer_target = ?, peer_completed = ?,
                peer_goal_updated_at = ?, invite_hash = NULL
            WHERE invite_hash = ? AND peer_id IS NULL AND owner_id <> ? AND invite_expires > ?
              AND EXISTS (SELECT 1 FROM friends f WHERE f.user_id = study_challenges.owner_id
                          AND f.friend_handle_key = study_challenges.owner_friend_key)
              AND EXISTS (SELECT 1 FROM friends f WHERE f.user_id = ? AND f.friend_handle_key = ?)
            """,
            (account, normalize_handle(payload.friendHandle), payload.goal.target, payload.goal.completed, int(time.time()),
             _hash(payload.token), account, int(time.time()), account, normalize_handle(payload.friendHandle)),
        )
        if result.rowcount != 1:
            raise PeerStudyError("Invitation is unavailable, expired, or the friend is no longer saved.")

    async def list(self, account: str) -> list[dict[str, object]]:
        rows = await self.database.fetch_all(
            """
            SELECT c.*, owner_friend.friend_handle AS owner_handle, peer_friend.friend_handle AS peer_handle
            FROM study_challenges c
            JOIN friends owner_friend ON owner_friend.user_id = c.owner_id
                AND owner_friend.friend_handle_key = c.owner_friend_key
            LEFT JOIN friends peer_friend ON peer_friend.user_id = c.peer_id
                AND peer_friend.friend_handle_key = c.peer_friend_key
            WHERE (c.owner_id = ? OR c.peer_id = ?)
              AND ((c.peer_id IS NULL AND c.invite_expires > ?)
                   OR (c.peer_id IS NOT NULL AND peer_friend.user_id IS NOT NULL))
            ORDER BY c.created_at DESC, c.id
            """,
            (account, account, int(time.time())),
        )
        return [_view(row, account) for row in rows]

    async def update_goal(self, account: str, challenge_id: str, goal: SharedGoal) -> None:
        # Column names come exclusively from these two fixed statements.
        owner = await self.database.execute(
            "UPDATE study_challenges SET owner_target = ?, owner_completed = ?, owner_goal_updated_at = ? WHERE id = ? AND owner_id = ?",
            (goal.target, goal.completed, int(time.time()), challenge_id, account),
        )
        if owner.rowcount == 1:
            return
        peer = await self.database.execute(
            "UPDATE study_challenges SET peer_target = ?, peer_completed = ?, peer_goal_updated_at = ? WHERE id = ? AND peer_id = ?",
            (goal.target, goal.completed, int(time.time()), challenge_id, account),
        )
        if peer.rowcount != 1:
            raise PeerStudyError("Challenge is unavailable.")

    async def revoke(self, account: str, challenge_id: str) -> None:
        result = await self.database.execute(
            "DELETE FROM study_challenges WHERE id = ? AND (owner_id = ? OR peer_id = ?)",
            (challenge_id, account, account),
        )
        if result.rowcount != 1:
            raise PeerStudyError("Challenge is unavailable.")


peer_study_service = PeerStudyService()
