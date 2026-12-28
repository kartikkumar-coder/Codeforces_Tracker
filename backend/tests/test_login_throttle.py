"""Sign-in abuse protection across request isolates and database adapters."""
from __future__ import annotations

import asyncio
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from fastapi import Request
from fastapi.testclient import TestClient

import backend.routes.auth as routes
from backend.services import login_throttle
from backend.services.auth import AuthService
from d1_fakes import d1_environment, migrated_connection
from friend_api_fakes import FriendEnv, PASSWORD
from main import app


@pytest.mark.anyio
async def test_budgets_are_atomic_isolated_and_expire_on_both_adapters(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    now = [1_800_000_000]
    monkeypatch.setattr(login_throttle, "now_seconds", lambda: now[0])

    async def exercise(auth: AuthService) -> None:
        await auth.init_db()
        attempts = await asyncio.gather(*(
            login_throttle.reserve(auth, "192.0.2.1", "OWNER@example.com" if i % 2 else "owner@example.com")
            for i in range(20)
        ))
        assert sum(attempt is not None for attempt in attempts) == login_throttle.ACCOUNT_ADDRESS_LIMIT
        address_bucket = next(attempt.address_bucket for attempt in attempts if attempt is not None)
        address_row = await auth.database.fetch_one(
            "SELECT hits FROM login_attempt_limits WHERE bucket=?", (address_bucket,),
        )
        assert address_row is not None and address_row["hits"] == login_throttle.ACCOUNT_ADDRESS_LIMIT
        assert await login_throttle.reserve(auth, "192.0.2.2", "owner@example.com") is not None
        assert await login_throttle.reserve(auth, "192.0.2.1", "another@example.com") is not None
        rows = await auth.database.fetch_all("SELECT bucket FROM login_attempt_limits")
        assert all(len(str(row["bucket"])) == 64 for row in rows)
        now[0] += login_throttle.WINDOW_SECONDS
        reservation = await login_throttle.reserve(auth, "192.0.2.1", "owner@example.com")
        assert reservation is not None
        await login_throttle.release_success(auth, reservation)
        row = await auth.database.fetch_one(
            "SELECT hits FROM login_attempt_limits WHERE bucket=?", (reservation.account_bucket,),
        )
        assert row is not None and row["hits"] == 0
        # A delayed refund cannot alter a reservation in a later window.
        now[0] += login_throttle.WINDOW_SECONDS
        newer = await login_throttle.reserve(auth, "192.0.2.1", "owner@example.com")
        assert newer is not None
        await login_throttle.release_success(auth, reservation)
        row = await auth.database.fetch_one(
            "SELECT hits FROM login_attempt_limits WHERE bucket=?", (newer.account_bucket,),
        )
        assert row is not None and row["hits"] == 1

    await exercise(AuthService(str(tmp_path / "login.db")))
    async with d1_environment(migrated_connection()) as d1:
        await exercise(AuthService(d1))


@pytest.mark.anyio
async def test_address_budget_limits_spraying_across_accounts(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(login_throttle, "now_seconds", lambda: 1_800_000_000)
    auth = AuthService(str(tmp_path / "spray.db"))
    await auth.init_db()
    for i in range(login_throttle.ADDRESS_LIMIT):
        assert await login_throttle.reserve(auth, "192.0.2.1", f"user{i}@example.com") is not None
    assert await login_throttle.reserve(auth, "192.0.2.1", "new@example.com") is None
    assert await login_throttle.reserve(auth, "192.0.2.2", "new@example.com") is not None


def test_login_blocks_before_verification_and_preserves_existing_sessions(
    friend_env: FriendEnv, monkeypatch: pytest.MonkeyPatch,
) -> None:
    client = TestClient(app)
    try:
        assert client.post("/api/auth/register", json={"email": "owner@example.com", "password": PASSWORD}).status_code == 200
        wrong = {"email": "owner@example.com", "password": "wrong password"}
        for _ in range(login_throttle.ACCOUNT_ADDRESS_LIMIT):
            response = client.post("/api/auth/login", json=wrong)
            assert response.status_code == 401
            assert response.headers["cache-control"] == "no-store"
        verify = AsyncMock(side_effect=AssertionError("blocked login must not verify"))
        monkeypatch.setattr(friend_env.auth, "login", verify)
        blocked = client.post("/api/auth/login", json={"email": "owner@example.com", "password": PASSWORD})
        assert blocked.status_code == 429
        assert 0 < int(blocked.headers["retry-after"]) <= login_throttle.WINDOW_SECONDS
        assert blocked.headers["cache-control"] == "no-store"
        verify.assert_not_awaited()
        assert client.get("/api/auth/me").status_code == 200
    finally:
        client.close()


def test_successful_login_survives_refund_failure(friend_env: FriendEnv, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(login_throttle, "release_success", AsyncMock(side_effect=RuntimeError("offline")))
    client = TestClient(app)
    try:
        assert client.post("/api/auth/register", json={"email": "owner@example.com", "password": PASSWORD}).status_code == 200
        client.cookies.clear()
        response = client.post("/api/auth/login", json={"email": "owner@example.com", "password": PASSWORD})
        assert response.status_code == 200
        assert client.get("/api/auth/me").status_code == 200
    finally:
        client.close()


def test_auth_address_trusts_edge_header_only_on_worker(monkeypatch: pytest.MonkeyPatch) -> None:
    request = Request({
        "type": "http", "client": ("192.0.2.10", 1234),
        "headers": [(b"cf-connecting-ip", b"198.51.100.2"), (b"x-forwarded-for", b"203.0.113.3")],
    })
    monkeypatch.setattr(routes, "sys", SimpleNamespace(platform="win32"))
    assert routes._auth_address(request) == "192.0.2.10"
    monkeypatch.setattr(routes, "sys", SimpleNamespace(platform="emscripten"))
    assert routes._auth_address(request) == "198.51.100.2"
