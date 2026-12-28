"""Account-bound friend, saved-handle and appearance routes on both stores."""
from __future__ import annotations

from pathlib import Path
from unittest.mock import AsyncMock

import httpx
import pytest
from fastapi import FastAPI

import backend.routes.auth as routes
from backend.middleware import CurrentSession, require_user
from backend.services.account_data import AccountDataService
from backend.services.auth import Account, Session
from backend.services.friends import FriendsService
from backend.storage import SqliteDatabase
from d1_fakes import d1_environment, migrated_connection, seed_accounts


@pytest.mark.anyio
async def test_account_data_rejects_stale_tabs_on_sqlite_and_d1(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    account = Account(id="b", email="b@example.test", is_admin=False, created_at=1)
    session = CurrentSession(Session(id="session", account=account, expires_at=100), account)
    app = FastAPI()
    app.include_router(routes.router, prefix="/api")

    async def signed_in_as_b() -> CurrentSession:
        return session

    app.dependency_overrides[require_user] = signed_in_as_b
    monkeypatch.setattr(routes.cf_api_service, "get_users_info", AsyncMock(return_value={}))
    monkeypatch.setattr(routes.cf_api_service, "get_user_info", AsyncMock(side_effect=AssertionError("unexpected lookup")))

    async def exercise(db) -> None:
        await seed_accounts(db, "a", "b")
        data, friends = AccountDataService(db), FriendsService(db)
        await data.init_db()
        await friends.init_db()
        await data.add_saved_handle("b", "Petr")
        await friends.add_friend("b", "Petr")
        monkeypatch.setattr(routes, "account_data_service", data)
        monkeypatch.setattr(routes, "friends_service", friends)
        transport = httpx.ASGITransport(app=app)  # type: ignore[arg-type]
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            requests = (
                ("GET", "/friends", None), ("POST", "/friends", {"friend_handle": "tourist"}),
                ("DELETE", "/friends/Petr", None), ("GET", "/saved-handles", None),
                ("POST", "/saved-handles", {"handle": "tourist"}), ("DELETE", "/saved-handles/Petr", None),
                ("GET", "/preferences", None), ("PUT", "/preferences", {"preferences": {
                    "theme": "dark", "color_scheme": "ocean", "atmosphere": "nebula", "motion": "off",
                }}),
            )
            for method, path, payload in requests:
                for headers in ({}, {"X-Account-Id": "a"}):
                    response = await client.request(method, "/api/auth" + path, json=payload, headers=headers)
                    assert response.status_code == 412, (method, path, response.text)
                    assert response.headers["cache-control"] == "no-store"
            for path in ("/friends", "/saved-handles", "/preferences"):
                response = await client.get("/api/auth" + path, headers={"X-Account-Id": "b"})
                assert response.status_code == 200
                assert response.headers["cache-control"] == "no-store"
        assert await friends.list_friend_handles("b") == [("Petr", "petr")]
        assert await friends.list_friend_handles("a") == []
        assert [item.handle for item in await data.list_saved_handles("b")] == ["Petr"]
        assert await data.list_saved_handles("a") == []
        assert (await data.get_preferences("b")).theme == "light"

    await exercise(SqliteDatabase(str(tmp_path / "account-data.db")))
    async with d1_environment(migrated_connection()) as d1:
        await exercise(d1)
