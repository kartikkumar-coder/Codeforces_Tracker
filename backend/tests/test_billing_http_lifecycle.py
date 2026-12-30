"""Exercise signed billing routes and Stripe transport using an isolated HTTP fixture."""
import hashlib
import hmac
import json
from pathlib import Path
from types import SimpleNamespace
from urllib.parse import parse_qs

import httpx
import pytest
from fastapi import FastAPI

import backend.routes.billing as routes
import backend.services.billing_provider as provider
from backend.middleware import CurrentSession, require_user
from backend.services.auth import Account, Session, USERS_SCHEMA_SQL
from backend.services.billing import BillingService
from backend.services.billing_provider import BillingConfig
from backend.services.training_sync import TrainingSyncService
from backend.storage import SqliteDatabase
from d1_fakes import seed_accounts
from test_training_sync import goal, state


@pytest.mark.anyio
async def test_signed_checkout_lifecycle_over_http(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    config = BillingConfig("sk_test_fixture", "whsec_fixture", "https://tracker.example", 499, False)
    terms, refunds = "https://tracker.example.com/terms", "https://tracker.example.com/refunds"
    monkeypatch.setenv("BILLING_TERMS_URL", terms)
    monkeypatch.setenv("BILLING_REFUND_POLICY_URL", refunds)
    monkeypatch.setattr(routes, "billing_config", lambda: config)
    monkeypatch.setattr(routes, "checkout_enabled", lambda: True)
    monkeypatch.setattr(provider, "now_seconds", lambda: 1000)

    database = SqliteDatabase(str(tmp_path / "billing-http.db"))
    await database.init_schema((USERS_SCHEMA_SQL,))
    await seed_accounts(database, "a", "b")
    service = BillingService(database)
    await service.init_db()
    monkeypatch.setattr(routes, "billing_service", service)
    await TrainingSyncService(database).replace("a", "tourist", {
        **state(), "goal": goal(kind="topic", rating=None, topicId="graphs"),
    }, 0)

    requests: list[httpx.Request] = []
    session: dict = {}

    def stripe(request: httpx.Request) -> httpx.Response:
        nonlocal session
        requests.append(request)
        assert request.url.host == "api.stripe.com"
        assert request.headers["authorization"] == "Bearer sk_test_fixture"
        if request.method == "POST" and request.url.path == "/v1/checkout/sessions":
            fields = parse_qs(request.content.decode())
            assert fields["mode"] == ["payment"]
            assert fields["line_items[0][price_data][unit_amount]"] == ["499"]
            assert fields["line_items[0][price_data][currency]"] == ["usd"]
            assert fields["metadata[cf_account_id]"] == ["a"]
            assert request.headers["idempotency-key"].startswith("cf-report-")
            if len(requests) == 1:
                return httpx.Response(503)
            session = {"id": "cs_test_fixture", "url": "https://checkout.stripe.com/c/pay/fixture",
                       "livemode": False, "status": "open", "mode": "payment",
                       "metadata": {"cf_billing_token": fields["metadata[cf_billing_token]"][0],
                                    "cf_account_id": "a"}}
            return httpx.Response(200, json=session)
        if request.method == "GET" and request.url.path == "/v1/checkout/sessions/cs_test_fixture":
            return httpx.Response(200, json=session)
        if request.method == "GET" and request.url.path == "/v1/payment_intents/pi_test_fixture":
            return httpx.Response(200, json={"id": "pi_test_fixture", "livemode": False,
                                             "metadata": {"cf_tracker_report": "v1"}})
        raise AssertionError("Unexpected provider request")

    # Replace only the provider module's HTTP client, leaving the ASGI client intact.
    def provider_client(**kwargs):
        return httpx.AsyncClient(transport=httpx.MockTransport(stripe), **kwargs)

    monkeypatch.setattr(provider, "httpx", SimpleNamespace(AsyncClient=provider_client))
    current_id = "a"

    def current() -> CurrentSession:
        account = Account(id=current_id, email=f"{current_id}@example.test", is_admin=False, created_at=0)
        return CurrentSession(session=Session(id="fixture", account=account, expires_at=9999), account=account)

    app = FastAPI()
    app.include_router(routes.router)
    app.dependency_overrides[require_user] = current

    def signature(raw: bytes) -> str:
        digest = hmac.new(b"whsec_fixture", b"1000." + raw, hashlib.sha256).hexdigest()
        return "t=1000,v1=" + digest

    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:  # type: ignore[arg-type]
        headers = {"X-Billing-Account": "a", "Origin": config.origin}
        checkout = {"amountUsdCents": 499, "testMode": True, "handle": "tourist",
                    "termsUrl": terms, "refundPolicyUrl": refunds}
        assert (await client.post("/billing/checkout", headers=headers, json=checkout)).status_code == 503
        response = await client.post("/billing/checkout", headers=headers, json=checkout)
        assert response.status_code == 200
        assert response.json()["url"] == session["url"]
        assert requests[0].headers["idempotency-key"] == requests[1].headers["idempotency-key"]
        assert (await client.post("/billing/checkout", headers=headers, json=checkout)).status_code == 200
        assert len(requests) == 3 and requests[-1].method == "GET"

        paid = {**session, "status": "complete", "payment_status": "paid", "currency": "usd",
                "amount_total": 499, "payment_intent": "pi_test_fixture"}

        async def send(kind: str, obj: dict, created: int = 10, valid: bool = True) -> int:
            raw = json.dumps({"type": kind, "livemode": False, "created": created,
                              "data": {"object": {**obj, "livemode": False}}}).encode()
            return (await client.post("/billing/webhook", content=raw,
                                      headers={"stripe-signature": signature(raw) if valid else "invalid"})).status_code

        assert await send("checkout.session.completed", paid, valid=False) == 400
        assert not (await client.get("/billing/status", headers=headers)).json()["entitled"]
        assert await send("checkout.session.completed", paid) == 200
        assert await send("checkout.session.completed", paid) == 200
        assert (await client.get("/billing/status", headers=headers)).json()["entitled"]
        assert (await client.get("/billing/reports/tourist", headers=headers)).status_code == 200
        current_id = "b"
        assert (await client.get("/billing/reports/tourist", headers=headers)).status_code == 412
        assert (await client.get("/billing/reports/tourist", headers={"X-Billing-Account": "b"})).status_code == 403
        current_id = "a"
        charge = {"payment_intent": "pi_test_fixture", "refunded": False, "amount": 499, "amount_refunded": 100}
        assert await send("charge.refunded", charge, 11) == 200
        assert (await client.get("/billing/status", headers=headers)).json()["entitled"]
        dispute = {"id": "dp_test_fixture", "payment_intent": "pi_test_fixture", "status": "needs_response"}
        assert await send("charge.dispute.created", dispute, 12) == 200
        status = (await client.get("/billing/status", headers=headers)).json()
        assert not status["entitled"] and status["reviewRequired"]
        assert await send("charge.dispute.closed", {**dispute, "status": "won"}, 13) == 200
        assert (await client.get("/billing/status", headers=headers)).json()["entitled"]
        assert await send("charge.refunded", {**charge, "refunded": True, "amount_refunded": 499}, 14) == 200
        assert not (await client.get("/billing/status", headers=headers)).json()["entitled"]
        assert (await client.get("/billing/reports/tourist", headers=headers)).status_code == 403
