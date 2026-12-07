"""Contract tests for reading the account-scoped friend list."""
import anyio
import pytest

from backend.models import CFUser
from backend.services.cf_api import cf_api_service
from friend_api_fakes import (
    FriendEnv,
    account_id,
    mock_codeforces,
    mock_codeforces_bad_request,
    signed_in_client,
)

FULL_PROFILE = {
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


def test_friends_api_returns_full_resolved_profile_fields(
    friend_env: FriendEnv,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A resolved friend carries the complete Codeforces profile on the wire."""
    lookup_calls: list[list[str]] = []

    async def get_users_info(handles: list[str]) -> dict[str, CFUser]:
        lookup_calls.append(handles)
        return {"petr": CFUser.model_validate(FULL_PROFILE)}

    monkeypatch.setattr(cf_api_service, "get_users_info", get_users_info)
    with signed_in_client() as client:
        owner = account_id(client)
        anyio.run(friend_env.friends.add_friend, owner, "Petr")
        response = client.get("/api/auth/friends")

    assert response.status_code == 200
    user = response.json()["data"]["friends"][0]["user"]
    assert {key: user[key] for key in FULL_PROFILE} == FULL_PROFILE
    assert len(lookup_calls) == 1
    assert lookup_calls == [["petr"]]


def test_friends_api_keeps_handles_unresolved_when_codeforces_rejects_the_lookup(
    friend_env: FriendEnv,
) -> None:
    """A stored handle rejected with HTTP 400 stays listed as unresolved."""
    with signed_in_client() as client:
        owner = account_id(client)
        anyio.run(friend_env.friends.add_friend, owner, "MissingUser")
        with mock_codeforces_bad_request():
            response = client.get("/api/auth/friends")

    assert response.status_code == 200
    data = response.json()["data"]
    assert data["count"] == 1
    assert data["friends"] == [
        {"handle": "MissingUser", "status": "unresolved", "user": None}
    ]


def test_friends_api_keeps_unresolved_handles_in_the_list(
    friend_env: FriendEnv,
) -> None:
    """A stored handle that is missing on Codeforces remains counted as unresolved."""
    with signed_in_client() as client:
        owner = account_id(client)
        anyio.run(friend_env.friends.add_friend, owner, "MissingUser")
        with mock_codeforces({}):
            response = client.get("/api/auth/friends")

    assert response.status_code == 200
    data = response.json()["data"]
    assert data["count"] == 1
    assert data["friends"] == [
        {"handle": "MissingUser", "status": "unresolved", "user": None}
    ]


def test_friends_api_reports_and_removes_an_unresolved_handle(
    friend_env: FriendEnv,
) -> None:
    """An unresolved stored handle is listed without a profile and can be removed."""
    with signed_in_client() as client:
        owner = account_id(client)
        anyio.run(friend_env.friends.add_friend, owner, "MissingUser")
        with mock_codeforces({}):
            response = client.get("/api/auth/friends")
        removed = client.delete("/api/auth/friends/MissingUser")

    assert response.status_code == 200
    assert response.json()["data"]["friends"] == [
        {"handle": "MissingUser", "status": "unresolved", "user": None}
    ]
    assert removed.status_code == 200
    assert removed.json()["data"]["friend_handle"] == "MissingUser"
    assert removed.json()["data"]["count"] == 0
    assert removed.json()["data"]["limit"] == 50
    assert anyio.run(friend_env.friends.list_friend_handles, owner) == []


def test_friends_api_resolves_the_list_with_one_batched_lookup(
    friend_env: FriendEnv,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The list route resolves every stored friend through one batched lookup."""
    lookup_calls: list[list[str]] = []

    async def get_users_info(handles: list[str]) -> dict[str, CFUser]:
        lookup_calls.append(handles)
        return {
            handle: CFUser.model_validate({"handle": handle})
            for handle in handles
        }

    monkeypatch.setattr(cf_api_service, "get_users_info", get_users_info)
    with signed_in_client() as client:
        owner = account_id(client)
        anyio.run(friend_env.friends.add_friend, owner, "Alpha")
        anyio.run(friend_env.friends.add_friend, owner, "Beta")
        response = client.get("/api/auth/friends")

    assert response.status_code == 200
    assert len(lookup_calls) == 1
    assert lookup_calls == [["alpha", "beta"]]
    assert [entry["status"] for entry in response.json()["data"]["friends"]] == [
        "resolved",
        "resolved",
    ]
