"""Contract tests for the authenticated practice queue API."""

from __future__ import annotations

import sqlite3
from collections.abc import Iterator
from contextlib import closing, contextmanager
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from main import app

import backend.routes.auth as auth_routes
from backend.services.account_data import AccountDataService
from backend.storage import D1Database
from d1_fakes import FakeD1Binding, MIGRATION_PATHS
from friend_api_fakes import FriendEnv, account_id, signed_in_client as unbound_signed_in_client


@contextmanager
def signed_in_client(email: str = "owner@example.com") -> Iterator[TestClient]:
    """Bind the queue requests to the account that owns the UI."""
    with unbound_signed_in_client(email) as client:
        client.headers["X-Practice-Account"] = account_id(client)
        yield client


@pytest.fixture
def practice_store(
    friend_env: FriendEnv,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> AccountDataService:
    """Bind an isolated account data store to the auth routes."""
    service = AccountDataService(str(tmp_path / "practice.db"))
    monkeypatch.setattr(auth_routes, "account_data_service", service)
    return service


def _item(handle: str = "Tourist", **extra: object) -> dict[str, object]:
    return {
        "contestId": 2001,
        "index": "A",
        "name": "First problem",
        "solved": False,
        **extra,
    }


def test_queue_is_scoped_by_account_and_codeforces_handle(
    practice_store: AccountDataService,
) -> None:
    with signed_in_client("first@example.com") as first:
        created = first.post("/api/auth/practice/tourist", json=_item())
        duplicate = first.post(
            "/api/auth/practice/tourist",
            json={**_item("TOURIST"), "name": "Updated name"},
        )
        other_profile = first.post(
            "/api/auth/practice/second",
            json=_item("Second"),
        )
        listing = first.get(
            "/api/auth/practice/tourist"
        )
        removed = first.delete(
            "/api/auth/practice/tourist/2001/A"
        )
        removed_again = first.delete(
            "/api/auth/practice/tourist/2001/A"
        )
        second_profile_after_remove = first.get("/api/auth/practice/second")

    with signed_in_client("second@example.com") as second:
        other_account = second.get("/api/auth/practice/tourist")

    assert created.status_code == duplicate.status_code == other_profile.status_code == 200
    # Saving the same key is idempotent: the original name and timestamps stay stable.
    assert [item["name"] for item in listing.json()["data"]["items"]] == ["First problem"]
    assert removed.status_code == removed_again.status_code == 200
    assert removed.json()["data"]["items"] == []
    assert removed_again.json()["data"]["items"] == []
    assert len(second_profile_after_remove.json()["data"]["items"]) == 1
    assert other_account.json()["data"]["items"] == []


def test_queue_requires_a_session_for_read_and_write(practice_store: AccountDataService) -> None:
    with TestClient(app) as client:
        get = client.get("/api/auth/practice/tourist")
        post = client.post("/api/auth/practice/tourist", json=_item())
        delete = client.delete("/api/auth/practice/tourist/2001/A")

    assert [get.status_code, post.status_code, delete.status_code] == [401, 401, 401]


def test_queue_rejects_stale_or_missing_account_on_every_operation(practice_store: AccountDataService) -> None:
    with signed_in_client("first@example.com") as first:
        first_id = first.headers["X-Practice-Account"]
        assert first.post("/api/auth/practice/tourist", json=_item()).status_code == 200
        with signed_in_client("second@example.com") as second:
            second.headers["X-Practice-Account"] = first_id
            responses = [
                second.get("/api/auth/practice/tourist"),
                second.get("/api/auth/practice/tourist/progress"),
                second.post("/api/auth/practice/tourist", json=_item()),
                second.put("/api/auth/practice/tourist/solved", json=_item(solved=True)),
                second.delete("/api/auth/practice/tourist/2001/A"),
            ]
            assert all(response.status_code == 412 for response in responses)
            assert all(response.headers["cache-control"] == "no-store" for response in responses)
            del second.headers["X-Practice-Account"]
            assert second.get("/api/auth/practice/tourist").status_code == 412
            second.headers["X-Practice-Account"] = account_id(second)
            assert second.get("/api/auth/practice/tourist").json()["data"]["items"] == []
            assert second.get("/api/auth/practice/tourist/progress").json()["data"] == {"saved": 0, "solved": 0}
        items = first.get("/api/auth/practice/tourist").json()["data"]["items"]
        assert len(items) == 1 and items[0]["solved"] is False


def test_queue_account_guard_with_d1_binding(friend_env: FriendEnv, monkeypatch: pytest.MonkeyPatch) -> None:
    """Run the same guarded HTTP operations against the migrated D1 adapter."""
    with closing(sqlite3.connect(":memory:", check_same_thread=False)) as connection:
        connection.row_factory = sqlite3.Row
        for migration in MIGRATION_PATHS:
            connection.executescript(migration.read_text(encoding="utf-8"))
        service = AccountDataService(D1Database(FakeD1Binding(connection)))
        monkeypatch.setattr(auth_routes, "account_data_service", service)
        with signed_in_client("d1-first@example.com") as first, signed_in_client("d1-second@example.com") as second:
            first_id = first.headers["X-Practice-Account"]
            second_id = second.headers["X-Practice-Account"]
            for owner in (first_id, second_id):
                connection.execute("INSERT INTO users(id,email,password_hash,created_at) VALUES (?,?,?,?)",
                                   (owner, owner + "@fixture.test", "fixture", 1))
            connection.commit()
            assert first.post("/api/auth/practice/tourist", json=_item()).status_code == 200
            second.headers["X-Practice-Account"] = first_id
            assert second.put("/api/auth/practice/tourist/solved", json=_item(solved=True)).status_code == 412
            assert second.delete("/api/auth/practice/tourist/2001/A").status_code == 412
            assert second.get("/api/auth/practice/tourist").status_code == 412
            second.headers["X-Practice-Account"] = second_id
            assert second.get("/api/auth/practice/tourist").json()["data"]["items"] == []
            assert first.get("/api/auth/practice/tourist").json()["data"]["items"][0]["solved"] is False


def test_queue_rejects_invalid_items_before_writing(
    practice_store: AccountDataService,
) -> None:
    with signed_in_client() as client:
        invalid_id = client.post(
            "/api/auth/practice/tourist", json=_item(contestId=0)
        )
        blank_index = client.post(
            "/api/auth/practice/tourist", json=_item(index="   ")
        )
        blank_name = client.post(
            "/api/auth/practice/tourist", json=_item(name="   ")
        )
        extra = client.post(
            "/api/auth/practice/tourist", json=_item(unexpected="field")
        )
        listing = client.get("/api/auth/practice/tourist")

    assert [invalid_id.status_code, blank_index.status_code, blank_name.status_code, extra.status_code] == [
        422,
        422,
        422,
        422,
    ]
    assert listing.json()["data"]["items"] == []
