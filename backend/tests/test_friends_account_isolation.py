"""Account isolation tests for the account-scoped friend list.

Two real accounts share one friend store. The owner of every request is the
session's account, so account A cannot read, add to or remove from account B's
list - not even when A's request carries B's user id.
"""
import anyio

from friend_api_fakes import (
    FriendEnv,
    account_id,
    mock_codeforces,
    signed_in_client,
)


def test_account_a_cannot_read_account_bs_list_even_when_it_sends_bs_id(
    friend_env: FriendEnv,
) -> None:
    """A read addressed with B's id returns A's own list, never B's."""
    with signed_in_client("a@example.com") as client_a, signed_in_client(
        "b@example.com"
    ) as client_b:
        owner_a = account_id(client_a)
        owner_b = account_id(client_b)
        anyio.run(friend_env.friends.add_friend, owner_b, "Petr")

        response = client_a.get(f"/api/auth/friends?user_id={owner_b}")

    assert response.status_code == 200
    data = response.json()["data"]
    assert data["owner_handle"] == owner_a
    assert data["count"] == 0
    assert data["friends"] == []
    assert anyio.run(friend_env.friends.list_friend_handles, owner_b) == [
        ("Petr", "petr")
    ]


def test_account_a_cannot_add_to_account_bs_list_even_when_it_sends_bs_id(
    friend_env: FriendEnv,
) -> None:
    """An add addressed with B's id lands on A's list and leaves B's alone."""
    with signed_in_client("a@example.com") as client_a, signed_in_client(
        "b@example.com"
    ) as client_b:
        owner_a = account_id(client_a)
        owner_b = account_id(client_b)
        anyio.run(friend_env.friends.add_friend, owner_b, "Petr")

        with mock_codeforces({"tourist": "Tourist"}):
            response = client_a.post(
                f"/api/auth/friends?user_id={owner_b}",
                json={"friend_handle": "tourist"},
            )

    assert response.status_code == 201
    assert response.json()["data"]["owner_handle"] == owner_a
    assert anyio.run(friend_env.friends.list_friend_handles, owner_a) == [
        ("Tourist", "tourist")
    ]
    assert anyio.run(friend_env.friends.list_friend_handles, owner_b) == [
        ("Petr", "petr")
    ]


def test_an_account_id_in_the_request_body_is_rejected(
    friend_env: FriendEnv,
) -> None:
    """A body naming another account is refused outright, not silently honoured."""
    with signed_in_client("a@example.com") as client_a, signed_in_client(
        "b@example.com"
    ) as client_b:
        owner_a = account_id(client_a)
        owner_b = account_id(client_b)

        with mock_codeforces({"tourist": "Tourist"}):
            response = client_a.post(
                "/api/auth/friends",
                json={"friend_handle": "tourist", "user_id": owner_b},
            )

    assert response.status_code == 422
    assert anyio.run(friend_env.friends.list_friend_handles, owner_a) == []
    assert anyio.run(friend_env.friends.list_friend_handles, owner_b) == []


def test_account_a_cannot_remove_from_account_bs_list_even_when_it_sends_bs_id(
    friend_env: FriendEnv,
) -> None:
    """A removal addressed with B's id cannot touch B's stored friend."""
    with signed_in_client("a@example.com") as client_a, signed_in_client(
        "b@example.com"
    ) as client_b:
        owner_a = account_id(client_a)
        owner_b = account_id(client_b)
        anyio.run(friend_env.friends.add_friend, owner_b, "Petr")

        response = client_a.delete(f"/api/auth/friends/petr?user_id={owner_b}")

    assert response.status_code == 404
    assert response.json()["detail"] == "Friend is not in this application-level list."
    assert anyio.run(friend_env.friends.list_friend_handles, owner_a) == []
    assert anyio.run(friend_env.friends.list_friend_handles, owner_b) == [
        ("Petr", "petr")
    ]
