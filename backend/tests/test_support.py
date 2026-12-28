"""Public support configuration and response boundaries."""
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.config import Settings
from backend.routes import support
from backend.services import support_contact


@pytest.mark.parametrize("value", [
    "", "invalid", "a@localhost", "a..b@example.com", ".a@example.com",
    "a@-example.com", "a@example-.com", "a@example..com", "a@example.c",
    "a@example.com?subject=oops", "a@example.com\r\nBcc:evil@example.com",
    "Name <a@example.com>", "a%0a@example.com", "a#b@example.com",
    "é@example.com", "a" * 65 + "@example.com", "a@" + "b" * 64 + ".com",
])
def test_unsafe_or_unconfigured_contact_is_hidden(value: str, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(support_contact, "get_request_environment", lambda: None)
    monkeypatch.setattr(support_contact, "get_settings", lambda: SimpleNamespace(support_public_email=value))
    assert support_contact.public_support_email() is None


def test_public_read_only_endpoint_exposes_only_explicit_address(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(support_contact, "get_request_environment", lambda: None)
    monkeypatch.setattr(support_contact, "get_settings", lambda: SimpleNamespace(
        support_public_email="help+reports@example.com", secret_key="private-fixture",
    ))
    app = FastAPI()
    app.include_router(support.router, prefix="/api")
    with TestClient(app) as client:
        response = client.get("/api/support", headers={"Cookie": "cf_session=fixture"})
        assert response.status_code == 200
        assert response.json() == {"email": "help+reports@example.com"}
        assert response.headers["cache-control"] == "no-store"
        assert "set-cookie" not in response.headers
        assert client.post("/api/support").status_code == 405


def test_worker_uses_only_its_explicit_binding(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(support_contact, "get_settings", lambda: SimpleNamespace(support_public_email="local@example.com"))
    monkeypatch.setattr(support_contact, "get_request_environment", lambda: SimpleNamespace(
        SUPPORT_PUBLIC_EMAIL="worker@example.com", NOTIFICATION_FROM_EMAIL="private@example.com",
    ))
    assert support_contact.public_support_email() == "worker@example.com"
    monkeypatch.setattr(support_contact, "get_request_environment", lambda: SimpleNamespace(
        NOTIFICATION_FROM_EMAIL="private@example.com",
    ))
    assert support_contact.public_support_email() is None


def test_local_setting_is_loaded_explicitly(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SUPPORT_PUBLIC_EMAIL", "help@example.com")
    # BaseSettings accepts this runtime option through its settings initializer.
    assert Settings(_env_file=None).support_public_email == "help@example.com"  # type: ignore[call-arg]
