"""Account deletion is reauthenticated, atomic and isolated across both adapters."""
from __future__ import annotations

import sqlite3
import json
import time
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

import anyio
import pytest

from backend.services import account_deletion, billing, password_reset
from backend.services.account_deletion_schema import ACCOUNT_REMOVAL_SCHEMA, OWNED_TABLES
from backend.services.auth import AuthService
from backend.services.billing_provider import BillingConfig
from backend.storage import Database, SqliteDatabase, Statement
from d1_fakes import MIGRATIONS_DIR, d1_environment, migrated_connection
from friend_api_fakes import FriendEnv, PASSWORD, signed_in_client


def test_migration_matches_runtime_triggers() -> None:
    migration = (MIGRATIONS_DIR / "0013_account_removal.sql").read_text(encoding="utf-8")
    assert ";\n\n".join(ACCOUNT_REMOVAL_SCHEMA) + ";" in migration


async def exercise(database: Database) -> None:
    auth = AuthService(database)
    await auth.init_db()
    owner = await auth.register("owner@example.com", PASSWORD)
    other = await auth.register("other@example.com", PASSWORD)
    session = await auth.login(owner.email, PASSWORD)
    other_session = await auth.login(other.email, PASSWORD)
    await account_deletion._prepare(auth)
    issued = await password_reset.issue_token(auth, owner.email)
    assert issued

    # Each statement can be replayed after deletion to verify orphan protection.
    inserts = (
        Statement("INSERT INTO saved_handles VALUES (?,?,?,?)", (owner.id, "tourist", "tourist", 1)),
        Statement("INSERT INTO user_preferences VALUES (?,?,?,?,?,?)", (owner.id, "dark", "default", "meridian", "full", 1)),
        Statement("INSERT INTO friends VALUES (?,?,?,?)", (owner.id, "tourist", "tourist", 1)),
        Statement("INSERT INTO practice_queue VALUES (?,?,?,?,?,?,?,?)", (owner.id, "tourist", 1, "A", "Problem", 1, 1, 2)),
        Statement("INSERT INTO practice_activity VALUES (?,?,?,?,?,?)", (owner.id, "tourist", 2, "A", "saved", 1)),
        Statement("INSERT INTO notification_preferences(user_id,updated_at) VALUES (?,?)", (owner.id, 1)),
        Statement("INSERT INTO practice_reminder_preferences(user_id) VALUES (?)", (owner.id,)),
        Statement("INSERT INTO notifications(id,user_id,kind,title,body,href,created_at) VALUES (?,?,?,?,?,?,?)",
                  ("notice-a", owner.id, "test", "title", "body", "/", 1)),
        Statement("INSERT INTO training_sync VALUES (?,?,?,?)", (owner.id, "tourist", 1, '{}')),
        Statement("INSERT INTO billing_checkouts VALUES (?,?,?,?,?,?,?,?,?)",
                  ("token-a", owner.id, 1, 9_000_000_000, 499, 0, "pending", None, None)),
        Statement("INSERT INTO billing_purchases VALUES (?,?,?,?,?)", ("pi_a", owner.id, "cs_a", 499, 0)),
        Statement("INSERT INTO billing_limits VALUES (?,?,?,?)", (owner.id, "checkout", 1, 1)),
    )
    for statement in inserts:
        await database.execute(statement.sql, statement.params)
    await database.execute("INSERT INTO saved_handles VALUES (?,?,?,?)", (other.id, "other", "other", 1))
    await database.execute("INSERT INTO billing_restrictions VALUES (?,?,?)", ("pi_a", 0, 1))
    await database.execute("INSERT INTO billing_disputes VALUES (?,?,?,?,?,?)", ("dp_a", "pi_a", 0, 1, 1, 1))
    await database.execute(
        """INSERT INTO study_challenges(id,owner_id,owner_friend_key,topic_id,owner_target,owner_completed,
           invite_expires,created_at,peer_id) VALUES (?,?,?,?,?,?,?,?,?)""",
        ("challenge-a", owner.id, "tourist", "graphs", 2, 0, 10, 1, other.id),
    )
    assert await account_deletion.delete_account(auth, owner.id, session.id, "wrong") == "invalid"
    assert await account_deletion.delete_account(auth, owner.id, session.id, PASSWORD) == "pending"
    await database.execute("UPDATE billing_checkouts SET state='expired' WHERE token='token-a'")

    # An error in a cleanup trigger rolls back the user and every prior deletion.
    await database.execute("""CREATE TRIGGER fail_cleanup BEFORE DELETE ON notifications BEGIN
                           SELECT RAISE(ABORT, 'fixture failure'); END""")
    with pytest.raises(sqlite3.IntegrityError):
        await account_deletion.delete_account(auth, owner.id, session.id, PASSWORD)
    assert await database.fetch_one("SELECT id FROM users WHERE id=?", (owner.id,))
    assert await database.fetch_one("SELECT user_id FROM saved_handles WHERE user_id=?", (owner.id,))
    await database.execute("DROP TRIGGER fail_cleanup")
    assert await account_deletion.delete_account(auth, owner.id, session.id, PASSWORD) == "deleted"
    for table in OWNED_TABLES:
        assert await database.fetch_one(f"SELECT 1 FROM {table} WHERE user_id=?", (owner.id,)) is None
    assert await database.fetch_one("SELECT id FROM study_challenges WHERE owner_id=? OR peer_id=?", (owner.id, owner.id)) is None
    assert await database.fetch_one("SELECT 1 FROM billing_restrictions WHERE payment_intent='pi_a'")
    assert await database.fetch_one("SELECT 1 FROM billing_disputes WHERE payment_intent='pi_a'")
    assert await auth.resolve_session(session.token or "") is None
    assert await auth.resolve_session(other_session.token or "") is not None
    assert await database.fetch_one("SELECT 1 FROM saved_handles WHERE user_id=?", (other.id,))
    assert not await password_reset.reset_password(auth, issued[1], "new secure password")
    for statement in inserts:
        with pytest.raises(sqlite3.IntegrityError):
            await database.execute(statement.sql, statement.params)


def test_deletion_sqlite_and_d1(tmp_path: Path) -> None:
    async def run() -> None:
        await exercise(SqliteDatabase(str(tmp_path / "accounts.db")))
        with closing(migrated_connection()) as connection:
            async with d1_environment(connection) as database:
                await exercise(database)
    anyio.run(run)


async def exercise_abandoned_checkout(database: Database) -> None:
    auth = AuthService(database)
    await auth.init_db()
    owner = await auth.register("checkout@example.com", PASSWORD)
    session = await auth.login(owner.email, PASSWORD)
    await account_deletion._prepare(auth)
    now = int(time.time())
    await database.execute(
        "INSERT INTO billing_checkouts VALUES (?,?,?,?,?,?,?,?,?)",
        ("fixture", owner.id, now - 1000, now - 299, 499, 0, "pending", None, None),
    )
    # Even an unsaved attempt is protected through the grace period.
    with patch.object(account_deletion, "now_seconds", return_value=now):
        assert await account_deletion.delete_account(auth, owner.id, session.id, PASSWORD) == "pending"
        await database.execute("UPDATE billing_checkouts SET expires_at=? WHERE token='fixture'", (now - 301,))
        # A known provider session must be reconciled even after its expiry.
        await database.execute("UPDATE billing_checkouts SET session_id='cs_test_123' WHERE token='fixture'")
        assert await account_deletion.delete_account(auth, owner.id, session.id, PASSWORD) == "pending"
        await database.execute("UPDATE billing_checkouts SET session_id=NULL, checkout_url='https://checkout.stripe.com/' "
                               "WHERE token='fixture'")
        assert await account_deletion.delete_account(auth, owner.id, session.id, PASSWORD) == "pending"
    await database.execute("DELETE FROM billing_checkouts WHERE token='fixture'")

    # A provider response arriving after deletion must not redirect to an
    # untracked checkout. A later signed webhook cannot recreate the purchase.
    snapshot = {"version": 1, "training": {"version": 1, "minutes": 60, "cards": [], "dismissed": [],
                "journal": [], "plan": None}, "target": None, "adaptive": False,
                "goal": {"kind": "topic", "rating": None, "topicId": "graphs", "weeklyMinutes": 60, "updatedAt": 1}}
    await database.execute("INSERT INTO training_sync VALUES (?,?,?,?)", (owner.id, "tourist", 1, json.dumps(snapshot)))
    service = billing.BillingService(database)
    config = BillingConfig("sk_test_example", "whsec_example", "https://tracker.example", 499, False)
    started, release = anyio.Event(), anyio.Event()
    fields_seen: dict[str, str] = {}
    errors: list[int] = []

    async def delayed_provider(config: BillingConfig, method: str, path: str,
                               fields: dict[str, str] | None = None, idempotency: str | None = None) -> dict:
        assert method == "POST" and fields is not None
        fields_seen.update(fields)
        started.set()
        await release.wait()
        return {"id": "cs_test_123", "url": "https://checkout.stripe.com/c/pay/test", "livemode": False}

    async def checkout() -> None:
        try:
            await service.checkout(owner.id, config, "tourist")
        except billing.BillingError as exc:
            errors.append(exc.status)

    with patch.object(billing, "stripe_request", delayed_provider):
        async with anyio.create_task_group() as group:
            group.start_soon(checkout)
            await started.wait()
            await database.execute("UPDATE billing_checkouts SET expires_at=? WHERE user_id=?", (now - 301, owner.id))
            with patch.object(account_deletion, "now_seconds", return_value=now):
                assert await account_deletion.delete_account(auth, owner.id, session.id, PASSWORD) == "deleted"
            release.set()
    assert errors == [409]
    await service.apply_checkout({
        "id": "cs_test_123", "livemode": False, "mode": "payment", "payment_status": "paid",
        "currency": "usd", "amount_total": 499, "payment_intent": "pi_test_123",
        "metadata": {"cf_billing_token": fields_seen["metadata[cf_billing_token]"], "cf_account_id": owner.id},
    }, False)
    assert await database.fetch_one("SELECT 1 FROM billing_purchases WHERE user_id=?", (owner.id,)) is None
    assert await database.fetch_one("SELECT 1 FROM billing_checkouts WHERE user_id=?", (owner.id,)) is None


def test_abandoned_checkout_deletion_and_late_provider_response(tmp_path: Path) -> None:
    async def run() -> None:
        await exercise_abandoned_checkout(SqliteDatabase(str(tmp_path / "abandoned.db")))
        with closing(migrated_connection()) as connection:
            async with d1_environment(connection) as database:
                await exercise_abandoned_checkout(database)
    anyio.run(run)


def test_password_reset_or_logout_during_reauthentication_preserves_account(tmp_path: Path) -> None:
    async def run() -> None:
        auth = AuthService(str(tmp_path / "race.db"))
        await auth.init_db()
        owner = await auth.register("race@example.com", PASSWORD)
        session = await auth.login(owner.email, PASSWORD)
        original_verify = account_deletion.verify_password

        async def verify_then_logout(password: str, stored: str) -> bool:
            valid = await original_verify(password, stored)
            await auth.logout(session.id)
            return valid

        with patch.object(account_deletion, "verify_password", verify_then_logout):
            assert await account_deletion.delete_account(auth, owner.id, session.id, PASSWORD) == "changed"
        assert await auth.database.fetch_one("SELECT id FROM users WHERE id=?", (owner.id,))
        session = await auth.login(owner.email, PASSWORD)
        issued = await password_reset.issue_token(auth, owner.email)
        assert issued

        async def verify_then_reset(password: str, stored: str) -> bool:
            valid = await original_verify(password, stored)
            assert await password_reset.reset_password(auth, issued[1], "replacement password")
            return valid

        with patch.object(account_deletion, "verify_password", verify_then_reset):
            assert await account_deletion.delete_account(auth, owner.id, session.id, PASSWORD) == "changed"
        assert await auth.database.fetch_one("SELECT id FROM users WHERE id=?", (owner.id,))
    anyio.run(run)


def test_missing_migration_and_legacy_friends_fail_closed(tmp_path: Path) -> None:
    async def run() -> None:
        with closing(migrated_connection()) as connection:
            async with d1_environment(connection) as database:
                auth = AuthService(database)
                owner = await auth.register("d1@example.com", PASSWORD)
                session = await auth.login(owner.email, PASSWORD)
                await database.execute("DROP TRIGGER require_account_sessions")
                with pytest.raises(account_deletion.DeletionUnavailableError):
                    await account_deletion.delete_account(auth, owner.id, session.id, PASSWORD)
                assert await database.fetch_one("SELECT id FROM users WHERE id=?", (owner.id,))
        auth = AuthService(str(tmp_path / "legacy.db"))
        await auth.init_db()
        owner = await auth.register("legacy@example.com", PASSWORD)
        session = await auth.login(owner.email, PASSWORD)
        await auth.database.execute("CREATE TABLE friends(owner_handle TEXT, friend_handle TEXT)")
        with pytest.raises(account_deletion.DeletionUnavailableError):
            await account_deletion.delete_account(auth, owner.id, session.id, PASSWORD)
        assert await auth.database.fetch_one("SELECT id FROM users WHERE id=?", (owner.id,))
    anyio.run(run)


def test_route_requires_session_password_confirmation_and_account_match(friend_env: FriendEnv) -> None:
    with signed_in_client() as client, signed_in_client("other@example.com") as other:
        account_id = client.get("/api/auth/me").json()["user"]["id"]
        headers = {"X-Account-Id": account_id}
        body = {"password": PASSWORD, "confirmation": "DELETE"}
        assert client.post("/api/auth/delete-account", headers={"X-Account-Id": ""}, json=body).status_code == 412
        assert client.post("/api/auth/delete-account", headers=headers, json={**body, "confirmation": "delete"}).status_code == 422
        assert client.post("/api/auth/delete-account", headers=headers, json={**body, "password": "wrong"}).status_code == 403
        assert client.post("/api/auth/delete-account", headers=headers, json=body).status_code == 204
        assert client.get("/api/auth/me").status_code == 401
        assert other.get("/api/auth/me").status_code == 200
        assert client.post("/api/auth/login", json={"email": "owner@example.com", "password": PASSWORD}).status_code == 401
