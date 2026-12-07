"""Regression tests for the application-level friend list."""
import sqlite3
from collections.abc import AsyncIterator, Iterator, Mapping
from contextlib import asynccontextmanager, contextmanager
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

import backend.middleware as middleware_module
import backend.routes.users as users_routes
from backend.config import get_settings
from backend.models import CFUser
from backend.services.auth import Account, Session
from backend.services.cf_api import cf_api_service
from backend.services.friends import (
    FriendAlreadyExistsError,
    FriendListFullError,
    FriendsService,
)
from main import app


@asynccontextmanager
async def _mock_codeforces(profiles: Mapping[str, str]) -> AsyncIterator[None]:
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
        await client.aclose()
        cf_api_service.client = original_client


@asynccontextmanager
async def _mock_codeforces_bad_request() -> AsyncIterator[None]:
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
        await client.aclose()
        cf_api_service.client = original_client


class _SignedInStub:
    """Resolve any presented session cookie into a signed-in account."""

    def __init__(self) -> None:
        self._account = Account(
            id="test-account",
            email="owner@example.com",
            is_admin=False,
            created_at=0.0,
        )

    async def resolve_session(self, token: str) -> Session | None:
        """Return the signed-in account for any non-empty token."""
        if not token:
            return None
        return Session(
            id="test-session",
            account=self._account,
            expires_at=0.0,
            token=token,
        )


@contextmanager
def _api_client(
    friends_service: FriendsService,
    monkeypatch: pytest.MonkeyPatch,
) -> Iterator[TestClient]:
    """Use the isolated friend store in the real user routes, signed in.

    The friend MUTATIONS require a session, so the fixture presents a session
    cookie. The assertions under test are unchanged.
    """
    monkeypatch.setattr(users_routes, "friends_service", friends_service)
    monkeypatch.setattr(middleware_module, "auth_service", _SignedInStub())
    client = TestClient(app)
    client.cookies.set(get_settings().session_cookie_name, "test-session-token")
    try:
        yield client
    finally:
        client.close()


@pytest.mark.anyio
async def test_friends_schema_init_is_idempotent_and_preserves_cache_rows(
    tmp_path: Path,
) -> None:
    """Friend schema initialization is repeatable and leaves cache data intact."""
    db_path = tmp_path / "friends.db"
    with sqlite3.connect(db_path) as connection:
        connection.execute(
            "CREATE TABLE cache (key TEXT PRIMARY KEY, data TEXT NOT NULL, expires_at REAL NOT NULL)"
        )
        connection.execute(
            "INSERT INTO cache (key, data, expires_at) VALUES (?, ?, ?)",
            ("kept", "payload", 9999999999.0),
        )
        connection.commit()

    service = FriendsService(str(db_path))
    await service.init_db()
    await service.init_db()

    with sqlite3.connect(db_path) as connection:
        cache_row = connection.execute(
            "SELECT key, data, expires_at FROM cache WHERE key = ?", ("kept",)
        ).fetchone()
        friend_table = connection.execute(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'friends'"
        ).fetchone()

    assert cache_row == ("kept", "payload", 9999999999.0)
    assert friend_table == ("friends",)


@pytest.mark.anyio
async def test_friends_are_case_insensitive_and_one_directional_per_owner(
    friends_service: FriendsService,
) -> None:
    """Normalized keys prevent duplicates without creating a reverse edge."""
    assert await friends_service.add_friend("Tourist", "Petr") == 1

    with pytest.raises(FriendAlreadyExistsError):
        await friends_service.add_friend("tourist", "PETR")

    assert await friends_service.list_friend_handles("Tourist") == [("Petr", "petr")]
    assert await friends_service.list_friend_handles("Petr") == []


@pytest.mark.anyio
async def test_friends_service_rejects_entries_over_the_fifty_item_cap(
    friends_service: FriendsService,
) -> None:
    """The fifty-first insert fails without writing a partial row."""
    for index in range(50):
        await friends_service.add_friend("owner", f"friend_{index}")

    with pytest.raises(FriendListFullError):
        await friends_service.add_friend("owner", "friend_50")

    stored = await friends_service.list_friend_handles("owner")
    assert len(stored) == 50
    assert ("friend_50", "friend_50") not in stored


@pytest.mark.anyio
async def test_friends_api_add_persists_codeforces_canonical_handle(
    friends_service: FriendsService,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """POST stores Codeforces spelling with a normalized identity key."""
    with _api_client(friends_service, monkeypatch) as client:
        async with _mock_codeforces({"petr": "Petr"}):
            response = client.post(
                "/api/user/Tourist/friends",
                json={"friend_handle": " petr "},
            )

    assert response.status_code == 201
    data = response.json()["data"]
    assert data["owner_handle"] == "tourist"
    assert data["friend"]["handle"] == "Petr"
    assert data["friend"]["status"] == "resolved"
    assert data["friend"]["user"]["handle"] == "Petr"
    assert data["count"] == 1
    assert data["limit"] == 50
    assert await friends_service.list_friend_handles("tourist") == [("Petr", "petr")]


@pytest.mark.anyio
async def test_friends_api_returns_full_resolved_profile_fields(
    friends_service: FriendsService,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A resolved friend carries the complete Codeforces profile on the wire."""
    profile = {
        "handle": "Petr",
        "rank": "grandmaster",
        "max_rank": "international grandmaster",
        "rating": 3500,
        "max_rating": 3800,
        "contribution": 1234,
        "country": "Czech Republic",
        "city": "Prague",
        "organization": "Example Org",
        "last_online_time_seconds": 1700000000,
        "registration_time_seconds": 1000000000,
        "friend_of_count": 42,
        "avatar": "https://cdn.example/avatar.jpg",
        "title_photo": "https://cdn.example/title.jpg",
    }

    lookup_calls: list[list[str]] = []

    async def get_users_info(handles: list[str]) -> dict[str, CFUser]:
        lookup_calls.append(handles)
        return {"petr": CFUser.model_validate(profile)}

    monkeypatch.setattr(cf_api_service, "get_users_info", get_users_info)
    await friends_service.add_friend("tourist", "Petr")

    with _api_client(friends_service, monkeypatch) as client:
        response = client.get("/api/user/tourist/friends")

    assert response.status_code == 200
    user = response.json()["data"]["friends"][0]["user"]
    assert {key: user[key] for key in profile} == profile
    assert len(lookup_calls) == 1
    assert lookup_calls == [["petr"]]


@pytest.mark.anyio
async def test_friends_api_rejects_duplicate_without_mutation(
    friends_service: FriendsService,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A case-variant duplicate returns conflict and leaves the list unchanged."""
    with _api_client(friends_service, monkeypatch) as client:
        async with _mock_codeforces({"petr": "Petr"}):
            first = client.post("/api/user/tourist/friends", json={"friend_handle": "petr"})
            duplicate = client.post("/api/user/tourist/friends", json={"friend_handle": "PETR"})

    assert first.status_code == 201
    assert duplicate.status_code == 409
    assert duplicate.json()["detail"] == "Friend is already in this application-level list."
    assert await friends_service.list_friend_handles("tourist") == [("Petr", "petr")]


@pytest.mark.anyio
async def test_friends_api_cap_returns_conflict_without_mutation(
    friends_service: FriendsService,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Adding beyond the cap returns conflict and writes no new edge."""
    for index in range(50):
        await friends_service.add_friend("tourist", f"friend_{index}")

    with _api_client(friends_service, monkeypatch) as client:
        async with _mock_codeforces({"friend_50": "Friend50"}):
            response = client.post(
                "/api/user/tourist/friends",
                json={"friend_handle": "friend_50"},
            )

    assert response.status_code == 409
    assert response.json()["detail"] == (
        "Friend list limit reached (50). Remove a friend before adding another."
    )
    stored = await friends_service.list_friend_handles("tourist")
    assert len(stored) == 50
    assert ("Friend50", "friend_50") not in stored


@pytest.mark.anyio
async def test_friends_api_does_not_store_a_handle_missing_from_codeforces(
    friends_service: FriendsService,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A Codeforces 404 rejects the mutation without storing the handle."""
    with _api_client(friends_service, monkeypatch) as client:
        async with _mock_codeforces({}):
            response = client.post(
                "/api/user/tourist/friends",
                json={"friend_handle": "missing_user"},
            )

    assert response.status_code == 404
    assert response.json()["detail"] == "Codeforces user not found."
    assert await friends_service.list_friend_handles("tourist") == []


@pytest.mark.anyio
async def test_friends_api_maps_codeforces_bad_request_to_not_found(
    friends_service: FriendsService,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Codeforces answers HTTP 400 for a missing handle; the route maps it to 404."""
    with _api_client(friends_service, monkeypatch) as client:
        async with _mock_codeforces_bad_request():
            response = client.post(
                "/api/user/tourist/friends",
                json={"friend_handle": "missing_user"},
            )

    assert response.status_code == 404
    assert response.json()["detail"] == "Codeforces user not found."
    assert await friends_service.list_friend_handles("tourist") == []


@pytest.mark.anyio
async def test_friends_api_keeps_handles_unresolved_when_codeforces_rejects_the_lookup(
    friends_service: FriendsService,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A stored handle rejected with HTTP 400 stays listed as unresolved."""
    await friends_service.add_friend("tourist", "MissingUser")

    with _api_client(friends_service, monkeypatch) as client:
        async with _mock_codeforces_bad_request():
            response = client.get("/api/user/tourist/friends")

    assert response.status_code == 200
    data = response.json()["data"]
    assert data["count"] == 1
    assert data["friends"] == [
        {"handle": "MissingUser", "status": "unresolved", "user": None}
    ]


@pytest.mark.anyio
async def test_friends_api_remove_is_case_insensitive_and_missing_is_404(
    friends_service: FriendsService,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """DELETE removes a case-variant match and reports a missing edge as 404."""
    await friends_service.add_friend("tourist", "Petr")

    with _api_client(friends_service, monkeypatch) as client:
        removed = client.request(
            "DELETE",
            "/api/user/tourist/friends",
            json={"friend_handle": "PETR"},
        )
        missing = client.request(
            "DELETE",
            "/api/user/tourist/friends",
            json={"friend_handle": "PETR"},
        )

    assert removed.status_code == 200
    assert removed.json()["data"] == {
        "owner_handle": "tourist",
        "friend_handle": "Petr",
        "count": 0,
        "limit": 50,
    }
    assert missing.status_code == 404
    assert missing.json()["detail"] == "Friend is not in this application-level list."
    assert await friends_service.list_friend_handles("tourist") == []


@pytest.mark.anyio
async def test_friends_api_keeps_unresolved_handles_in_the_list(
    friends_service: FriendsService,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A stored handle that is missing on Codeforces remains counted as unresolved."""
    await friends_service.add_friend("tourist", "MissingUser")

    with _api_client(friends_service, monkeypatch) as client:
        async with _mock_codeforces({}):
            response = client.get("/api/user/tourist/friends")

    assert response.status_code == 200
    data = response.json()["data"]
    assert data["count"] == 1
    assert data["friends"] == [
        {"handle": "MissingUser", "status": "unresolved", "user": None}
    ]


@pytest.mark.anyio
async def test_friends_api_reports_and_removes_an_unresolved_handle(
    friends_service: FriendsService,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """An unresolved stored handle is listed without a profile and can be removed."""
    await friends_service.add_friend("tourist", "MissingUser")

    with _api_client(friends_service, monkeypatch) as client:
        async with _mock_codeforces({}):
            response = client.get("/api/user/tourist/friends")
        removed = client.request(
            "DELETE",
            "/api/user/tourist/friends",
            json={"friend_handle": "MissingUser"},
        )

    assert response.status_code == 200
    assert response.json()["data"]["friends"] == [
        {"handle": "MissingUser", "status": "unresolved", "user": None}
    ]
    assert removed.status_code == 200
    assert removed.json()["data"] == {
        "owner_handle": "tourist",
        "friend_handle": "MissingUser",
        "count": 0,
        "limit": 50,
    }


@pytest.mark.anyio
async def test_friends_api_validates_request_body_and_rejects_self_add(
    friends_service: FriendsService,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Strict body validation and self-add rejection happen before Codeforces access."""
    lookup_count = 0

    async def fail_if_called(handle: str) -> CFUser:
        nonlocal lookup_count
        lookup_count += 1
        raise AssertionError(f"Codeforces lookup must not run for {handle}")

    monkeypatch.setattr(cf_api_service, "get_user_info", fail_if_called)
    invalid_payloads = [
        {"friend_handle": ""},
        {"friend_handle": "valid", "unexpected": "field"},
        {"friend_handle": "x" * 25},
    ]

    with _api_client(friends_service, monkeypatch) as client:
        responses = [
            client.post("/api/user/tourist/friends", json=payload)
            for payload in invalid_payloads
        ]
        self_add = client.post(
            "/api/user/Tourist/friends",
            json={"friend_handle": " tourist "},
        )

    assert [response.status_code for response in responses] == [422, 422, 422]
    assert self_add.status_code == 400
    assert self_add.json()["detail"] == (
        "A handle cannot be added to its own application-level friend list."
    )
    assert lookup_count == 0
    assert await friends_service.list_friend_handles("tourist") == []


@pytest.mark.anyio
async def test_friends_api_resolves_the_list_with_one_batched_lookup(
    friends_service: FriendsService,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The list route resolves every stored friend through one batched lookup."""
    await friends_service.add_friend("tourist", "Alpha")
    await friends_service.add_friend("tourist", "Beta")
    lookup_calls: list[list[str]] = []

    async def get_users_info(handles: list[str]) -> dict[str, CFUser]:
        lookup_calls.append(handles)
        return {
            handle: CFUser.model_validate({"handle": handle})
            for handle in handles
        }

    monkeypatch.setattr(cf_api_service, "get_users_info", get_users_info)

    with _api_client(friends_service, monkeypatch) as client:
        response = client.get("/api/user/tourist/friends")

    assert response.status_code == 200
    assert len(lookup_calls) == 1
    assert lookup_calls == [["alpha", "beta"]]
    assert [entry["status"] for entry in response.json()["data"]["friends"]] == [
        "resolved",
        "resolved",
    ]
