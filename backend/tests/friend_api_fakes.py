"""Shared stubs for the account-scoped friend endpoint tests."""
from __future__ import annotations

from collections.abc import Iterator, Mapping
from contextlib import contextmanager
from dataclasses import dataclass

import anyio
import httpx
from fastapi.testclient import TestClient

from backend.services.auth import AuthService
from backend.services.cf_api import cf_api_service
from backend.services.friends import FriendsService
from main import app

PASSWORD = "correct-horse-battery"


@dataclass(frozen=True, slots=True)
class FriendEnv:
    """The isolated stores behind the account-scoped friend endpoints."""

    auth: AuthService
    friends: FriendsService


@contextmanager
def signed_in_client(email: str = "owner@example.com") -> Iterator[TestClient]:
    """Open a client that carries a signed-in account's session cookie."""
    client = TestClient(app)
    registered = client.post(
        "/api/auth/register",
        json={"email": email, "password": PASSWORD},
    )
    assert registered.status_code == 200
    client.headers.update({"X-Account-Id": str(registered.json()["user"]["id"])})
    try:
        yield client
    finally:
        client.close()


def account_id(client: TestClient) -> str:
    """Return the signed-in account's id."""
    response = client.get("/api/auth/me")
    assert response.status_code == 200
    return str(response.json()["user"]["id"])


@contextmanager
def mock_codeforces(profiles: Mapping[str, str]) -> Iterator[None]:
    """Serve Codeforces user lookups from an in-memory transport."""
    original_client = cf_api_service.client

    def handle_request(request: httpx.Request) -> httpx.Response:
        requested = request.url.params.get("handles", "").lower()
        canonical = profiles.get(requested)
        if canonical is None:
            return httpx.Response(
                200,
                json={
                    "status": "FAILED",
                    "comment": f"handles: User with handle {requested} not found",
                },
            )
        return httpx.Response(200, json={"status": "OK", "result": [{"handle": canonical}]})

    client = httpx.AsyncClient(transport=httpx.MockTransport(handle_request))
    cf_api_service.client = client
    try:
        yield
    finally:
        anyio.run(client.aclose)
        cf_api_service.client = original_client


@contextmanager
def mock_codeforces_bad_request() -> Iterator[None]:
    """Serve the HTTP 400 shape Codeforces returns for a handle that does not exist."""
    original_client = cf_api_service.client

    def handle_request(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            400,
            json={
                "status": "FAILED",
                "comment": "handles: User with handle missing_user not found",
            },
        )

    client = httpx.AsyncClient(transport=httpx.MockTransport(handle_request))
    cf_api_service.client = client
    try:
        yield
    finally:
        anyio.run(client.aclose)
        cf_api_service.client = original_client
