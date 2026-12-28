"""Controlled payment, entitlement and report regression tests. No external calls."""
from __future__ import annotations

import hashlib
import hmac
import json
from contextlib import closing
from pathlib import Path
from types import SimpleNamespace

import anyio
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import backend.routes.billing as routes
import backend.services.billing as billing
from backend.middleware import CurrentSession, require_user
from backend.services.auth import Account, Session
from backend.services.billing import BillingError, BillingService
from backend.services.billing_provider import BillingConfig, billing_config, checkout_url, verify_webhook
from backend.services import support_contact
from backend.services.practice_report import _calendar_text, _fold_calendar_line, practice_calendar, practice_report
from backend.services.training_sync import TrainingSyncService
from backend.storage import Database, SqliteDatabase
from d1_fakes import d1_environment, migrated_connection, seed_accounts
from test_training_sync import goal, review_history, state

CONFIG = BillingConfig("sk_test_example", "whsec_example", "https://tracker.example", 499, False)


def signed(raw: bytes, timestamp: int = 1000) -> str:
    digest = hmac.new(b"whsec_example", str(timestamp).encode() + b"." + raw, hashlib.sha256).hexdigest()
    return f"t={timestamp},v1={digest}"


def test_config_and_signature_fail_closed(monkeypatch: pytest.MonkeyPatch) -> None:
    for key in ("STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "BILLING_PUBLIC_URL", "BILLING_AMOUNT_USD_CENTS"):
        monkeypatch.delenv(key, raising=False)
    assert billing_config() is None
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_example")
    monkeypatch.setenv("STRIPE_WEBHOOK_SECRET", "whsec_example")
    monkeypatch.setenv("BILLING_PUBLIC_URL", "https://tracker.example")
    monkeypatch.setenv("BILLING_AMOUNT_USD_CENTS", "499")
    assert billing_config() == CONFIG
    for origin in ("http://tracker.example", "https://tracker.example/path", "https://a@tracker.example"):
        monkeypatch.setenv("BILLING_PUBLIC_URL", origin)
        assert billing_config() is None
    raw = b'{"test":true}'
    signature = signed(raw)
    assert verify_webhook(raw, signature, CONFIG.webhook_secret, now=1001)
    assert verify_webhook(raw, signature + ",v1=" + "0" * 64, CONFIG.webhook_secret, now=1001)
    assert not verify_webhook(raw + b" ", signature, CONFIG.webhook_secret, now=1001)
    assert not verify_webhook(raw, signature, CONFIG.webhook_secret, now=1301)
    assert not verify_webhook(raw, signature + ",t=1000", CONFIG.webhook_secret, now=1001)
    assert checkout_url("https://checkout.stripe.com/c/pay/test")
    for url in ("https://checkout.stripe.com.evil.test/", "https://user@checkout.stripe.com/",
                "http://checkout.stripe.com/", "javascript:alert(1)"):
        assert checkout_url(url) is None


async def exercise(database: Database, monkeypatch: pytest.MonkeyPatch) -> None:
    from backend.services.auth import USERS_SCHEMA_SQL

    await database.init_schema((USERS_SCHEMA_SQL,))
    await database.execute("INSERT INTO users(id,email,password_hash,created_at) VALUES (?,?,?,?)",
                           ("a", "a@example.test", "hash", 0))
    await seed_accounts(database, "b")
    service = BillingService(database)
    await service.init_db()
    assert (await service.allow_action("a", "confirm", 2))[0]
    assert (await service.allow_action("a", "confirm", 2))[0]
    assert not (await service.allow_action("a", "confirm", 2))[0]
    assert (await service.allow_action("b", "confirm", 2))[0]
    assert (await service.allow_action("a", "checkout", 2))[0]
    sync = TrainingSyncService(database)
    await sync.replace("a", "Tourist", {**state(reviewHistory=review_history()), "goal": goal()}, 0)
    await sync.replace("b", "Other", state(), 0)
    calls: dict[str, dict] = {}
    sessions: dict[str, dict] = {}

    async def provider(config: BillingConfig, method: str, path: str,
                       fields: dict[str, str] | None = None, idempotency: str | None = None) -> dict:
        if method == "GET":
            if "/payment_intents/" in path:
                intent = path.rsplit("/", 1)[1]
                return {"id": intent, "livemode": config.live,
                        "metadata": {"cf_tracker_report": "v1"} if intent == "pi_test_123" else {}}
            return sessions[path.rsplit("/", 1)[1]]
        assert fields and idempotency
        await anyio.sleep(0)
        calls[idempotency] = fields
        sid = "cs_" + ("live_" if config.live else "test_") + idempotency[-12:]
        sessions[sid] = {"id": sid, "url": "https://checkout.stripe.com/c/pay/test", "livemode": config.live,
                         "status": "open", "metadata": {"cf_billing_token": fields["metadata[cf_billing_token]"],
                         "cf_account_id": fields["metadata[cf_account_id]"]}}
        return sessions[sid]

    monkeypatch.setattr(billing, "stripe_request", provider)
    urls: list[str] = []

    async def checkout() -> None:
        urls.append(await service.checkout("a", CONFIG))

    async with anyio.create_task_group() as group:
        group.start_soon(checkout)
        group.start_soon(checkout)
    assert len(calls) == 1 and len(set(urls)) == 1
    fields = next(iter(calls.values()))
    token = fields["metadata[cf_billing_token]"]
    sid = next(iter(sessions))
    obj = {"id": sid, "livemode": False, "mode": "payment", "payment_status": "paid",
           "currency": "usd", "amount_total": 499, "payment_intent": "pi_test_123",
           "metadata": {"cf_billing_token": token, "cf_account_id": "a"}}
    event = {"type": "checkout.session.completed", "livemode": False, "created": 10, "data": {"object": obj}}
    await service.apply_event({**event, "livemode": True}, CONFIG)
    await service.apply_event({**event, "data": {"object": {**obj, "amount_total": 1}}}, CONFIG)
    assert not await service.entitled("a", False)
    # A lost webhook can be recovered from the authenticated provider response.
    sessions[sid] = {**obj, "status": "complete"}
    await service.confirm("a", CONFIG)
    await service.apply_event(event, CONFIG)
    await service.apply_event(event, CONFIG)
    assert await service.entitled("a", False)
    assert not await service.entitled("a", True)
    assert not await service.entitled("b", False)
    assert await service.profiles("a") == ["tourist"]
    with pytest.raises(BillingError):
        await service.checkout("a", CONFIG)
    with pytest.raises(BillingError):
        await service.checkout("unknown", CONFIG)

    async def restriction(kind: str, created: int, status: str = "", dispute: str = "dp_test_1",
                          refunded: bool = False, intent: str = "pi_test_123") -> None:
        await service.apply_event({"type": kind, "livemode": False, "created": created,
                                   "data": {"object": {"id": dispute, "livemode": False,
                                                       "payment_intent": intent, "status": status,
                                                       "amount_refunded": 1, "refunded": refunded}}}, CONFIG)

    await restriction("charge.dispute.closed", 20, "won")
    await restriction("charge.dispute.created", 19)
    assert await service.entitled("a", False)
    await restriction("charge.dispute.created", 21)
    assert not await service.entitled("a", False)
    with pytest.raises(BillingError):
        await service.checkout("a", CONFIG)
    await restriction("charge.dispute.closed", 22, "won")
    assert await service.entitled("a", False)
    await restriction("charge.dispute.created", 23, dispute="du_test_2")
    await restriction("charge.dispute.closed", 24, "warning_closed", dispute="du_test_2")
    assert await service.entitled("a", False)
    await restriction("charge.dispute.created", 25, dispute="du_test_3")
    await restriction("charge.dispute.closed", 26, "won", dispute="dp_test_1")
    assert not await service.entitled("a", False)
    await restriction("charge.dispute.closed", 27, "lost", dispute="du_test_3")
    await restriction("charge.refunded", 28)
    assert await service.purchase_exists("a", False)
    await restriction("charge.refunded", 29, refunded=True, intent="pi_unrelated")
    assert await database.fetch_one("SELECT payment_intent FROM billing_restrictions WHERE payment_intent=?",
                                    ("pi_unrelated",)) is None
    await restriction("charge.refunded", 30, refunded=True)
    await service.apply_event(event, CONFIG)
    assert not await service.entitled("a", False)
    assert not await service.purchase_exists("a", False)
    # A pending test checkout never blocks a live checkout for the same account.
    await service.checkout("b", CONFIG)
    live_config = BillingConfig("sk_live_example", "whsec_example", "https://tracker.example", 499, True)
    await service.checkout("b", live_config)
    assert await service.has_pending("b", False) and await service.has_pending("b", True)
    # A refund delivered before completion must still prevent later access.
    await restriction("charge.refunded", 31, refunded=True)
    await service.apply_event(event, CONFIG)
    assert not await service.entitled("a", False)
    await database.execute("DELETE FROM users WHERE id=?", ("a",))
    assert await database.fetch_one("SELECT token FROM billing_checkouts WHERE user_id=?", ("a",)) is None
    assert await database.fetch_one("SELECT payment_intent FROM billing_purchases WHERE user_id=?", ("a",)) is None


def test_sqlite_and_d1_payment_lifecycle(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    anyio.run(exercise, SqliteDatabase(str(tmp_path / "billing.db")), monkeypatch)

    async def d1() -> None:
        with closing(migrated_connection()) as connection:
            async with d1_environment(connection) as database:
                await exercise(database, monkeypatch)

    anyio.run(d1)


async def checkout_changes_during_provider_call(database: Database, monkeypatch: pytest.MonkeyPatch) -> None:
    """A deleted account or expired checkout must not receive a payment URL."""
    from backend.services.auth import USERS_SCHEMA_SQL

    await database.init_schema((USERS_SCHEMA_SQL,))
    await seed_accounts(database, "deleted", "expired")
    service = BillingService(database)
    sync = TrainingSyncService(database)
    for user in ("deleted", "expired"):
        await sync.replace(user, "tourist", state(), 0)

    async def provider(config: BillingConfig, method: str, path: str,
                       fields: dict[str, str] | None = None, idempotency: str | None = None) -> dict:
        assert method == "POST" and fields
        user = fields["metadata[cf_account_id]"]
        if user == "deleted":
            await database.execute("DELETE FROM users WHERE id=?", (user,))
        else:
            await database.execute("UPDATE billing_checkouts SET state='expired' WHERE user_id=?", (user,))
        return {"id": "cs_test_race", "url": "https://checkout.stripe.com/c/pay/test", "livemode": config.live}

    monkeypatch.setattr(billing, "stripe_request", provider)
    for user in ("deleted", "expired"):
        with pytest.raises(BillingError) as error:
            await service.checkout(user, CONFIG)
        assert error.value.status == 409


def test_checkout_rechecks_local_state_before_redirect(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    anyio.run(checkout_changes_during_provider_call, SqliteDatabase(str(tmp_path / "race.db")), monkeypatch)

    async def d1() -> None:
        with closing(migrated_connection()) as connection:
            async with d1_environment(connection) as database:
                await checkout_changes_during_provider_call(database, monkeypatch)

    anyio.run(d1)


def test_report_uses_only_synced_evidence_and_omits_notes() -> None:
    entry = {"id": "one", "topicId": "graphs", "category": "Approach", "note": "private secret note",
             "resolved": False, "createdAt": 100, "updatedAt": 100}
    report = practice_report("tourist", {**state(journal=[entry], reviewHistory=review_history()), "goal": goal()},
                             3, 1000)
    assert "Graphs" in report and "Reach rating 1400" in report
    assert "100%" in report and "Reviews in the last 28 days: 1" in report
    assert "private secret note" not in report
    assert "self-reported" in report
    assert "### Week 4" in report and "Study (20 min)" in report
    assert "Review (20 min)" in report and "Practice (80 min)" in report
    assert "Restate the input" not in report
    assert "No recent reviews" in practice_report("empty", state(), 1, 1000)


def test_report_links_lessons_and_distinct_due_reviews_without_unsafe_origins() -> None:
    cards = [{"problem": {"contestId": contest, "index": "A", "name": "Example"},
              "topicId": "graphs", "source": "manual", "stage": 0, "dueAt": contest,
              "lastReviewedAt": None, "revision": 0} for contest in (200, 300)]
    report = practice_report("tourist", state(cards=cards), 2, 1000, "https://tracker.example")
    assert report.count("https://tracker.example/topics/graphs/") == 4
    assert report.count("https://codeforces.com/contest/200/problem/A") == 3
    assert report.count("https://codeforces.com/contest/300/problem/A") == 2
    unsafe = practice_report("tourist", state(cards=cards), 2, 1000, "https://bad.example)/unsafe")
    assert "bad.example" not in unsafe


def test_calendar_matches_report_and_keeps_private_notes_out() -> None:
    entry = {"id": "one", "topicId": "graphs", "category": "Approach", "note": "private journal text",
             "resolved": False, "createdAt": 100, "updatedAt": 100}
    cards = [{"problem": {"contestId": contest, "index": "A", "name": "Example"}, "topicId": "graphs",
              "source": "manual", "stage": 0, "dueAt": contest, "lastReviewedAt": None, "revision": 0}
             for contest in (200, 300)]
    document = {**state(cards=cards, journal=[entry]), "goal": goal()}
    now = 1_767_225_600_000  # 2026-01-01 UTC
    calendar = practice_calendar("Tourist", document, 2, now, "account-private-id")
    unfolded = calendar.replace("\r\n ", "")
    report = practice_report("Tourist", document, 2, now)
    assert calendar.endswith("END:VCALENDAR\r\n") and calendar.count("BEGIN:VEVENT") == 4
    assert "DTSTART;VALUE=DATE:20260101" in unfolded and "DTSTART;VALUE=DATE:20260122" in unfolded
    assert "DTEND;VALUE=DATE:20260102" in unfolded
    assert "private journal text" not in calendar and "account-private-id" not in calendar and "Tourist" not in calendar
    assert "https://codeforces.com/contest/200/problem/A" in unfolded
    assert "https://codeforces.com/contest/300/problem/A" in unfolded
    assert "Study (20 min)" in unfolded and "Practice (80 min)" in report
    assert all(len(line.encode("utf-8")) <= 75 for line in calendar.split("\r\n"))
    assert practice_calendar("Tourist", document, 2, now, "account-private-id") == calendar
    assert practice_calendar("Tourist", document, 2, now, "other-account") != calendar
    assert _calendar_text("a, b; c\\d\ne") == "a\\, b\\; c\\\\d\\ne"
    folded = _fold_calendar_line("DESCRIPTION:" + "é" * 80)
    assert folded.replace("\r\n ", "") == "DESCRIPTION:" + "é" * 80
    assert all(len(line.encode("utf-8")) <= 75 for line in folded.split("\r\n"))


def test_webhook_and_private_routes_require_verified_account(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    from backend.services.auth import USERS_SCHEMA_SQL

    service = BillingService(SqliteDatabase(str(tmp_path / "routes.db")))
    anyio.run(service.database.init_schema, (USERS_SCHEMA_SQL,))
    monkeypatch.setattr(routes, "billing_service", service)
    monkeypatch.setattr(routes, "billing_config", lambda: CONFIG)
    monkeypatch.setattr(routes, "checkout_enabled", lambda: True)
    monkeypatch.setattr(routes, "verify_webhook", lambda raw, signature, secret: signature == "valid")
    app = FastAPI()
    app.include_router(routes.router)
    account = Account(id="a", email="a@example.test", is_admin=False, created_at=0, last_login_at=None)
    session = Session(id="s", account=account, expires_at=100)
    app.dependency_overrides[require_user] = lambda: CurrentSession(session=session, account=account)
    with TestClient(app) as client:
        assert client.get("/billing/offer").json() == {"available": True, "amountUsdCents": 499, "testMode": True}
        assert client.get("/billing/status").status_code == 412
        assert client.get("/billing/status", headers={"X-Billing-Account": "b"}).status_code == 412
        assert client.post("/billing/checkout", headers={"X-Billing-Account": "a", "Origin": "https://evil.test"}).status_code == 403
        assert client.get("/billing/reports/tourist", headers={"X-Billing-Account": "a"}).status_code == 403
        assert client.get("/billing/reports/tourist/calendar", headers={"X-Billing-Account": "a"}).status_code == 403
        assert client.get("/billing/reports/tourist/calendar", headers={"X-Billing-Account": "b"}).status_code == 412
        assert client.post("/billing/webhook", content=b"{}").status_code == 400
        assert client.post("/billing/webhook", content=json.dumps({"livemode": True}),
                           headers={"Stripe-Signature": "valid"}).status_code == 400
        assert client.post("/billing/webhook", content=b"x" * 262145,
                           headers={"Stripe-Signature": "valid"}).status_code == 413
        async def seed() -> None:
            await service.init_db()
            sync = TrainingSyncService(service.database)
            await sync.replace("a", "Tourist", state(reviewHistory=review_history()), 0)
            await sync.replace("b", "Other", state(), 0)
            await service.database.execute(
                "INSERT INTO billing_purchases(payment_intent,user_id,session_id,amount,live) VALUES (?,?,?,?,?)",
                ("pi_test_seed", "a", "cs_test_seed", 499, 0),
            )
        anyio.run(seed)
        headers = {"X-Billing-Account": "a"}
        assert client.get("/billing/status", headers=headers).json()["entitled"] is True
        report = client.get("/billing/reports/tourist", headers=headers)
        assert report.status_code == 200 and "Practice report for tourist" in report.text
        assert report.headers["cache-control"] == "no-store"
        assert client.get("/billing/reports/other", headers=headers).status_code == 404
        calendar = client.get("/billing/reports/tourist/calendar", headers=headers)
        assert calendar.status_code == 200 and calendar.text.count("BEGIN:VEVENT") == 4
        assert calendar.headers["cache-control"] == "no-store"
        assert calendar.headers["content-type"].startswith("text/calendar")
        assert client.get("/billing/reports/other/calendar", headers=headers).status_code == 404


def test_new_checkout_requires_public_support_without_blocking_existing_access(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    from backend.services.auth import USERS_SCHEMA_SQL

    service = BillingService(SqliteDatabase(str(tmp_path / "support-gate.db")))
    anyio.run(service.database.init_schema, (USERS_SCHEMA_SQL,))

    async def seed() -> None:
        await service.init_db()
        await TrainingSyncService(service.database).replace("a", "Tourist", state(), 0)
        await service.database.execute(
            "INSERT INTO billing_purchases(payment_intent,user_id,session_id,amount,live) VALUES (?,?,?,?,?)",
            ("pi_test_seed", "a", "cs_test_seed", 499, 0),
        )

    anyio.run(seed)
    monkeypatch.setattr(routes, "billing_service", service)
    monkeypatch.setattr(routes, "billing_config", lambda: CONFIG)
    monkeypatch.setattr(routes, "verify_webhook", lambda raw, signature, secret: True)
    monkeypatch.setattr(support_contact, "get_request_environment", lambda: None)
    monkeypatch.setenv("BILLING_CHECKOUT_ENABLED", "true")
    checkout_calls: list[str] = []

    async def fixture_checkout(user_id: str, config: BillingConfig) -> str:
        checkout_calls.append(user_id)
        return "https://checkout.stripe.com/c/pay/fixture"

    monkeypatch.setattr(service, "checkout", fixture_checkout)
    app = FastAPI()
    app.include_router(routes.router)
    account = Account(id="a", email="a@example.test", is_admin=False, created_at=0, last_login_at=None)
    session = Session(id="s", account=account, expires_at=100)
    app.dependency_overrides[require_user] = lambda: CurrentSession(session=session, account=account)
    with TestClient(app) as client:
        for email in ("", "invalid", "help@example.com?subject=bad"):
            monkeypatch.setattr(support_contact, "get_settings", lambda email=email: SimpleNamespace(support_public_email=email))
            assert client.get("/billing/offer").json()["available"] is False
            assert client.post("/billing/checkout", headers={"X-Billing-Account": "a", "Origin": CONFIG.origin}).status_code == 503
            headers = {"X-Billing-Account": "a"}
            assert client.get("/billing/status", headers=headers).json()["entitled"] is True
            assert client.get("/billing/reports/tourist", headers=headers).status_code == 200
            assert client.get("/billing/reports/tourist/calendar", headers=headers).status_code == 200
            assert client.post("/billing/webhook", json={"livemode": False, "type": "ignored"}).status_code == 200
        assert checkout_calls == []
        monkeypatch.setattr(support_contact, "get_settings", lambda: SimpleNamespace(support_public_email="help@example.com"))
        assert client.get("/billing/offer").json()["available"] is True
        response = client.post("/billing/checkout", headers={"X-Billing-Account": "a", "Origin": CONFIG.origin})
        assert response.status_code == 200
        assert checkout_calls == ["a"]
