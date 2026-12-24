"""Password recovery security and storage parity tests."""
from __future__ import annotations

import asyncio
import re
from pathlib import Path
from unittest.mock import AsyncMock

import pytest

import backend.routes.auth as routes
from backend.services import password_reset
from backend.services.auth import AuthService, InvalidCredentialsError
from d1_fakes import d1_environment, migrated_connection
from friend_api_fakes import FriendEnv, PASSWORD, signed_in_client


@pytest.fixture
def delivery(monkeypatch: pytest.MonkeyPatch) -> AsyncMock:
    send = AsyncMock()
    monkeypatch.setattr(routes, "email_configured", lambda: True)
    monkeypatch.setattr(routes, "public_url", lambda: "https://tracker.example.com")
    monkeypatch.setattr(routes, "send_email", send)
    return send


def test_recovery_revokes_sessions_and_is_single_use(friend_env: FriendEnv, delivery: AsyncMock) -> None:
    with signed_in_client() as owner, signed_in_client("other@example.com") as other:
        unknown = owner.post("/api/auth/forgot-password", json={"email": "missing@example.com"})
        known = owner.post("/api/auth/forgot-password", json={"email": "OWNER@example.com"})
        assert unknown.status_code == known.status_code == 200
        assert unknown.json() == known.json() == {"success": True}
        assert delivery.await_count == 1
        assert delivery.await_args is not None
        recipient, _, body, key = delivery.await_args.args
        assert recipient == "owner@example.com"
        match = re.search(r"https://tracker\.example\.com/reset-password#token=([A-Za-z0-9_-]{43})", body)
        assert match
        token = match.group(1)
        assert token not in key
        assert owner.post("/api/auth/reset-password", json={"token": token, "password": "short"}).status_code == 422
        response = owner.post("/api/auth/reset-password", json={"token": token, "password": "new secure password"})
        assert response.status_code == 200
        assert owner.get("/api/auth/me").status_code == 401
        assert other.get("/api/auth/me").status_code == 200
        assert owner.post("/api/auth/reset-password", json={"token": token, "password": "another password"}).status_code == 400
        assert owner.post("/api/auth/login", json={"email": "owner@example.com", "password": PASSWORD}).status_code == 401
        assert owner.post("/api/auth/login", json={"email": "owner@example.com", "password": "new secure password"}).status_code == 200


def test_delivery_failure_does_not_reveal_accounts(
    friend_env: FriendEnv, delivery: AsyncMock,
) -> None:
    delivery.side_effect = RuntimeError("provider offline")
    with signed_in_client() as owner:
        known = owner.post("/api/auth/forgot-password", json={"email": "owner@example.com"})
        unknown = owner.post("/api/auth/forgot-password", json={"email": "nobody@example.com"})
        assert known.status_code == unknown.status_code == 200
        assert known.json() == unknown.json()
        assert delivery.await_args is not None
        token = re.search(r"#token=([A-Za-z0-9_-]{43})", delivery.await_args.args[2])
        assert token
        assert owner.post("/api/auth/reset-password", json={
            "token": token.group(1), "password": "new secure password",
        }).status_code == 400


def test_unconfigured_and_rate_limits(friend_env: FriendEnv, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(routes, "email_configured", lambda: False)
    from main import app
    from fastapi.testclient import TestClient

    with TestClient(app) as client:
        for email in ("known@example.com", "unknown@example.com"):
            assert client.post("/api/auth/forgot-password", json={"email": email}).status_code == 503
        for _ in range(password_reset.RATE_LIMIT - 2):
            assert client.post("/api/auth/forgot-password", json={"email": "unknown@example.com"}).status_code == 503
        assert client.post("/api/auth/forgot-password", json={"email": "unknown@example.com"}).status_code == 429


@pytest.mark.anyio
async def test_reset_storage_expiry_replay_and_login_race(tmp_path: Path) -> None:
    async def exercise(auth: AuthService) -> None:
        await auth.init_db()
        account = await auth.register("owner@example.com", PASSWORD)
        old_hash = (await auth._find_stored_account(account.email))[1]  # type: ignore[index]
        await auth.login(account.email, PASSWORD)
        issued = await password_reset.issue_token(auth, account.email)
        assert issued
        _, token = issued
        assert await password_reset.issue_token(auth, account.email) is None
        results = await asyncio.gather(
            password_reset.reset_password(auth, token, "new password one"),
            password_reset.reset_password(auth, token, "new password two"),
        )
        assert sorted(results) == [False, True]
        with pytest.raises(InvalidCredentialsError):
            await auth.create_session(account, expected_hash=old_hash)
        assert not await password_reset.reset_password(auth, token, "new password three")
        issued = await password_reset.issue_token(auth, account.email)
        assert issued
        await auth.database.execute("UPDATE password_reset_tokens SET expires_at=0")
        assert not await password_reset.reset_password(auth, issued[1], "new password three")
        assert not await password_reset.allow_attempt(auth, "recipient", "test", limit=1)

    # Exercise the same transaction on each adapter, including the D1 batch.
    # The first attempt consumes the one allowed slot.
    original = password_reset.allow_attempt
    async def consume_first(auth: AuthService) -> bool:
        assert await original(auth, "recipient", "test", limit=1)
        return True
    local = AuthService(str(tmp_path / "reset.db"))
    await local.init_db()
    await consume_first(local)
    await exercise(local)
    async with d1_environment(migrated_connection()) as d1:
        remote = AuthService(d1)
        await consume_first(remote)
        await exercise(remote)


@pytest.mark.anyio
async def test_recipient_limits_and_reissued_links(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    auth = AuthService(str(tmp_path / "limits.db"))
    await auth.init_db()
    account = await auth.register("owner@example.com", PASSWORD)
    now = [1_800_000_000.0]
    monkeypatch.setattr(password_reset, "now_seconds", lambda: now[0])
    for _ in range(5):
        assert await password_reset.allow_attempt(auth, account.email, "recipient", limit=5, window_seconds=3600)
    assert not await password_reset.allow_attempt(auth, account.email, "recipient", limit=5, window_seconds=3600)
    assert await password_reset.allow_attempt(auth, "other@example.com", "recipient", limit=5, window_seconds=3600)
    first = await password_reset.issue_token(auth, account.email)
    assert first
    assert await password_reset.issue_token(auth, account.email) is None
    now[0] += password_reset.REQUEST_COOLDOWN + 1
    second = await password_reset.issue_token(auth, account.email)
    assert second and first[1] != second[1]
    assert not await password_reset.reset_password(auth, first[1], "new password")
    now[0] += password_reset.RESET_TTL
    assert not await password_reset.reset_password(auth, second[1], "new password")
    now[0] += 3600
    assert await password_reset.allow_attempt(auth, account.email, "recipient", limit=5, window_seconds=3600)
