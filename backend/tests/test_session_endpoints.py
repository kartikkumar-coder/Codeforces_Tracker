"""Regression tests for the account endpoints and the administrator gate."""
from collections.abc import Iterator
from pathlib import Path
from unittest.mock import AsyncMock

import anyio
import httpx
import pytest
from fastapi.testclient import TestClient

import backend.middleware as middleware_module
import backend.routes.auth as auth_routes
import backend.services.cache as cache_module
import backend.services.cf_api as cf_api_module
import main as main_module
from backend.config import get_settings
from backend.services.auth import AuthService
from backend.services.cache import CacheService
from backend.services.friends import FriendsService
from main import app

CACHE_ADMIN_SURFACES = (
    ("GET", "/api/general/cache/stats"),
    ("POST", "/api/general/cache/clear"),
    ("POST", "/api/general/cache/cleanup"),
    ("GET", "/api/cache/stats"),
    ("POST", "/api/cache/clear"),
)

ORDINARY_PASSWORD = "correct-horse-battery"


@pytest.fixture
def auth(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> AuthService:
    """An isolated account service installed in the routes and the middleware."""
    service = AuthService(str(tmp_path / "auth.db"))
    anyio.run(service.init_db)
    monkeypatch.setattr(middleware_module, "auth_service", service)
    monkeypatch.setattr(auth_routes, "auth_service", service)
    return service


@pytest.fixture
def client(
    auth: AuthService,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> Iterator[TestClient]:
    """A test client with isolated stores and a deterministic Codeforces transport."""

    def handle_request(request: httpx.Request) -> httpx.Response:
        requested = request.url.params.get("handles") or request.url.params.get("handle")
        handle = requested or "Tourist"
        return httpx.Response(200, json={"status": "OK", "result": [{"handle": handle}]})

    transport_client = httpx.AsyncClient(transport=httpx.MockTransport(handle_request))
    monkeypatch.setattr(cf_api_module.cf_api_service, "client", transport_client)

    cache = CacheService(str(tmp_path / "cache.db"))
    anyio.run(cache.init_db)
    monkeypatch.setattr(cache_module, "cache_service", cache)
    monkeypatch.setattr(cf_api_module, "cache_service", cache)
    monkeypatch.setattr(main_module, "cache_service", cache)

    friends = FriendsService(str(tmp_path / "friends.db"))
    anyio.run(friends.init_db)
    monkeypatch.setattr(auth_routes, "friends_service", friends)

    test_client = TestClient(app)
    try:
        yield test_client
    finally:
        test_client.close()
        anyio.run(transport_client.aclose)


def test_an_anonymous_guest_can_still_read_a_profile(client: TestClient) -> None:
    """A read endpoint stays open to a guest who never signed up."""
    response = client.get("/api/user/Tourist")

    assert response.status_code == 200


def test_register_sets_an_httponly_lax_session_cookie(client: TestClient) -> None:
    """Registering signs the new account in with a protected cookie."""
    response = client.post(
        "/api/auth/register",
        json={"email": "owner@example.com", "password": ORDINARY_PASSWORD},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["user"]["email"] == "owner@example.com"
    assert body["user"]["is_admin"] is False
    assert "created_at" in body["user"]

    cookie_header = response.headers["set-cookie"]
    assert "httponly" in cookie_header.lower()
    assert "samesite=lax" in cookie_header.lower()


def test_login_me_and_logout_round_trip(client: TestClient) -> None:
    """Login issues a session, /me returns it, and logout clears it."""
    registered = client.post(
        "/api/auth/register",
        json={"email": "owner@example.com", "password": ORDINARY_PASSWORD},
    )
    assert registered.status_code == 200

    me = client.get("/api/auth/me")
    assert me.status_code == 200
    assert me.json()["user"]["email"] == "owner@example.com"

    rejected = client.post("/api/auth/logout", data={"form": "submit"}, headers={"Origin": "https://other.example"})
    assert rejected.status_code == 403
    assert client.post("/api/auth/logout").status_code == 403
    preflight = client.options("/api/auth/logout", headers={
        "Origin": "https://other.example", "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "X-Requested-With",
    })
    assert "access-control-allow-origin" not in preflight.headers
    assert client.get("/api/auth/me").status_code == 200
    logged_out = client.post("/api/auth/logout", headers={"X-Requested-With": "XMLHttpRequest"})
    assert logged_out.status_code == 200


def test_logout_accepts_same_origin_for_older_tabs(client: TestClient) -> None:
    registered = client.post("/api/auth/register", json={"email": "older@example.com", "password": ORDINARY_PASSWORD})
    assert registered.status_code == 200
    assert client.post("/api/auth/logout", headers={"Origin": "http://testserver"}).status_code == 200
    assert client.get("/api/auth/me").status_code == 401


def test_the_friend_mutation_requires_a_session(client: TestClient) -> None:
    """The friend mutation answers 401 without a session and succeeds with one."""
    anonymous = client.post("/api/auth/friends", json={"friend_handle": "Petr"})
    assert anonymous.status_code == 401

    registered = client.post(
        "/api/auth/register",
        json={"email": "owner@example.com", "password": ORDINARY_PASSWORD},
    )
    assert registered.status_code == 200

    authenticated = client.post("/api/auth/friends", json={"friend_handle": "Petr"},
                                headers={"X-Account-Id": registered.json()["user"]["id"]})
    assert authenticated.status_code == 201


@pytest.mark.parametrize(("method", "path"), CACHE_ADMIN_SURFACES)
def test_every_cache_admin_surface_answers_404_for_an_anonymous_caller(
    client: TestClient,
    method: str,
    path: str,
) -> None:
    """An anonymous caller cannot discover the cache-admin surfaces."""
    response = client.request(method, path)

    assert response.status_code == 404


@pytest.mark.parametrize(("method", "path"), CACHE_ADMIN_SURFACES)
def test_every_cache_admin_surface_answers_404_for_a_non_admin(
    client: TestClient,
    method: str,
    path: str,
) -> None:
    """A signed-in non-administrator gets the same not-discoverable answer."""
    registered = client.post(
        "/api/auth/register",
        json={"email": "owner@example.com", "password": ORDINARY_PASSWORD},
    )
    assert registered.status_code == 200

    response = client.request(method, path)

    assert response.status_code == 404


@pytest.mark.parametrize(("method", "path"), CACHE_ADMIN_SURFACES)
def test_every_cache_admin_surface_succeeds_for_an_admin(
    client: TestClient,
    auth: AuthService,
    method: str,
    path: str,
) -> None:
    """An administrator can reach every cache-admin surface."""
    anyio.run(auth.provision_admin, "admin@example.com", ORDINARY_PASSWORD)
    login = client.post(
        "/api/auth/login",
        json={"email": "admin@example.com", "password": ORDINARY_PASSWORD},
    )
    assert login.status_code == 200

    response = client.request(method, path, headers={"X-Requested-With": "XMLHttpRequest"})

    assert response.status_code == 200, path


@pytest.mark.parametrize(("path", "operation"), (
    ("/api/general/cache/clear", "clear"),
    ("/api/general/cache/cleanup", "cleanup_expired"),
    ("/api/cache/clear", "clear"),
))
def test_cache_admin_mutations_require_browser_intent(
    client: TestClient, auth: AuthService, monkeypatch: pytest.MonkeyPatch, path: str, operation: str,
) -> None:
    """A cookie alone cannot trigger cache mutations from a form or an opaque origin."""
    anyio.run(auth.provision_admin, "admin@example.com", ORDINARY_PASSWORD)
    assert client.post("/api/auth/login", json={
        "email": "admin@example.com", "password": ORDINARY_PASSWORD,
    }).status_code == 200
    action = AsyncMock(return_value=0)
    monkeypatch.setattr(cache_module.cache_service, operation, action)

    for origin in (None, "null", "https://untrusted.example"):
        headers = {"Origin": origin} if origin else {}
        assert client.post(path, data={"submit": "1"}, headers=headers).status_code == 403
    preflight = client.options(path, headers={
        "Origin": "https://untrusted.example", "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "X-Requested-With",
    })
    assert "access-control-allow-origin" not in preflight.headers
    action.assert_not_awaited()

    assert client.post(path, headers={"Origin": "http://testserver"}).status_code == 200
    assert client.post(path, headers={"X-Requested-With": "XMLHttpRequest"}).status_code == 200
    assert action.await_count == 2


def test_an_expired_session_is_rejected_and_the_account_survives(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """An expired session answers 401 and the account's data is not deleted."""
    now = [1_000_000.0]
    service = AuthService(str(tmp_path / "auth.db"), clock=lambda: now[0])
    anyio.run(service.init_db)
    monkeypatch.setattr(middleware_module, "auth_service", service)

    account = anyio.run(service.register, "owner@example.com", ORDINARY_PASSWORD)
    session = anyio.run(service.create_session, account)

    now[0] += 40 * 86_400

    test_client = TestClient(app)
    try:
        test_client.cookies.set(get_settings().session_cookie_name, session.token or "")
        response = test_client.get("/api/auth/me")
    finally:
        test_client.close()

    assert response.status_code == 401

    rows = anyio.run(service.database.fetch_all, "SELECT id FROM users")
    assert len(rows) == 1
