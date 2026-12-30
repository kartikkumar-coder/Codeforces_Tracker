"""Support conversations enforce ownership, idempotency and retention on both adapters."""
from __future__ import annotations

import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path
from typing import cast
from unittest.mock import patch
from uuid import uuid4

import anyio
import pytest

from backend.services import account_deletion, support_conversations as support
from backend.services.auth import ACCOUNT_SCHEMA_STATEMENTS, AuthService
from backend.services.support_schema import SUPPORT_SCHEMA
from backend.services.workflow_schema import WORKFLOW_SCHEMA
from backend.services.workflow_watchdog import check_heartbeats
from backend.storage import Database, SqliteDatabase
from d1_fakes import MIGRATIONS_DIR, d1_environment, migrated_connection
from friend_api_fakes import FriendEnv, signed_in_client


def request_id() -> str:
    return str(uuid4())


def messages(detail: dict[str, object]) -> list[dict[str, object]]:
    return cast("list[dict[str, object]]", detail["messages"])


async def seed(db: Database) -> None:
    await db.init_schema(ACCOUNT_SCHEMA_STATEMENTS)
    for name, admin in (("owner", 0), ("other", 0), ("admin", 1)):
        await db.execute(
            "INSERT INTO users(id,email,password_hash,is_admin,created_at) VALUES (?,?,?,?,?)",
            (name, name + "@example.test", "fixture-hash", admin, 1),
        )


async def exercise(db: Database) -> None:
    await seed(db)
    service = support.SupportService(AuthService(db))
    await service.init_db()
    create_id = request_id()
    first = await service.create("owner", create_id, "practice", "Practice issue", "Initial message")
    cid = str(first["id"])
    assert first["revision"] == 1 and first["status"] == "open" and "accountId" not in first
    assert len(messages(first)) == 1
    assert await service.create("owner", create_id, "practice", "Practice issue", "Initial message") == first
    with pytest.raises(support.SupportError) as error:
        await service.create("owner", create_id, "practice", "Different", "Initial message")
    assert error.value.status == 409
    with pytest.raises(support.SupportError) as error:
        await service.detail(cid, "other")
    assert error.value.status == 404
    assert await service.list("other") == []
    admin_summary = (await service.list("admin", True))[0]
    assert admin_summary["accountId"] == "owner" and admin_summary["needsReply"] is True
    assert len(await service.list("admin", True, needs_reply=True)) == 1
    assert await service.list("admin", True, needs_reply=False) == []
    with pytest.raises(support.SupportError) as error:
        await service.detail(cid, "other", True)
    assert error.value.status == 404

    reply_id = request_id()
    replied = await service.add_message(cid, "owner", reply_id, "More detail", 1)
    assert replied["revision"] == 2 and len(messages(replied)) == 2
    assert await service.add_message(cid, "owner", reply_id, "More detail", 1) == replied
    with pytest.raises(support.SupportError) as error:
        await service.add_message(cid, "owner", reply_id, "Changed payload", 1)
    assert error.value.status == 409
    with pytest.raises(support.SupportError) as error:
        await service.add_message(cid, "owner", request_id(), "Stale", 1)
    assert error.value.status == 409
    with pytest.raises(support.SupportError) as error:
        await service.add_message(cid, "other", request_id(), "Intrusion", 2)
    assert error.value.status == 404
    assert await db.fetch_one("SELECT 1 FROM notifications WHERE user_id='owner'") is None
    await db.execute("""CREATE TRIGGER fail_support_notification BEFORE INSERT ON notifications BEGIN
                        SELECT RAISE(ABORT, 'fixture failure'); END""")
    admin_reply_id = request_id()
    with pytest.raises(sqlite3.IntegrityError):
        await service.add_message(cid, "admin", admin_reply_id, "Support reply", 2, True)
    assert (await service.detail(cid, "owner"))["revision"] == 2
    await db.execute("DROP TRIGGER fail_support_notification")
    answered = await service.add_message(cid, "admin", admin_reply_id, "Support reply", 2, True)
    assert answered["revision"] == 3 and answered["accountId"] == "owner"
    assert answered["needsReply"] is False
    assert await service.list("admin", True, needs_reply=True) == []
    assert len(await service.list("admin", True, needs_reply=False)) == 1
    assert messages(answered)[-1]["author"] == "support"
    await service.add_message(cid, "admin", admin_reply_id, "Support reply", 2, True)
    notifications = await db.fetch_all("SELECT * FROM notifications WHERE user_id='owner'")
    assert len(notifications) == 1
    assert notifications[0]["kind"] == "support_reply" and notifications[0]["href"] == "/support"
    assert notifications[0]["email_state"] == "none"
    assert "Support reply" not in str(notifications[0]["body"])
    followup = await service.add_message(cid, "owner", request_id(), "Follow-up", 3)
    assert followup["revision"] == 4 and "needsReply" not in followup
    assert (await service.detail(cid, "admin", True))["needsReply"] is True
    with pytest.raises(support.SupportError) as error:
        await service.close(cid, "owner", 2)
    assert error.value.status == 409
    closed = await service.close(cid, "admin", 4, True)
    assert closed["revision"] == 5 and closed["status"] == "closed"
    assert closed["needsReply"] is False
    assert (await service.close(cid, "owner", 1))["revision"] == 5
    assert (await service.add_message(cid, "owner", reply_id, "More detail", 1))["revision"] == 5
    with pytest.raises(support.SupportError) as error:
        await service.add_message(cid, "admin", request_id(), "After close", 4, True)
    assert error.value.status == 409

    # Deletion removes both tables and rejects late inserts.
    await account_deletion._prepare(AuthService(db))
    await db.execute("DELETE FROM users WHERE id='owner'")
    assert await db.fetch_one("SELECT 1 FROM support_conversations WHERE id=?", (cid,)) is None
    assert await db.fetch_one("SELECT 1 FROM support_messages WHERE conversation_id=?", (cid,)) is None
    assert await db.fetch_one("SELECT 1 FROM notifications WHERE user_id='owner'") is None
    with pytest.raises(sqlite3.IntegrityError):
        await db.execute(
            "INSERT INTO support_messages VALUES (?,?,?,?,?,?,?)",
            (request_id(), cid, request_id(), "user", "late", 1, 1),
        )
    with pytest.raises(sqlite3.IntegrityError):
        await db.execute(
            "INSERT INTO support_conversations VALUES (?,?,?,?,?,?,?,?,?,?)",
            (request_id(), "owner", request_id(), "hash", "other", "late", "open", 1, 1, 1),
        )


def test_sqlite_d1_contract_and_deletion(tmp_path: Path) -> None:
    async def run() -> None:
        await exercise(SqliteDatabase(str(tmp_path / "support.db")))
        with closing(migrated_connection()) as connection:
            async with d1_environment(connection) as db:
                await exercise(db)
    anyio.run(run)


def test_detail_snapshot_with_interleaved_reply(tmp_path: Path) -> None:
    async def run(db: Database) -> None:
        await seed(db)
        service = support.SupportService(AuthService(db))
        await service.init_db()
        created = await service.create("owner", request_id(), "other", "Subject", "Initial")
        cid = str(created["id"])
        original_one, original_all = db.fetch_one, db.fetch_all
        raced = False

        async def after_read(sql: str) -> None:
            nonlocal raced
            if not raced and "FROM support_conversations c" in sql and "needs_reply" in sql:
                raced = True
                await service.add_message(cid, "admin", request_id(), "Answer", 1, True)

        async def fetch_one(sql, params=()):
            result = await original_one(sql, params)
            await after_read(sql)
            return result

        async def fetch_all(sql, params=()):
            result = await original_all(sql, params)
            await after_read(sql)
            return result

        with patch.object(db, "fetch_one", fetch_one), patch.object(db, "fetch_all", fetch_all):
            snapshot = await service.detail(cid, "admin", True)
        assert raced
        assert snapshot["revision"] == 1 and snapshot["needsReply"] is True
        assert [item["author"] for item in messages(snapshot)] == ["user"]
        latest = await service.detail(cid, "admin", True)
        assert latest["revision"] == 2 and latest["needsReply"] is False
        assert [item["author"] for item in messages(latest)] == ["user", "support"]

    async def both() -> None:
        await run(SqliteDatabase(str(tmp_path / "snapshot.db")))
        with closing(migrated_connection()) as connection:
            async with d1_environment(connection) as db:
                await run(db)
    anyio.run(both)


def test_migration_matches_schema() -> None:
    migration = (MIGRATIONS_DIR / "0017_support_conversations.sql").read_text(encoding="utf-8")
    assert ";\n\n".join(SUPPORT_SCHEMA) + ";" in migration


def test_limits_and_competing_revisions(tmp_path: Path) -> None:
    async def run(db: Database) -> None:
        await seed(db)
        service = support.SupportService(AuthService(db))
        await service.init_db()
        with patch.object(support, "now_seconds", return_value=1_800_000_000):
            plans = [await service.create("owner", request_id(), "other", f"Case {n}", "Start") for n in range(5)]
            with pytest.raises(support.SupportError) as error:
                await service.create("owner", request_id(), "other", "Extra", "Start")
            assert error.value.status == 429
            cid = str(plans[0]["id"])
            async def reply() -> int:
                try:
                    await service.add_message(cid, "owner", request_id(), "Reply", 1)
                    return 200
                except support.SupportError as exc:
                    return exc.status
            assert sorted(await asyncio.gather(reply(), reply())) == [200, 409]
            revision = 2
            for _ in range(24):
                await service.add_message(cid, "owner", request_id(), "Reply", revision)
                revision += 1
            with pytest.raises(support.SupportError) as error:
                await service.add_message(cid, "owner", request_id(), "Too many", revision)
            assert error.value.status == 429
    async def both() -> None:
        await run(SqliteDatabase(str(tmp_path / "limits.db")))
        with closing(migrated_connection()) as connection:
            async with d1_environment(connection) as db:
                await run(db)
    anyio.run(both)


def test_bounded_retention_and_missing_migration_fails_closed(tmp_path: Path) -> None:
    async def run(db: Database) -> None:
        await seed(db)
        await db.init_schema(SUPPORT_SCHEMA)
        now = 1_800_000_000
        for n in range(27):
            cid = f"case-{n}"
            await db.execute(
                "INSERT INTO support_conversations VALUES (?,?,?,?,?,?,?,?,?,?)",
                (cid, "owner", f"req-{n}", "hash", "other", "Subject",
                 "open" if n == 26 else "closed", 1, 1, now - support.RETENTION_SECONDS - 1),
            )
            await db.execute("INSERT INTO support_messages VALUES (?,?,?,?,?,?,?)",
                             (f"msg-{n}", cid, "req", "user", "Message", 1, 1))
        assert await support.prune_support_conversations(db, now) == 25
        assert await support.prune_support_conversations(db, now) == 1
        assert await support.prune_support_conversations(db, now) == 0
        assert await db.fetch_one("SELECT 1 FROM support_conversations WHERE id='case-26'")
        assert await db.fetch_one("SELECT 1 FROM support_messages WHERE conversation_id='case-0'") is None
        await account_deletion._prepare(AuthService(db))
        await db.execute("DROP TRIGGER require_support_message_account")
        with pytest.raises(account_deletion.DeletionUnavailableError):
            # Native _prepare reinstalls missing triggers; D1 must fail closed.
            await account_deletion._prepare(AuthService(db))

    async def both() -> None:
        with closing(migrated_connection()) as connection:
            async with d1_environment(connection) as db:
                await run(db)
    anyio.run(both)


def test_capacity_message_cap_and_admin_pagination(tmp_path: Path) -> None:
    async def run(db: Database) -> None:
        await seed(db)
        service = support.SupportService(AuthService(db))
        await service.init_db()
        for n in range(101):
            await db.execute(
                "INSERT INTO support_conversations VALUES (?,?,?,?,?,?,?,?,?,?)",
                (f"case-{n:03}", "owner" if n < 100 else "other", f"request-{n}", "hash",
                 "other", f"Subject {n}", "open" if n < 10 else "closed", 1, 1, n),
            )
        with pytest.raises(support.SupportError) as error:
            await service.create("owner", request_id(), "other", "New", "Message")
        assert error.value.status == 429
        assert len(await service.list("admin", True)) == 100
        assert len(await service.list("admin", True, 100)) == 1
        # Filtering precedes pagination, including older matching threads.
        await db.execute("INSERT INTO support_messages VALUES (?,?,?,?,?,?,?)",
                         ("older", "case-000", "older-request", "user", "Needs reply", 1, 1))
        assert len(await service.list("admin", True, needs_reply=True)) == 1
        assert (await service.list("admin", True, needs_reply=True))[0]["id"] == "case-000"
        assert len(await service.list("owner")) == 100
        for n in range(100):
            if n == 0:
                continue
            await db.execute(
                "INSERT INTO support_messages VALUES (?,?,?,?,?,?,?)",
                (f"msg-{n}", "case-000", f"request-{n}", "user", "Message", n + 1, 1),
            )
        with pytest.raises(support.SupportError) as error:
            await service.add_message("case-000", "admin", request_id(), "Too many", 1, True)
        assert error.value.status == 429
        assert await db.fetch_one("SELECT 1 FROM notifications WHERE kind='support_reply'") is None

    async def both() -> None:
        await run(SqliteDatabase(str(tmp_path / "capacity.db")))
        with closing(migrated_connection()) as connection:
            async with d1_environment(connection) as db:
                await run(db)
    anyio.run(both)


def test_routes_bind_account_origin_validate_and_hide_admin(
    friend_env: FriendEnv, monkeypatch: pytest.MonkeyPatch,
) -> None:
    from backend.routes import support as support_routes
    monkeypatch.setattr(support_routes, "auth_service", friend_env.auth)
    monkeypatch.setattr(support, "auth_service", friend_env.auth)
    anyio.run(support.support_service.init_db)
    with signed_in_client() as owner, signed_in_client("other@example.com") as other, \
            signed_in_client("admin@example.com") as admin:
        ids = [client.get("/api/auth/me").json()["user"]["id"] for client in (owner, other, admin)]
        async def promote() -> None:
            await friend_env.auth.database.execute("UPDATE users SET is_admin=1 WHERE id=?", (ids[2],))
            await friend_env.auth.database.execute(Path("migrations/0023_workflow_heartbeats.sql").read_text(encoding="utf-8"))
            await friend_env.auth.database.init_schema(WORKFLOW_SCHEMA)
            await friend_env.auth.database.execute("INSERT INTO workflow_heartbeats VALUES (?,?)", ("operational", 1_800_000_000))
            await check_heartbeats(friend_env.auth.database, 1_800_000_000)
        anyio.run(promote)
        for client, account_id in zip((owner, other, admin), ids, strict=True):
            client.headers.update({"X-Support-Account": account_id, "Origin": "http://testserver"})
        path = "/api/support/conversations"
        payload = {"requestId": request_id(), "category": "account", "subject": "Help", "message": "Details"}
        assert owner.post(path, json=payload, headers={"Origin": "https://evil.example"}).status_code == 403
        assert owner.post(path, json=payload, headers={"X-Support-Account": ids[1]}).status_code == 412
        assert owner.post(path, json={**payload, "message": "x" * 4001}).status_code == 422
        assert owner.post(path, json={**payload, "requestId": "invalid"}).status_code == 422
        assert owner.post(path, json={**payload, "extra": True}).status_code == 422
        created = owner.post(path, json=payload)
        assert created.status_code == 200 and created.headers["cache-control"] == "no-store"
        cid = created.json()["id"]
        assert "accountId" not in created.json()
        assert other.get(path + "/" + cid).status_code == 404
        assert owner.get("/api/support/admin/conversations").status_code == 404
        status_path = "/api/support/admin/workflow-status"
        assert owner.get(status_path).status_code == 404
        assert admin.get(status_path, headers={"X-Support-Account": ids[0]}).status_code == 412
        monkeypatch.setattr(support_routes, "now_seconds", lambda: 1_800_000_000)
        status = admin.get(status_path)
        assert status.status_code == 200 and status.headers["cache-control"] == "no-store"
        assert [(row["workflow"], row["outcome"]) for row in status.json()["workflows"]] == [
            ("operational", "fresh"), ("availability", "overdue"),
        ]
        assert status.json()["incidents"] == [{"workflow": "availability", "startedAt": 1_800_000_000,
                                               "initialOutcome": "overdue", "recoveredAt": None}]
        admin_path = "/api/support/admin/conversations"
        assert admin.get(admin_path).json()["conversations"][0]["accountId"] == ids[0]
        assert len(admin.get(admin_path, params={"needs_reply": "true"}).json()["conversations"]) == 1
        assert admin.post(admin_path + "/" + cid + "/messages", json={
            "requestId": request_id(), "message": "Reply", "revision": 1,
        }, headers={"Origin": "https://evil.example"}).status_code == 403
        answer = admin.post(admin_path + "/" + cid + "/messages", json={
            "requestId": request_id(), "message": "Reply", "revision": 1,
        })
        assert answer.status_code == 200 and answer.json()["messages"][-1]["author"] == "support"
        assert answer.json()["needsReply"] is False
        assert admin.get(admin_path, params={"needs_reply": "true"}).json()["conversations"] == []
        assert owner.get(path).headers["cache-control"] == "no-store"
        assert owner.post(path + "/" + cid + "/close", json={"revision": 2}).json()["status"] == "closed"
