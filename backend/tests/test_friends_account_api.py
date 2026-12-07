"""Contract tests for the account-scoped friend mutations."""
import anyio
import pytest

from friend_api_fakes import (
    FriendEnv,
    account_id,
    mock_codeforces,
    mock_codeforces_bad_request,
    signed_in_client,
)


def test_friends_api_add_persists_codeforces_canonical_handle(
    friend_env: FriendEnv,
) -> None:
    """POST stores Codeforces spelling with a normalized identity key."""
    with signed_in_client() as client:
        owner = account_id(client)
        with mock_codeforces({"petr": "Petr"}):
            response = client.post(
                "/api/auth/friends",
                json={"friend_handle": " petr "},
            )

    assert response.status_code == 201
    data = response.json()["data"]
    assert data["owner_handle"] == owner
    assert data["friend"]["handle"] == "Petr"
    assert data["friend"]["status"] == "resolved"
    assert data["friend"]["user"]["handle"] == "Petr"
    assert data["count"] == 1
    assert data["limit"] == 50
    assert anyio.run(friend_env.friends.list_friend_handles, owner) == [("Petr", "petr")]


def test_friends_api_rejects_duplicate_without_mutation(
    friend_env: FriendEnv,
) -> None:
    """A case-variant duplicate returns conflict and leaves the list unchanged."""
    with signed_in_client() as client:
        owner = account_id(client)
        with mock_codeforces({"petr": "Petr"}):
            first = client.post("/api/auth/friends", json={"friend_handle": "petr"})
            duplicate = client.post("/api/auth/friends", json={"friend_handle": "PETR"})

    assert first.status_code == 201
    assert duplicate.status_code == 409
    assert duplicate.json()["detail"] == "Friend is already in this application-level list."
    assert anyio.run(friend_env.friends.list_friend_handles, owner) == [("Petr", "petr")]


def test_friends_api_cap_returns_conflict_without_mutation(
    friend_env: FriendEnv,
) -> None:
    """Adding beyond the cap returns conflict and writes no new edge."""
    with signed_in_client() as client:
        owner = account_id(client)
        for index in range(50):
            anyio.run(friend_env.friends.add_friend, owner, f"friend_{index}")
        with mock_codeforces({"friend_50": "Friend50"}):
            response = client.post(
                "/api/auth/friends",
                json={"friend_handle": "friend_50"},
            )

    assert response.status_code == 409
    assert response.json()["detail"] == (
        "Friend list limit reached (50). Remove a friend before adding another."
    )
    stored = anyio.run(friend_env.friends.list_friend_handles, owner)
    assert len(stored) == 50
    assert ("Friend50", "friend_50") not in stored


def test_friends_api_does_not_store_a_handle_missing_from_codeforces(
    friend_env: FriendEnv,
) -> None:
    """A Codeforces 404 rejects the mutation without storing the handle shape."""
    with signed_in_client() as client:
        owner = account_id(client)
        with mock_codeforces({}):
            response = client.post(
                "/api/auth/friends",
                json={"friend_handle": "missing_user"},
            )

    assert response.status_code == 404
    assert response.json()["detail"] == "Codeforces user not found."
    assert anyio.run(friend_env.friends.list_friend_handles, owner) == []


def test_friends_api_maps_codeforces_bad_request_to_not_found(
    friend_env: FriendEnv,
) -> None:
    """Codeforces answers HTTP 400 for a missing handle; the route maps it to 404."""
    with signed_in_client() as client:
        owner = account_id(client)
        with mock_codeforces_bad_request():
            response = client.post(
                "/api/auth/friends",
                json={"friend_handle": "missing_user"},
            )

    assert response.status_code == 404
    assert response.json()["detail"] == "Codeforces user not found."
    assert anyio.run(friend_env.friends.list_friend_handles, owner) == []


def test_friends_api_remove_is_case_insensitive_and_missing_is_404(
    friend_env: FriendEnv,
) -> None:
    """DELETE removes a case-variant match and reports a missing edge as 404."""
    with signed_in_client() as client:
        owner = account_id(client)
        anyio.run(friend_env.friends.add_friend, owner, "Petr")
        removed = client.delete("/api/auth/friends/PETR")
        missing = client.delete("/api/auth/friends/petr")

    assert removed.status_code == 200
    assert removed.json()["data"] == {
        "owner_handle": owner,
        "friend_handle": "Petr",
        "count": 0,
        "limit": 50,
    }
    assert missing.status_code == 404
    assert missing.json()["detail"] == "Friend is not in this application-level list."
    assert anyio.run(friend_env.friends.list_friend_handles, owner) == []


def test_friends_api_validates_request_body(
    friend_env: FriendEnv,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Strict body validation happens before any Codeforces access."""
    from backend.services.cf_api import cf_api_service

    lookup_count = 0

    async def fail_if_called(handle: str) -> None:
        nonlocal lookup_count
        lookup_count += 1
        raise AssertionError(f"Codeforces lookup must not run for {handle}")

    monkeypatch.setattr(cf_api_service, "get_user_info", fail_if_called)
    with signed_in_client() as client:
        owner = account_id(client)
        responses = [
            client.post("/api/auth/friends", json=payload)
            for payload in (
                {"friend_handle": ""},
                {"friend_handle": "valid", "unexpected": "field"},
                {"friend_handle": "x" * 25},
            )
        ]

    assert [response.status_code for response in responses] == [422, 422, 422]
    assert lookup_count == 0
    assert anyio.run(friend_env.friends.list_friend_handles, owner) == []
