"""Exercise provider selection and delivery without contacting an email service."""
from __future__ import annotations

import json
import sys
import uuid
from types import ModuleType, SimpleNamespace

import httpx
import pytest

from backend.services import notification_email as delivery
from backend.storage import reset_request_environment, set_request_environment


def test_provider_configuration_is_explicit(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("RESEND_API_KEY", "resend-test")
    monkeypatch.setenv("BREVO_API_KEY", "brevo-test")
    monkeypatch.setenv("NOTIFICATION_FROM_EMAIL", "CF Tracker <sender@example.com>")
    monkeypatch.setenv("NOTIFICATION_PUBLIC_URL", "https://tracker.example.com")
    monkeypatch.delenv("EMAIL_PROVIDER", raising=False)
    assert delivery._provider() == "resend"
    assert delivery.email_configured()
    monkeypatch.setenv("EMAIL_PROVIDER", "brevo")
    assert delivery.email_configured()
    monkeypatch.delenv("BREVO_API_KEY")
    assert not delivery.email_configured()
    monkeypatch.setenv("BREVO_API_KEY", "brevo-test")
    monkeypatch.setenv("NOTIFICATION_FROM_EMAIL", "invalid")
    assert not delivery.email_configured()
    monkeypatch.setenv("NOTIFICATION_FROM_EMAIL", "sender@example.com")
    assert delivery.email_configured()
    monkeypatch.setenv("EMAIL_PROVIDER", "unknown")
    assert not delivery.email_configured()
    monkeypatch.setenv("EMAIL_PROVIDER", "brevo")
    monkeypatch.setenv("NOTIFICATION_PUBLIC_URL", "http://tracker.example.com")
    assert not delivery.email_configured()


@pytest.mark.anyio
async def test_brevo_request_and_duplicate_retry(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("EMAIL_PROVIDER", "brevo")
    monkeypatch.setenv("BREVO_API_KEY", "brevo-test")
    monkeypatch.setenv("NOTIFICATION_FROM_EMAIL", "CF Tracker <sender@example.com>")
    monkeypatch.setenv("NOTIFICATION_PUBLIC_URL", "https://tracker.example.com")
    requests: list[httpx.Request] = []

    def respond(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        if len(requests) == 2:
            return httpx.Response(400, json={"code": "duplicate_parameter"})
        if len(requests) == 3:
            return httpx.Response(400, json={"code": "invalid_parameter"})
        return httpx.Response(201, json={"messageId": "test"})

    client = httpx.AsyncClient
    monkeypatch.setattr(delivery.httpx, "AsyncClient", lambda **kwargs: client(
        transport=httpx.MockTransport(respond), **kwargs
    ))
    await delivery.send_email("reader@example.com", "Reset", "Link", "reset/one")
    await delivery.send_email("reader@example.com", "Reset", "Link", "reset/one")
    with pytest.raises(delivery.EmailDeliveryError) as failure:
        await delivery.send_email("reader@example.com", "Reset", "Link", "reset/two")
    assert failure.value.status == 400
    assert str(requests[0].url) == "https://api.brevo.com/v3/smtp/email"
    assert requests[0].headers["api-key"] == "brevo-test"
    payload = json.loads(requests[0].content)
    assert payload["sender"] == {"name": "CF Tracker", "email": "sender@example.com"}
    assert payload["to"] == [{"email": "reader@example.com"}]
    assert payload["subject"] == "Reset" and payload["textContent"] == "Link"
    key = payload["headers"]["idempotencyKey"]
    assert uuid.UUID(key).version == 5
    assert json.loads(requests[1].content)["headers"]["idempotencyKey"] == key
    assert json.loads(requests[2].content)["headers"]["idempotencyKey"] != key


def test_duplicate_detection_does_not_hide_other_errors() -> None:
    assert not delivery._brevo_duplicate(500, '{"code":"duplicate_parameter"}')
    assert not delivery._brevo_duplicate(400, "not json")
    assert not delivery._brevo_duplicate(400, "[]")
    assert not delivery._brevo_duplicate(400, '{"code":"invalid_parameter"}')


@pytest.mark.anyio
async def test_worker_fetch_uses_bound_secrets_and_handles_duplicates(monkeypatch: pytest.MonkeyPatch) -> None:
    environment = SimpleNamespace(
        EMAIL_PROVIDER="brevo", BREVO_API_KEY="worker-key",
        NOTIFICATION_FROM_EMAIL="sender@example.com",
        NOTIFICATION_PUBLIC_URL="https://tracker.example.com",
    )
    requests: list[tuple[str, object]] = []

    async def fetch(url: str, options: object) -> SimpleNamespace:
        requests.append((url, options))

        async def response_text() -> str:
            return '{"code":"duplicate_parameter"}'

        return SimpleNamespace(ok=False, status=400, text=response_text)

    js = ModuleType("js")
    js.AbortSignal = SimpleNamespace(timeout=lambda ms: ("timeout", ms))  # type: ignore[attr-defined]
    js.Object = SimpleNamespace(fromEntries=lambda value: value)  # type: ignore[attr-defined]
    js.fetch = fetch  # type: ignore[attr-defined]
    ffi = ModuleType("pyodide.ffi")
    ffi.to_js = lambda value, **kwargs: value  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "js", js)
    monkeypatch.setitem(sys.modules, "pyodide", ModuleType("pyodide"))
    monkeypatch.setitem(sys.modules, "pyodide.ffi", ffi)
    monkeypatch.setattr(delivery, "sys", SimpleNamespace(platform="emscripten"))
    token = set_request_environment({"env": environment})  # type: ignore[arg-type]
    try:
        await delivery.send_email("reader@example.com", "Reset", "Link", "reset/worker")
    finally:
        reset_request_environment(token)
    assert requests[0][0] == "https://api.brevo.com/v3/smtp/email"
    options = requests[0][1]
    assert isinstance(options, dict)
    assert options["signal"] == ("timeout", 20000)
    assert options["headers"]["api-key"] == "worker-key"
    assert json.loads(options["body"])["sender"]["email"] == "sender@example.com"
