"""Exercise the test-only Stripe probe without external requests."""
from types import SimpleNamespace

import httpx
import pytest

import backend.services.billing as billing
import scripts.stripe_sandbox_probe as probe

KEY = "sk_test_" + "a" * 24


@pytest.mark.parametrize("key", ["", "sk_live_" + "a" * 24, "pk_test_" + "a" * 24, "sk_test_short", KEY + "\n"])
def test_rejects_non_test_secrets(key: str) -> None:
    assert not probe.is_test_key(key)


@pytest.mark.anyio
async def test_probe_creates_reuses_expires_and_confirms(monkeypatch: pytest.MonkeyPatch) -> None:
    session = {}
    calls = []

    async def provider(config, method, path, fields=None, idempotency=None):
        assert not config.live and config.secret_key == KEY
        calls.append(method)
        if method == "POST":
            session.update({"id": "cs_test_fixture", "url": "https://checkout.stripe.com/c/pay/fixture",
                            "livemode": False, "status": "open",
                            "metadata": {"cf_billing_token": fields["metadata[cf_billing_token]"],
                                         "cf_account_id": "probe"}})
        return dict(session)

    async def expire(config, session_id):
        assert session_id == session["id"]
        calls.append("EXPIRE")
        session["status"] = "expired"

    monkeypatch.setattr(billing, "stripe_request", provider)
    monkeypatch.setattr(probe, "expire_session", expire)
    await probe.run_probe(KEY)
    assert calls == ["POST", "GET", "EXPIRE", "GET"]


@pytest.mark.anyio
async def test_expiration_rejects_live_keys_and_untrusted_ids(monkeypatch: pytest.MonkeyPatch) -> None:
    def forbidden(**kwargs):
        pytest.fail("Unexpected network client")

    monkeypatch.setattr(probe, "httpx", SimpleNamespace(AsyncClient=forbidden))
    live = probe.BillingConfig("sk_live_" + "a" * 24, "unused", "https://example.com", 499, True)
    test = probe.BillingConfig(KEY, "unused", "https://example.com", 499, False)
    with pytest.raises(probe.ProbeError):
        await probe.expire_session(live, "cs_test_fixture")
    with pytest.raises(probe.ProbeError):
        await probe.expire_session(test, "../cs_test_fixture")


@pytest.mark.anyio
@pytest.mark.parametrize("livemode,status", [(True, "expired"), (False, "open")])
async def test_expiration_rejects_unexpected_provider_response(monkeypatch, livemode, status) -> None:
    def client(**kwargs):
        return httpx.AsyncClient(transport=httpx.MockTransport(
            lambda request: httpx.Response(200, json={"id": "cs_test_fixture", "livemode": livemode, "status": status})
        ), **kwargs)

    monkeypatch.setattr(probe, "httpx", SimpleNamespace(AsyncClient=client, HTTPError=httpx.HTTPError))
    config = probe.BillingConfig(KEY, "unused", "https://example.com", 499, False)
    with pytest.raises(probe.ProbeError):
        await probe.expire_session(config, "cs_test_fixture")


@pytest.mark.anyio
async def test_reuse_failure_still_expires_recorded_session(monkeypatch: pytest.MonkeyPatch) -> None:
    calls = []

    async def provider(config, method, path, fields=None, idempotency=None):
        calls.append(method)
        if method == "GET":
            raise billing.ProviderError()
        return {"id": "cs_test_fixture", "url": "https://checkout.stripe.com/c/pay/fixture", "livemode": False}

    async def expire(config, session_id):
        assert session_id == "cs_test_fixture"
        calls.append("EXPIRE")

    monkeypatch.setattr(billing, "stripe_request", provider)
    monkeypatch.setattr(probe, "expire_session", expire)
    with pytest.raises(probe.ProbeError, match="reuse failed"):
        await probe.run_probe(KEY)
    assert calls == ["POST", "GET", "EXPIRE"]


@pytest.mark.anyio
async def test_probe_rejects_live_key_before_creating_database(monkeypatch: pytest.MonkeyPatch) -> None:
    def forbidden(*args):
        pytest.fail("Unexpected database creation")

    monkeypatch.setattr(probe, "TemporaryDirectory", forbidden)
    with pytest.raises(probe.ProbeError, match="test secret key"):
        await probe.run_probe("sk_live_" + "a" * 24)


@pytest.mark.anyio
async def test_expiration_uses_fixed_host_and_test_key(monkeypatch: pytest.MonkeyPatch) -> None:
    requests = []

    def handle(request):
        requests.append(request)
        return httpx.Response(200, json={"id": "cs_test_fixture", "livemode": False, "status": "expired"})

    def client(**kwargs):
        return httpx.AsyncClient(transport=httpx.MockTransport(handle), **kwargs)

    monkeypatch.setattr(probe, "httpx", SimpleNamespace(AsyncClient=client, HTTPError=httpx.HTTPError))
    await probe.expire_session(probe.BillingConfig(KEY, "unused", "https://example.com", 499, False), "cs_test_fixture")
    assert len(requests) == 1
    assert str(requests[0].url) == "https://api.stripe.com/v1/checkout/sessions/cs_test_fixture/expire"
    assert requests[0].headers["authorization"] == "Bearer " + KEY
    assert requests[0].headers["idempotency-key"] == "cf-probe-expire-cs_test_fixture"
