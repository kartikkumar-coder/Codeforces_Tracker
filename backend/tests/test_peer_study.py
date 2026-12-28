"""Peer study consent, isolation, revocation and adapter parity."""
from __future__ import annotations

import sqlite3
from types import SimpleNamespace
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path
from threading import Barrier

import anyio
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

import backend.routes.peer_study as routes
from backend.services.friends import FriendsService
from backend.services.auth import USERS_SCHEMA_SQL
from backend.services.peer_study import (
    AcceptChallenge,
    CreateChallenge,
    PeerStudyError,
    PeerStudyService,
    SharedGoal,
)
from backend.services.peer_study_schema import PEER_STUDY_SCHEMA
from backend.storage import Database, SqliteDatabase
from d1_fakes import d1_environment, migrated_connection, seed_accounts
from friend_api_fakes import FriendEnv, account_id, signed_in_client


def create_payload() -> CreateChallenge:
    return CreateChallenge(friendHandle="Bob", topicId="graphs", goal=SharedGoal(target=5, completed=2))


async def exercise(database: Database) -> None:
    await seed_accounts(database, "a", "b", "c")
    service = PeerStudyService(database)
    friends = FriendsService(database)
    await friends.add_friend("a", "Bob")
    await friends.add_friend("b", "Alice")
    await friends.add_friend("c", "Alice")
    invitation = await service.create("a", create_payload())
    token, challenge_id = invitation["token"], invitation["id"]
    assert (await service.list("a"))[0]["status"] == "pending"
    assert isinstance((await service.list("a"))[0]["ownGoalUpdatedAt"], int)
    assert await service.list("b") == []
    assert await service.list("c") == []
    assert await service.preview("b", token) == {"topicId": "graphs", "goal": {"target": 5, "completed": 2}}
    with pytest.raises(PeerStudyError):
        await service.preview("a", token)
    with pytest.raises(PeerStudyError):
        await service.accept("a", AcceptChallenge(token=token, friendHandle="Bob", goal=SharedGoal(target=2, completed=0)))
    with pytest.raises(PeerStudyError):
        await service.accept("b", AcceptChallenge(token=token, friendHandle="Missing", goal=SharedGoal(target=2, completed=0)))
    await service.accept("b", AcceptChallenge(token=token, friendHandle="Alice", goal=SharedGoal(target=4, completed=1)))
    with pytest.raises(PeerStudyError):
        await service.accept("c", AcceptChallenge(token=token, friendHandle="Alice", goal=SharedGoal(target=2, completed=0)))
    owner_view, peer_view = (await service.list("a"))[0], (await service.list("b"))[0]
    assert owner_view["otherHandle"] == "Bob"
    assert peer_view["otherHandle"] == "Alice"
    assert owner_view["otherGoal"] == {"target": 4, "completed": 1}
    assert peer_view["otherGoal"] == {"target": 5, "completed": 2}
    assert owner_view["otherGoalUpdatedAt"] == peer_view["ownGoalUpdatedAt"]
    assert owner_view["ownGoalUpdatedAt"] == peer_view["otherGoalUpdatedAt"]
    assert isinstance(owner_view["otherGoalUpdatedAt"], int)
    assert "owner_id" not in owner_view and "peer_id" not in peer_view
    with pytest.raises(PeerStudyError):
        await service.update_goal("c", challenge_id, SharedGoal(target=1, completed=1))
    with pytest.raises(PeerStudyError):
        await service.revoke("c", challenge_id)
    await service.update_goal("b", challenge_id, SharedGoal(target=4, completed=3))
    assert (await service.list("a"))[0]["otherGoal"] == {"target": 4, "completed": 3}
    await friends.remove_friend("b", "ALICE")
    assert await service.list("a") == []
    assert await service.list("b") == []
    await friends.add_friend("b", "Alice")
    assert await service.list("a") == []
    with pytest.raises(PeerStudyError):
        await service.update_goal("b", challenge_id, SharedGoal(target=1, completed=0))
    second = await service.create("a", create_payload())
    await service.revoke("a", second["id"])
    with pytest.raises(PeerStudyError):
        await service.preview("b", second["token"])
    third = await service.create("a", create_payload())
    await friends.remove_friend("a", "bob")
    with pytest.raises(PeerStudyError):
        await service.preview("b", third["token"])


def test_sqlite_and_d1_have_same_consent_and_revocation(tmp_path: Path) -> None:
    async def run() -> None:
        local = SqliteDatabase(str(tmp_path / "local.db"))
        await local.init_schema((USERS_SCHEMA_SQL,))
        await FriendsService(local).init_db()
        await PeerStudyService(local).init_db()
        await exercise(local)
        with closing(migrated_connection()) as connection:
            async with d1_environment(connection) as d1:
                await exercise(d1)
    anyio.run(run)


def test_account_deletion_and_expiration(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    async def run() -> None:
        with closing(migrated_connection()) as connection:
            async with d1_environment(connection) as database:
                await database.execute("INSERT INTO users (id,email,password_hash,created_at) VALUES (?,?,?,?)",
                                       ("a", "a@example.test", "hash", 1))
                friends = FriendsService(database)
                await friends.add_friend("a", "Bob")
                service = PeerStudyService(database)
                invitation = await service.create("a", create_payload())
                monkeypatch.setattr("backend.services.peer_study.time.time", lambda: 10**12)
                with pytest.raises(PeerStudyError):
                    await service.preview("b", invitation["token"])
                assert await service.list("a") == []
                await database.execute("DELETE FROM users WHERE id = ?", ("a",))
                assert await database.fetch_one("SELECT id FROM study_challenges") is None
    anyio.run(run)


def test_strict_goal_and_private_fields_rejected() -> None:
    for value in ({"target": 0, "completed": 0}, {"target": 2, "completed": 3},
                  {"target": "3", "completed": 0}, {"target": 3, "completed": 0, "note": "private"}):
        with pytest.raises(ValidationError):
            SharedGoal.model_validate(value)
    with pytest.raises(ValidationError):
        CreateChallenge.model_validate({**create_payload().model_dump(), "journal": "private"})


def test_concurrent_accept_claims_invitation_once(tmp_path: Path) -> None:
    database = SqliteDatabase(str(tmp_path / "race.db"))

    async def setup() -> str:
        await database.init_schema(("CREATE TABLE users (id TEXT PRIMARY KEY)",))
        friends = FriendsService(database)
        await friends.init_db()
        await PeerStudyService(database).init_db()
        for account, handle in (("a", "Bob"), ("b", "Alice"), ("c", "Alice")):
            await friends.add_friend(account, handle)
        return (await PeerStudyService(database).create("a", create_payload()))["token"]

    token = anyio.run(setup)
    barrier = Barrier(2)

    def claim(account: str) -> bool:
        async def run() -> bool:
            barrier.wait(timeout=10)
            try:
                await PeerStudyService(database).accept(account, AcceptChallenge(
                    token=token, friendHandle="Alice", goal=SharedGoal(target=2, completed=0),
                ))
            except PeerStudyError:
                return False
            return True
        return anyio.run(run)

    with ThreadPoolExecutor(max_workers=2) as executor:
        assert sorted(executor.map(claim, ("b", "c"))) == [False, True]


def test_local_schema_matches_migration() -> None:
    migration = Path(__file__).resolve().parents[2] / "migrations" / "0009_peer_study.sql"
    statements: list[str] = []
    buffer = ""
    for line in migration.read_text(encoding="utf-8").splitlines(keepends=True):
        buffer += line
        if sqlite3.complete_statement(buffer):
            statements.append(buffer.strip())
            buffer = ""
    assert not buffer.strip()
    assert statements == [statement.strip() for statement in PEER_STUDY_SCHEMA]


def test_existing_local_goals_remain_unknown_until_updated(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    async def run() -> None:
        database = SqliteDatabase(str(tmp_path / "legacy.db"))
        await database.init_schema((USERS_SCHEMA_SQL,))
        friends = FriendsService(database)
        await friends.init_db()
        await friends.add_friend("a", "Bob")
        await database.init_schema(PEER_STUDY_SCHEMA)
        await database.execute(
            """INSERT INTO study_challenges
               (id, owner_id, owner_friend_key, topic_id, owner_target, owner_completed,
                invite_hash, invite_expires, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            ("old", "a", "bob", "graphs", 5, 2, "hash", 10**12, 1),
        )
        service = PeerStudyService(database)
        await service.init_db()
        await service.init_db()
        assert (await service.list("a"))[0]["ownGoalUpdatedAt"] is None
        monkeypatch.setattr("backend.services.peer_study.time", SimpleNamespace(time=lambda: 1234))
        await service.update_goal("a", "old", SharedGoal(target=5, completed=3))
        view = (await service.list("a"))[0]
        assert view["ownGoalUpdatedAt"] == 1234
        assert view["otherGoalUpdatedAt"] is None
    anyio.run(run)


def test_routes_require_auth_scope_and_explicit_goals(monkeypatch: pytest.MonkeyPatch, friend_env: FriendEnv) -> None:
    # The friend fixture deliberately uses a separate database from authentication.
    database = friend_env.friends.database
    anyio.run(database.init_schema, ("CREATE TABLE users (id TEXT PRIMARY KEY)",))
    service = PeerStudyService(database)
    anyio.run(service.init_db)
    monkeypatch.setattr(routes, "peer_study_service", service)
    anonymous = TestClient(__import__("main").app)
    assert anonymous.get("/api/peer-study/challenges").status_code == 401
    anonymous.close()
    with signed_in_client("peer-owner@example.test") as owner, signed_in_client("peer-b@example.test") as peer:
        owner_id, peer_id = account_id(owner), account_id(peer)
        owner.headers["X-Peer-Account"] = owner_id
        peer.headers["X-Peer-Account"] = peer_id
        anyio.run(friend_env.friends.add_friend, owner_id, "Bob")
        anyio.run(friend_env.friends.add_friend, peer_id, "Alice")
        assert owner.get("/api/peer-study/challenges", headers={"X-Peer-Account": peer_id}).status_code == 412
        created = owner.post("/api/peer-study/challenges", json=create_payload().model_dump())
        assert created.status_code == 200
        assert created.headers["cache-control"] == "no-store"
        token = created.json()["token"]
        assert peer.get("/api/peer-study/challenges").json() == {"challenges": []}
        assert peer.post("/api/peer-study/preview", json={"token": token}).status_code == 200
        assert peer.post("/api/peer-study/accept", json={
            "token": token, "friendHandle": "Alice", "goal": {"target": 2, "completed": 0, "code": "private"},
        }).status_code == 422
        assert peer.post("/api/peer-study/accept", json={
            "token": token, "friendHandle": "Alice", "goal": {"target": 2, "completed": 0},
        }).status_code == 200
        assert len(peer.get("/api/peer-study/challenges").json()["challenges"]) == 1
