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
from d1_fakes import d1_environment, migrated_connection
from friend_api_fakes import FriendEnv, account_id, signed_in_client
from main import app


def state(**updates: Any) -> dict[str, Any]:
    """Return a minimal valid v1 training document."""
    training = {"version": 1, "minutes": 60, "cards": [], "dismissed": [], "journal": [], "plan": None, **updates}
    return {"version": 1, "training": training, "target": None, "adaptive": False}


async def outcomes(database: Database) -> dict[str, object]:
    """Exercise the same compare-and-swap sequence against both adapters."""
    service = TrainingSyncService(database)
    result: dict[str, object] = {}
    result["initial"] = (await service.get("a", "Tourist")).model_dump()
    result["created"] = (await service.replace("a", "Tourist", state(), 0)).model_dump()
    with pytest.raises(TrainingConflictError):
        await service.replace("a", "TOURIST", state(minutes=30), 0)
    result["case"] = (await service.get("a", "tourist")).model_dump()
    result["other_user"] = (await service.get("b", "tourist")).model_dump()
    result["other_handle"] = (await service.get("a", "other")).model_dump()
    result["updated"] = (await service.replace("a", "tourist", state(minutes=30), 1)).model_dump()
    with pytest.raises(TrainingConflictError):
        await service.replace("a", "tourist", None, 1)
    result["deleted"] = (await service.replace("a", "tourist", None, 2)).model_dump()
    with pytest.raises(TrainingConflictError):
        await service.replace("a", "tourist", state(), 0)
    result["tombstone"] = (await service.get("a", "tourist")).model_dump()
    result["restored"] = (await service.replace("a", "tourist", state(), 3)).model_dump()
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
    assert native["tombstone"] == {"state": None, "revision": 3}
    assert native["restored"] == {"state": state(), "revision": 4}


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
