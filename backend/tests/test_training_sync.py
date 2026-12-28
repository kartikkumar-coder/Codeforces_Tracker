"""Regression tests for training snapshot isolation, validation and atomic revisions."""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path
from threading import Barrier
from typing import Any

import anyio
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

import backend.routes.auth as auth_routes
from backend.services.training_sync import (
    MAX_REQUEST_BYTES,
    TrainingConflictError,
    TrainingSizeError,
    TrainingSyncService,
)
from backend.storage import Database, SqliteDatabase
from d1_fakes import d1_environment, migrated_connection, seed_accounts
from friend_api_fakes import FriendEnv, account_id, signed_in_client
from main import app


def state(**updates: Any) -> dict[str, Any]:
    """Return a minimal valid v1 training document."""
    training = {"version": 1, "minutes": 60, "cards": [], "dismissed": [], "journal": [], "plan": None, **updates}
    return {"version": 1, "training": training, "target": None, "adaptive": False}


def goal(**updates: Any) -> dict[str, Any]:
    """Return a valid rating goal, allowing individual fields to be varied."""
    return {"kind": "rating", "rating": 1400, "topicId": None, "weeklyMinutes": 120, "updatedAt": 123, **updates}


def review_history(**updates: Any) -> dict[str, Any]:
    """A bounded history of completed review cycles."""
    return {"since": 100, "events": [{"key": "2000/A", "topicId": "implementation", "dueAt": 120,
                                        "reviewedAt": 130, "grade": "good"}], **updates}


def test_legacy_clients_preserve_paused_cards(tmp_path: Path) -> None:
    """Omitted pause fields survive old clients and explicit null resumes a card."""
    async def check() -> None:
        service = TrainingSyncService(SqliteDatabase(str(tmp_path / "pause.db")))
        card = {"problem": {"contestId": 2000, "index": "A", "name": "Example"}, "topicId": "implementation",
                "source": "manual", "stage": 0, "dueAt": 100, "lastReviewedAt": None, "revision": 1}
        await service.replace("a", "tourist", state(cards=[{**card, "pausedAt": 120}]), 0)
        old = await service.replace("a", "tourist", state(cards=[card]), 1)
        assert old.state is not None and old.state["training"]["cards"][0]["pausedAt"] == 120
        resumed = await service.replace("a", "tourist", state(cards=[{**card, "pausedAt": None}]), 2)
        assert resumed.state is not None and resumed.state["training"]["cards"][0]["pausedAt"] is None
        with pytest.raises(TrainingConflictError):
            await service.replace("a", "tourist", state(cards=[card]), 1)

    anyio.run(check)


@pytest.mark.parametrize("effective", [None, True, 799, 10001, 1500.5, "1500"])
def test_invalid_effective_plan_target_is_rejected(effective: Any) -> None:
    """Reject malformed optional targets while allowing older plans to omit them."""
    from backend.services.training_sync import TrainingDocument

    plan = {"date": "2026-12-28", "createdAt": 100, "topicId": "implementation", "level": "advanced",
            "target": 3000, "minutes": 60, "tasks": [], "done": []}
    TrainingDocument.model_validate(state(plan=plan))
    with pytest.raises(ValidationError):
        TrainingDocument.model_validate(state(plan={**plan, "effectiveTarget": effective}))


async def outcomes(database: Database) -> dict[str, object]:
    """Exercise the same compare-and-swap sequence against both adapters."""
    await seed_accounts(database, "a", "b")
    service = TrainingSyncService(database)
    result: dict[str, object] = {}
    result["initial"] = (await service.get("a", "Tourist")).model_dump()
    result["created"] = (await service.replace("a", "Tourist", state(), 0)).model_dump()
    with pytest.raises(TrainingConflictError):
        await service.replace("a", "TOURIST", state(minutes=30), 0)
    result["case"] = (await service.get("a", "tourist")).model_dump()
    result["other_user"] = (await service.get("b", "tourist")).model_dump()
    result["other_handle"] = (await service.get("a", "other")).model_dump()
    with_goal = {**state(minutes=30), "goal": goal()}
    result["updated"] = (await service.replace("a", "tourist", with_goal, 1)).model_dump()
    result["read_goal"] = (await service.get("a", "tourist")).model_dump()
    with pytest.raises(TrainingConflictError):
        await service.replace("a", "tourist", None, 1)
    result["deleted"] = (await service.replace("a", "tourist", None, 2)).model_dump()
    with pytest.raises(TrainingConflictError):
        await service.replace("a", "tourist", state(), 0)
    result["tombstone"] = (await service.get("a", "tourist")).model_dump()
    result["restored"] = (await service.replace("a", "tourist", state(), 3)).model_dump()
    await service.replace("a", "tourist", {**state(), "goal": goal()}, 4)
    result["legacy_update"] = (await service.replace("a", "tourist", state(minutes=90), 5)).model_dump()
    result["clear_goal"] = (await service.replace("a", "tourist", {**state(), "goal": None}, 6)).model_dump()
    result["history"] = (await service.replace("a", "tourist", {**state(reviewHistory=review_history()), "goal": goal()}, 7)).model_dump()
    result["old_client"] = (await service.replace("a", "tourist", {**state(minutes=30), "goal": None}, 8)).model_dump()
    result["reset_history"] = (await service.replace("a", "tourist", state(reviewHistory=review_history(events=[])), 9)).model_dump()
    card = {"problem": {"contestId": 2000, "index": "A", "name": "Example"}, "topicId": "implementation",
            "source": "manual", "stage": 0, "dueAt": 100, "lastReviewedAt": None, "revision": 1}
    await service.replace("a", "tourist", state(cards=[{**card, "pausedAt": 120}]), 10)
    result["legacy_pause"] = (await service.replace("a", "tourist", state(cards=[card]), 11)).model_dump()
    plan = {"date": "2026-12-28", "createdAt": 100, "topicId": "implementation", "level": "advanced",
            "target": 3000, "effectiveTarget": 1500, "minutes": 60,
            "tasks": [{"id": "study", "kind": "study", "topicId": "implementation", "level": "advanced",
                       "minutes": 15, "reason": "Read the lesson"}], "done": []}
    await service.replace("a", "tourist", state(plan=plan), 12)
    legacy_plan = {k: v for k, v in plan.items() if k != "effectiveTarget"}
    result["legacy_plan"] = (await service.replace("a", "tourist", state(plan={**legacy_plan, "done": ["study"]}), 13)).model_dump()
    result["new_legacy_plan"] = (await service.replace("a", "tourist", state(plan={**legacy_plan, "createdAt": 101}), 14)).model_dump()
    result["manual_plan"] = (await service.replace("a", "tourist", state(plan={**plan, "effectiveTarget": 3000}), 15)).model_dump()
    return result


def test_sqlite_and_d1_parity(tmp_path: Path) -> None:
    """Run the same persistence contract through SQLite and the D1 adapter."""
    native = anyio.run(outcomes, SqliteDatabase(str(tmp_path / "native.db")))

    async def worker() -> dict[str, object]:
        with closing(migrated_connection()) as connection:
            async with d1_environment(connection) as database:
                return await outcomes(database)

    assert anyio.run(worker) == native
    assert native["initial"] == {"state": None, "revision": 0}
    assert native["created"] == {"state": state(), "revision": 1}
    assert native["read_goal"] == {"state": {**state(minutes=30), "goal": goal()}, "revision": 2}
    assert native["tombstone"] == {"state": None, "revision": 3}
    assert native["restored"] == {"state": state(), "revision": 4}
    assert native["legacy_update"] == {"state": {**state(minutes=90), "goal": goal()}, "revision": 6}
    assert native["clear_goal"] == {"state": {**state(), "goal": None}, "revision": 7}
    assert native["old_client"] == {"state": {**state(minutes=30, reviewHistory=review_history()), "goal": None}, "revision": 9}
    assert native["reset_history"] == {"state": {**state(reviewHistory=review_history(events=[])), "goal": None}, "revision": 10}
    legacy_pause = native["legacy_pause"]
    assert isinstance(legacy_pause, dict)
    legacy_state = legacy_pause["state"]
    assert isinstance(legacy_state, dict)
    assert legacy_state["training"]["cards"][0]["pausedAt"] == 120
    legacy_plan = native["legacy_plan"]
    new_legacy_plan = native["new_legacy_plan"]
    manual_plan = native["manual_plan"]
    assert isinstance(legacy_plan, dict) and isinstance(new_legacy_plan, dict) and isinstance(manual_plan, dict)
    assert legacy_plan["state"]["training"]["plan"]["effectiveTarget"] == 1500
    assert legacy_plan["state"]["training"]["plan"]["done"] == ["study"]
    assert "effectiveTarget" not in new_legacy_plan["state"]["training"]["plan"]
    assert manual_plan["state"]["training"]["plan"]["effectiveTarget"] == 3000


@pytest.mark.parametrize("invalid", [None, {"since": -1, "events": []}, review_history(events=[{}]),
    review_history(events=[{"key": "2000/A", "topicId": "unknown", "dueAt": 120, "reviewedAt": 130, "grade": "good"}]),
    review_history(events=[{"key": "2000/A", "topicId": "implementation", "dueAt": 120, "reviewedAt": 130, "grade": "bad"}]),
    review_history(events=review_history()["events"] * 2)])
def test_invalid_review_history_is_rejected(invalid: Any) -> None:
    """Malformed history cannot replace a valid snapshot."""
    from backend.services.training_sync import TrainingDocument

    with pytest.raises(ValidationError):
        TrainingDocument.model_validate(state(reviewHistory=invalid))


@pytest.mark.parametrize("invalid", [
    goal(rating=799), goal(rating=3550), goal(rating=1450), goal(rating=True),
    goal(rating="1400"), goal(rating=None), goal(topicId="graphs"),
    goal(kind="topic", rating=None), goal(kind="topic", rating=None, topicId="unknown"),
    goal(kind="topic", rating=1400, topicId="graphs"), goal(kind="other"),
    goal(weeklyMinutes=30), goal(updatedAt=-1), goal(updatedAt="123"), goal(extra="unexpected"),
])
def test_invalid_goals_do_not_replace_snapshot(tmp_path: Path, invalid: dict[str, Any]) -> None:
    """Reject invalid goals without changing a previously stored revision."""
    async def check() -> None:
        service = TrainingSyncService(SqliteDatabase(str(tmp_path / "goals.db")))
        await service.replace("a", "tourist", state(), 0)
        with pytest.raises(ValidationError):
            await service.replace("a", "tourist", {**state(), "goal": invalid}, 1)
        saved = await service.get("a", "tourist")
        assert saved.revision == 1 and saved.state == state()

    anyio.run(check)


def test_topic_and_null_goals_round_trip(tmp_path: Path) -> None:
    """Accept topic and cleared goals while keeping legacy snapshots readable."""
    async def check() -> None:
        service = TrainingSyncService(SqliteDatabase(str(tmp_path / "goals.db")))
        topic_goal = goal(kind="topic", rating=None, topicId="graphs", weeklyMinutes=300)
        document = {**state(), "goal": topic_goal}
        await service.replace("a", "tourist", document, 0)
        assert (await service.get("a", "tourist")).state == document
        cleared = {**state(), "goal": None}
        await service.replace("a", "tourist", cleared, 1)
        assert (await service.get("a", "tourist")).state == cleared

    anyio.run(check)


def test_validation_and_size(tmp_path: Path) -> None:
    """Invalid or oversized data cannot change the current revision."""
    async def check() -> None:
        service = TrainingSyncService(SqliteDatabase(str(tmp_path / "validation.db")))
        with pytest.raises(ValidationError):
            await service.replace("a", "tourist", state(cards=[{}]), 0)
        with pytest.raises(ValidationError):
            await service.replace("a", "tourist", state(minutes=True), 0)
        with pytest.raises(ValidationError):
            await service.replace("a", "tourist", state(cards=[{
                "problem": {"contestId": 1, "index": "A", "name": "Problem"},
                "topicId": "unknown-topic", "source": "manual", "stage": 0,
                "dueAt": 0, "lastReviewedAt": None, "revision": 0,
            }]), 0)
        entry = {"id": "entry", "topicId": "implementation", "category": "Other", "note": "x" * 2000,
                 "resolved": False, "createdAt": 0, "updatedAt": 0}
        with pytest.raises(TrainingSizeError):
            await service.replace("a", "tourist", state(journal=[entry] * 150), 0)
        assert (await service.get("a", "tourist")).revision == 0

    anyio.run(check)


def test_legacy_client_preserves_goal_and_explicit_null_clears(tmp_path: Path) -> None:
    """An old client can update training without silently deleting a newer goal."""
    async def check() -> None:
        service = TrainingSyncService(SqliteDatabase(str(tmp_path / "legacy.db")))
        await service.replace("a", "tourist", {**state(), "goal": goal()}, 0)
        updated = await service.replace("a", "tourist", state(minutes=30), 1)
        assert updated.state == {**state(minutes=30), "goal": goal()}
        with pytest.raises(TrainingConflictError):
            await service.replace("a", "tourist", state(), 1)
        cleared = await service.replace("a", "tourist", {**state(), "goal": None}, 2)
        assert cleared.state == {**state(), "goal": None}
        assert (await service.get("a", "tourist")).state == cleared.state

    anyio.run(check)


def test_legacy_goal_preservation_does_not_overwrite_racing_update(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A concurrent goal change wins over a legacy write based on an older revision."""
    async def check() -> None:
        service = TrainingSyncService(SqliteDatabase(str(tmp_path / "race-goal.db")))
        await service.replace("a", "tourist", {**state(), "goal": goal()}, 0)
        original_get = service.get

        async def read_then_update(user_id: str, handle: str) -> Any:
            old = await original_get(user_id, handle)
            monkeypatch.setattr(service, "get", original_get)
            await service.replace(user_id, handle, {**state(), "goal": goal(rating=1800)}, 1)
            return old

        monkeypatch.setattr(service, "get", read_then_update)
        with pytest.raises(TrainingConflictError):
            await service.replace("a", "tourist", state(minutes=30), 1)
        saved = await original_get("a", "tourist")
        assert saved.revision == 2 and saved.state == {**state(), "goal": goal(rating=1800)}

    anyio.run(check)


def test_concurrent_writers_only_one_wins(tmp_path: Path) -> None:
    """Competing creates and updates must each have exactly one winner."""
    service = TrainingSyncService(SqliteDatabase(str(tmp_path / "race.db")))
    anyio.run(service.init_db)
    for expected in (0, 1):
        barrier = Barrier(2)

        def write(minutes: int) -> bool:
            async def attempt() -> bool:
                barrier.wait(timeout=10)
                try:
                    await service.replace("a", "Tourist", state(minutes=minutes), expected)
                except TrainingConflictError:
                    return False
                return True

            return anyio.run(attempt)

        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(write, (30, 90)))
        assert sorted(results) == [False, True]
    assert anyio.run(service.get, "a", "tourist").revision == 2


def test_full_document_round_trip(tmp_path: Path) -> None:
    """Round trip the nested shapes emitted by the practice UI."""
    problem = {"contestId": 1234, "index": "A1", "name": "Example", "rating": 1200}
    card = {"problem": problem, "topicId": "implementation", "source": "accepted", "stage": 2,
            "dueAt": 123, "lastReviewedAt": None, "revision": 1}
    journal = {"id": "entry", "topicId": "implementation", "problem": problem, "category": "Approach",
               "note": "Remember the invariant", "resolved": False, "createdAt": 1, "updatedAt": 2}
    tasks = [{"id": "study:implementation:foundation", "kind": "study", "topicId": "implementation",
              "level": "foundation", "minutes": 15, "reason": "Study"},
             {"id": "review:1234/A1", "kind": "review", "topicId": "implementation", "level": "foundation",
              "minutes": 15, "reason": "Review", "problem": problem}]
    plan = {"date": "2026-12-24", "createdAt": 1, "topicId": "implementation", "level": "foundation",
            "target": 1200, "minutes": 60, "tasks": tasks, "done": [tasks[0]["id"]]}
    document = {**state(cards=[card], journal=[journal], dismissed=["1234/A1"], plan=plan),
                "target": 9000, "adaptive": True}
    service = TrainingSyncService(SqliteDatabase(str(tmp_path / "roundtrip.db")))

    async def check() -> None:
        await service.replace("a", "tourist", document, 0)
        assert (await service.get("a", "TOURIST")).state == document

    anyio.run(check)


@pytest.fixture
def training_store(friend_env: FriendEnv, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TrainingSyncService:
    """Use a temporary store and temporary account database for API tests."""
    service = TrainingSyncService(SqliteDatabase(str(tmp_path / "training.db")))
    monkeypatch.setattr(auth_routes, "training_sync_service", service)
    return service


def test_api_auth_isolation_and_conflicts(training_store: TrainingSyncService) -> None:
    """Require a session and isolate each account and handle."""
    with TestClient(app) as anonymous:
        assert anonymous.get("/api/auth/training/tourist").status_code == 401
        assert anonymous.put("/api/auth/training/tourist", json={"state": state(), "expected_revision": 0}).status_code == 401
        assert anonymous.request("DELETE", "/api/auth/training/tourist", json={"expected_revision": 0}).status_code == 401
    with signed_in_client("first@example.com") as first:
        assert first.get("/api/auth/training/Tourist").status_code == 412
        first.headers["X-Training-Account"] = account_id(first)
        initial = first.get("/api/auth/training/Tourist")
        assert initial.json() == {"state": None, "revision": 0}
        assert initial.headers["cache-control"] == "no-store"
        put = first.put("/api/auth/training/Tourist", json={"state": state(), "expected_revision": 0})
        assert put.status_code == 200 and put.json()["revision"] == 1
        assert put.headers["cache-control"] == "no-store"
        wrong_account = {"X-Training-Account": "different-account"}
        assert first.get("/api/auth/training/tourist", headers=wrong_account).status_code == 412
        assert first.put("/api/auth/training/tourist", headers=wrong_account,
                         json={"state": state(), "expected_revision": 1}).status_code == 412
        assert first.request("DELETE", "/api/auth/training/tourist", headers=wrong_account,
                             json={"expected_revision": 1}).status_code == 412
        assert first.get("/api/auth/training/TOURIST").json()["revision"] == 1
        assert first.get("/api/auth/training/other").json()["revision"] == 0
        assert first.put("/api/auth/training/tourist", json={"state": state(), "expected_revision": 0}).status_code == 409
        deleted = first.request("DELETE", "/api/auth/training/tourist", json={"expected_revision": 1})
        assert deleted.json() == {"state": None, "revision": 2}
        assert deleted.headers["cache-control"] == "no-store"
        assert first.request("DELETE", "/api/auth/training/tourist", json={"expected_revision": 1}).status_code == 409
    with signed_in_client("second@example.com") as second:
        second.headers["X-Training-Account"] = account_id(second)
        assert second.get("/api/auth/training/tourist").json() == {"state": None, "revision": 0}


def test_api_rejects_invalid_and_large_requests(training_store: TrainingSyncService) -> None:
    """Reject malformed, invalid and oversized requests without changing storage."""
    with signed_in_client() as client:
        client.headers["X-Training-Account"] = account_id(client)
        url = "/api/auth/training/tourist"
        assert client.get("/api/auth/training/bad%20handle").status_code == 422
        for payload in ({}, {"state": None, "expected_revision": 0},
                        {"state": state(cards=[{}]), "expected_revision": 0},
                        {"state": state(), "expected_revision": True},
                        {"state": state(), "expected_revision": -1},
                        {"state": {**state(), "target": 10001}, "expected_revision": 0},
                        {"state": {**state(), "target": 799}, "expected_revision": 0},
                        {"state": {**state(), "target": 1000.5}, "expected_revision": 0},
                        {"state": {**state(), "adaptive": "yes"}, "expected_revision": 0},
                        {"state": state(), "expected_revision": 0, "user_id": "other"}):
            response = client.put(url, json=payload)
            assert response.status_code == 422
            assert response.headers["cache-control"] == "no-store"
        assert client.put(url, content=b"x" * (MAX_REQUEST_BYTES + 1)).status_code == 413
        assert client.request("DELETE", url, content=b"{").status_code == 422
        assert client.get(url).json()["revision"] == 0
