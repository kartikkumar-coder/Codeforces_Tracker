"""Private account exports stay bounded and isolated across storage adapters."""
from __future__ import annotations

import json
import sqlite3
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

import anyio
import pytest
from fastapi.testclient import TestClient

from backend.services import account_export
from backend.services.auth import AuthService
from backend.storage import Database, SqliteDatabase
from d1_fakes import d1_environment, migrated_connection
from friend_api_fakes import PASSWORD


async def exercise(database: Database) -> None:
    auth = AuthService(database)
    owner = await auth.register("owner@example.com", PASSWORD)
    other = await auth.register("other@example.com", PASSWORD)
    session = await auth.login(owner.email, PASSWORD)
    for user, handle in ((owner, "ownerhandle"), (other, "otherhandle")):
        await database.execute("INSERT INTO saved_handles VALUES (?,?,?,?)", (user.id, handle, handle, 1))
        await database.execute("INSERT INTO training_sync VALUES (?,?,?,?)", (user.id, handle, 1, json.dumps({"note": handle})))
        await database.execute("INSERT INTO support_conversations VALUES (?,?,?,?,?,?,?,?,?,?)",
                               (handle, user.id, handle, "hash", "practice", handle, "open", 1, 1, 1))
        await database.execute("INSERT INTO support_messages VALUES (?,?,?,?,?,?,?)",
                               (handle, handle, handle, "user", handle, 1, 1))
    await database.execute("INSERT INTO billing_checkouts VALUES (?,?,?,?,?,?,?,?,?)",
                           ("secret-token", owner.id, 1, 2, 499, 0, "expired", "provider-id", "secret-url"))
    await database.execute("""INSERT INTO study_challenges(id,owner_id,owner_friend_key,topic_id,owner_target,
        owner_completed,invite_hash,invite_expires,created_at,peer_id,peer_friend_key,peer_target,peer_completed)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""", ("challenge", owner.id, "friend", "graphs", 3, 1, "secret-invite", 2, 1,
                                                  other.id, "peerfriend", 5, 4))
    with pytest.raises(account_export.ExportAuthenticationError):
        await account_export.export_account(auth, owner.id, session.id, "incorrect")
    result = await account_export.export_account(auth, owner.id, session.id, PASSWORD)
    data = result["data"]
    assert data["account"]["email"] == owner.email
    assert data["saved_handles"] == [{"handle": "ownerhandle", "created_at": 1}]
    assert data["training"][0]["state_json"] == {"note": "ownerhandle"}
    assert data["support_messages"][0]["message"] == "ownerhandle"
    assert data["study_invitations"][0]["completed"] == 1
    assert data["shared_study_goals"] == []
    serialized = json.dumps(result)
    for forbidden in ("otherhandle", other.email, "secret-token", "secret-url", "secret-invite", "provider-id",
                      "password_hash", "token_hash", "peerfriend"):
        assert forbidden not in serialized
    with patch.object(account_export, "MAX_BYTES", 20), pytest.raises(account_export.ExportTooLarge):
        await account_export.export_account(auth, owner.id, session.id, PASSWORD)
    with patch.object(account_export, "MAX_ROWS", 0), pytest.raises(account_export.ExportTooLarge):
        await account_export.export_account(auth, owner.id, session.id, PASSWORD)

    original = account_export.verify_password

    async def verify_then_logout(password: str, stored: str) -> bool:
        valid = await original(password, stored)
        await auth.logout(session.id)
        return valid

    with patch.object(account_export, "verify_password", verify_then_logout), pytest.raises(account_export.ExportAuthenticationError):
        await account_export.export_account(auth, owner.id, session.id, PASSWORD)


def test_export_sqlite_and_d1(tmp_path: Path) -> None:
    path = tmp_path / "export.db"
    with closing(migrated_connection()) as source, closing(sqlite3.connect(path)) as destination:
        source.backup(destination)

    async def run() -> None:
        await exercise(SqliteDatabase(str(path)))
        with closing(migrated_connection()) as connection:
            async with d1_environment(connection) as database:
                await exercise(database)
    anyio.run(run)


def test_export_route_reauthenticates_and_never_caches(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    from backend import middleware
    from backend.routes import auth as routes
    from main import app

    path = tmp_path / "route.db"
    with closing(migrated_connection()) as source, closing(sqlite3.connect(path)) as destination:
        source.backup(destination)
    auth = AuthService(str(path))
    monkeypatch.setattr(middleware, "auth_service", auth)
    monkeypatch.setattr(routes, "auth_service", auth)
    with TestClient(app) as client:
        assert client.post("/api/auth/export-account", json={"password": PASSWORD}).status_code == 401
        registration = client.post("/api/auth/register", json={"email": "owner@example.com", "password": PASSWORD})
        assert registration.status_code == 200
        headers = {"X-Account-Id": registration.json()["user"]["id"], "X-Requested-With": "XMLHttpRequest"}
        assert client.post("/api/auth/export-account", headers={**headers, "X-Account-Id": "other"}, json={"password": PASSWORD}).status_code == 412
        assert client.post("/api/auth/export-account", headers={"X-Account-Id": headers["X-Account-Id"]}, json={"password": PASSWORD}).status_code == 403
        assert client.post("/api/auth/export-account", headers=headers, json={"password": PASSWORD, "extra": True}).status_code == 422
        assert client.post("/api/auth/export-account", headers=headers, json={"password": "x" * 5000}).status_code == 413
        assert client.post("/api/auth/export-account", headers=headers, json={"password": "wrong"}).status_code == 403
        response = client.post("/api/auth/export-account", headers=headers, json={"password": PASSWORD})
        assert response.status_code == 200
        assert response.headers["cache-control"] == "no-store"
        assert response.json()["data"]["account"]["email"] == "owner@example.com"
        with patch.object(routes, "export_account", side_effect=account_export.ExportTooLarge):
            large = client.post("/api/auth/export-account", headers=headers, json={"password": PASSWORD})
        assert large.status_code == 413
        with patch.object(routes.password_reset, "allow_attempt", return_value=False):
            limited = client.post("/api/auth/export-account", headers=headers, json={"password": PASSWORD})
        assert limited.status_code == 429 and limited.headers["retry-after"] == "900"
