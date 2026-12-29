"""Regression tests for session revocation and private recovery handling."""
from __future__ import annotations

import asyncio
import base64
import hashlib
from contextlib import asynccontextmanager
from pathlib import Path
from typing import TYPE_CHECKING
from unittest.mock import AsyncMock

import pytest
import httpx
from fastapi import BackgroundTasks, Request, Response
from fastapi.testclient import TestClient

import backend.routes.auth as routes
import backend.middleware as middleware
import backend.services.auth as auth_module
from backend.security import PBKDF2_ITERATIONS, hash_password, password_needs_rehash
from backend.services import password_reset
from backend.services.auth import AuthError, AuthService
from backend.storage import SqliteDatabase
from d1_fakes import d1_environment, migrated_connection
from friend_api_fakes import FriendEnv, PASSWORD
from main import app

if TYPE_CHECKING:
    from collections.abc import AsyncIterator, Sequence

    from backend.storage import Database, Row, SqlValue


@asynccontextmanager
async def _database(kind: str, tmp_path: Path) -> AsyncIterator[Database]:
    if kind == "sqlite":
        db = SqliteDatabase(str(tmp_path / "security.db"))
        await AuthService(db).init_db()
        yield db
    else:
        async with d1_environment(migrated_connection()) as d1:
            yield d1


@pytest.mark.anyio
@pytest.mark.parametrize("kind", ["sqlite", "d1"])
async def test_delayed_logout_cannot_clear_a_newer_login(
    kind: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    async with _database(kind, tmp_path) as db:
        auth = AuthService(db)
        account = await auth.register("owner@example.test", PASSWORD)
        monkeypatch.setattr(routes, "auth_service", auth)
        monkeypatch.setattr(middleware, "auth_service", auth)
        original_logout = auth.logout
        revoked, release = asyncio.Event(), asyncio.Event()

        async def delayed_logout(session_id: str) -> bool:
            result = await original_logout(session_id)
            revoked.set()
            await release.wait()
            return result

        monkeypatch.setattr(auth, "logout", delayed_logout)
        transport = httpx.ASGITransport(app=app)  # type: ignore[arg-type]
        async with httpx.AsyncClient(transport=transport, base_url="https://fixture.test") as client:
            credentials = {"email": account.email, "password": PASSWORD}
            assert (await client.post("/api/auth/login", json=credentials)).status_code == 200
            old_token = client.cookies.get(auth.settings.session_cookie_name)
            assert old_token
            delayed = asyncio.create_task(client.post("/api/auth/logout", headers={"X-Requested-With": "XMLHttpRequest"}))
            try:
                await asyncio.wait_for(revoked.wait(), timeout=10)
                assert (await client.post("/api/auth/login", json=credentials)).status_code == 200
                new_token = client.cookies.get(auth.settings.session_cookie_name)
                assert new_token and new_token != old_token
                assert (await client.get("/api/auth/me")).status_code == 200
            finally:
                release.set()
            response = await delayed
            assert response.status_code == 200 and "set-cookie" not in response.headers
            assert client.cookies.get(auth.settings.session_cookie_name) == new_token
            assert (await client.get("/api/auth/me")).status_code == 200
            assert await auth.resolve_session(old_token) is None
            # The retained cookie is inert after an ordinary logout.
            assert (await client.post("/api/auth/logout", headers={"X-Requested-With": "XMLHttpRequest"})).status_code == 200
            assert await auth.resolve_session(new_token) is None
            assert (await client.get("/api/auth/me")).status_code == 401


@pytest.mark.anyio
@pytest.mark.parametrize("kind", ["sqlite", "d1"])
@pytest.mark.parametrize("revocation", ["logout", "reset", "demotion"])
async def test_revocation_between_read_and_refresh_is_rejected(
    kind: str, revocation: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    async with _database(kind, tmp_path) as db:
        auth = AuthService(db)
        account = await auth.register("owner@example.test", PASSWORD)
        if revocation == "demotion":
            await db.execute("UPDATE users SET is_admin=1 WHERE id=?", (account.id,))
        session = await auth.login(account.email, PASSWORD)
        assert session.token
        issued = await password_reset.issue_token(auth, account.email)
        assert issued
        fetch = db.fetch_one

        async def race(sql: str, params: Sequence[SqlValue] = ()) -> Row | None:
            row = await fetch(sql, params)
            if "FROM sessions s " in sql and row is not None:
                if revocation == "logout":
                    assert await auth.logout(session.id)
                elif revocation == "reset":
                    assert await password_reset.reset_password(auth, issued[1], "replacement password")
                else:
                    await db.execute("UPDATE users SET is_admin=0 WHERE id=?", (account.id,))
            return row

        monkeypatch.setattr(db, "fetch_one", race)
        assert await auth.resolve_session(session.token) is None


@pytest.mark.anyio
@pytest.mark.parametrize("kind", ["sqlite", "d1"])
async def test_simultaneous_registration_returns_conflict(
    kind: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    async with _database(kind, tmp_path) as db:
        auth = AuthService(db)
        find = auth._find_stored_account
        ready = asyncio.Event()
        count = 0

        async def race(email: str):  # type: ignore[no-untyped-def]
            nonlocal count
            result = await find(email)
            count += 1
            if count == 2:
                ready.set()
            await ready.wait()
            return result

        monkeypatch.setattr(auth, "_find_stored_account", race)
        results = await asyncio.gather(
            auth.register("owner@example.test", PASSWORD),
            auth.register("OWNER@example.test", PASSWORD),
            return_exceptions=True,
        )
        errors = [result for result in results if isinstance(result, AuthError)]
        assert len(errors) == 1 and errors[0].status_code == 409
        assert len(await db.fetch_all("SELECT id FROM users")) == 1


def _legacy_hash(password: str) -> str:
    salt = b"synthetic-salt16"
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 8_000, 32)
    return "pbkdf2_sha256$8000$" + base64.b64encode(salt).decode() + "$" + base64.b64encode(digest).decode()


@pytest.mark.anyio
async def test_failed_legacy_login_pads_verification_work(
    friend_env: FriendEnv, monkeypatch: pytest.MonkeyPatch,
) -> None:
    auth = friend_env.auth
    account = await auth.register("owner@example.test", PASSWORD)
    legacy = _legacy_hash(PASSWORD)
    await auth.database.execute("UPDATE users SET password_hash=? WHERE id=?", (legacy, account.id))
    verified: list[str] = []
    original = auth_module.verify_password

    async def count(password: str, stored: str) -> bool:
        verified.append(stored)
        return await original(password, stored)

    monkeypatch.setattr(auth_module, "verify_password", count)
    with pytest.raises(auth_module.InvalidCredentialsError):
        await auth.login(account.email, "incorrect synthetic password")
    assert verified == [legacy, auth_module.DUMMY_PASSWORD_HASH]


@pytest.mark.anyio
@pytest.mark.parametrize("kind", ["sqlite", "d1"])
@pytest.mark.parametrize("reset_during_upgrade", [False, True])
async def test_legacy_hash_upgrade_preserves_concurrent_password_changes(
    kind: str, reset_during_upgrade: bool, tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    async with _database(kind, tmp_path) as db:
        auth = AuthService(db)
        account = await auth.register("owner@example.test", PASSWORD)
        legacy = _legacy_hash(PASSWORD)
        assert password_needs_rehash(legacy)
        await db.execute("UPDATE users SET password_hash=? WHERE id=?", (legacy, account.id))
        replacement = await hash_password("new synthetic password")
        assert not password_needs_rehash(replacement)
        assert replacement.startswith("pbkdf2_sha256$" + str(PBKDF2_ITERATIONS) + "$")

        if reset_during_upgrade:
            original = auth_module.hash_password

            async def race(password: str) -> str:
                upgraded = await original(password)
                await db.execute("UPDATE users SET password_hash=? WHERE id=?", (replacement, account.id))
                return upgraded

            monkeypatch.setattr(auth_module, "hash_password", race)
            with pytest.raises(auth_module.InvalidCredentialsError):
                await auth.login(account.email, PASSWORD)
        else:
            session = await auth.login(account.email, PASSWORD)
            assert session.token and await auth.resolve_session(session.token)

        row = await db.fetch_one("SELECT password_hash FROM users WHERE id=?", (account.id,))
        assert row is not None
        if reset_during_upgrade:
            assert row["password_hash"] == replacement
        else:
            assert str(row["password_hash"]).startswith("pbkdf2_sha256$" + str(PBKDF2_ITERATIONS) + "$")


def test_private_credentials_are_bounded_and_never_echoed(friend_env: FriendEnv) -> None:
    client = TestClient(app)
    secret = "private-synthetic-secret"
    for path, body in (
        ("login", {"password": secret}),
        ("register", {"email": "invalid", "password": secret}),
        ("forgot-password", {"email": secret}),
        ("reset-password", {"token": "A" * 43, "password": secret, "extra": secret}),
    ):
        response = client.post("/api/auth/" + path, json=body)
        assert response.status_code == 422
        assert secret not in response.text
        assert "A" * 43 not in response.text
        assert response.headers["cache-control"] == "no-store"
    response = client.post("/api/auth/login", content=b"{" + b"x" * 4096,
                           headers={"Content-Type": "application/json"})
    assert response.status_code == 413
    assert client.post("/api/auth/login", content="x").status_code == 415
    client.close()


def test_registration_attempts_are_shared_and_limited(friend_env: FriendEnv) -> None:
    client = TestClient(app)
    payload = {"email": "owner@example.test", "password": PASSWORD}
    assert client.post("/api/auth/register", json=payload).status_code == 200
    for _ in range(routes._REGISTRATION_LIMIT - 1):
        assert client.post("/api/auth/register", json=payload).status_code == 409
    blocked = client.post("/api/auth/register", json=payload)
    assert blocked.status_code == 429
    assert 0 < int(blocked.headers["retry-after"]) <= routes._REGISTRATION_WINDOW
    client.close()


@pytest.mark.anyio
async def test_recovery_schedules_before_lookup_and_isolates_cleanup_failure(
    friend_env: FriendEnv, monkeypatch: pytest.MonkeyPatch,
) -> None:
    auth = friend_env.auth
    await auth.register("owner@example.test", PASSWORD)
    send = AsyncMock(side_effect=RuntimeError("private provider detail"))
    revoke = AsyncMock(side_effect=RuntimeError("private database detail"))
    monkeypatch.setattr(routes, "email_configured", lambda: True)
    monkeypatch.setattr(routes, "public_url", lambda: "https://example.test")
    monkeypatch.setattr(routes, "send_email", send)
    monkeypatch.setattr(password_reset, "revoke_token", revoke)

    async def call(address: str) -> tuple[dict[str, bool], BackgroundTasks]:
        import json

        body = json.dumps({"email": address}).encode()
        async def receive() -> dict[str, object]:
            return {"type": "http.request", "body": body, "more_body": False}

        request = Request({"type": "http", "method": "POST", "path": "/",
                           "headers": [(b"content-type", b"application/json")],
                           "client": ("192.0.2.1", 1234)}, receive)
        background = BackgroundTasks()
        result = await routes.forgot_password(request, Response(), background)
        return result, background

    known, known_tasks = await call("owner@example.test")
    unknown, unknown_tasks = await call("missing@example.test")
    assert known == unknown == {"success": True}
    send.assert_not_awaited()
    await known_tasks()
    await unknown_tasks()
    assert send.await_count == 1
    assert revoke.await_count == 1
