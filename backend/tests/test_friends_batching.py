"""Regression tests for batched application-level friend resolution."""
from collections.abc import AsyncIterator, Iterator, Mapping
from contextlib import asynccontextmanager, contextmanager

import httpx
import pytest
from fastapi.testclient import TestClient

from backend.models import CFUser
from backend.services.cf_api import cf_api_service
from friend_api_fakes import FriendEnv, account_id, signed_in_client


class CodeforcesBatchStub:
    """Serve batched Codeforces lookups while recording every upstream request."""

    def __init__(
        self,
        profiles: Mapping[str, str],
        invalid_status: int = 400,
        rate_limit_status: int | None = None,
    ) -> None:
        self.profiles = profiles
        self.invalid_status = invalid_status
        self.rate_limit_status = rate_limit_status
        self.requests: list[str] = []

    def handle_request(self, request: httpx.Request) -> httpx.Response:
        """Return the Codeforces response for one recorded user.info request."""
        requested_handles = request.url.params.get("handles", "")
        self.requests.append(requested_handles)
        if self.rate_limit_status is not None:
            return httpx.Response(
                self.rate_limit_status,
                json={"status": "FAILED", "comment": "Call limit exceeded"},
            )

        missing_handle = next(
            (
                handle
                for handle in requested_handles.split(";")
                if handle.lower() not in self.profiles
            ),
            None,
        )
        if missing_handle is not None:
            comment = f"handles: User with handle {missing_handle} not found"
            if self.invalid_status == 400:
                return httpx.Response(400, json={"status": "FAILED", "comment": comment})
            return httpx.Response(200, json={"status": "FAILED", "comment": comment})

        result = [
            _codeforces_profile(self.profiles[handle])
            for handle in requested_handles.split(";")
        ]
        return httpx.Response(200, json={"status": "OK", "result": result})


def _codeforces_profile(handle: str) -> dict[str, object]:
    """Build a complete Codeforces user profile for the stub."""
    return {
        "handle": handle,
        "rank": "master",
        "max_rank": "international master",
        "rating": 3000,
        "max_rating": 3200,
        "contribution": 1234,
        "country": "Example Country",
        "city": "Example City",
        "organization": "Example Org",
        "last_online_time_seconds": 1_700_000_000,
        "registration_time_seconds": 1_000_000_000,
        "friend_of_count": 42,
        "avatar": "https://cdn.example/avatar.jpg",
        "title_photo": "https://cdn.example/title.jpg",
    }


@asynccontextmanager
async def _mock_codeforces(stub: CodeforcesBatchStub) -> AsyncIterator[None]:
    """Install an in-memory Codeforces transport on the shared API service."""
    original_client = cf_api_service.client
    client = httpx.AsyncClient(transport=httpx.MockTransport(stub.handle_request))
    cf_api_service.client = client
    try:
        yield
    finally:
        await client.aclose()
        cf_api_service.client = original_client


@contextmanager
def _api_client(
    friend_env: FriendEnv,
) -> Iterator[TestClient]:
    """Use the isolated friend store in the real account routes, signed in."""
    with signed_in_client() as client:
        yield client


@pytest.mark.anyio
async def test_five_friends_resolve_in_one_batched_upstream_request(
    friend_env: FriendEnv,
) -> None:
    """Five cold-cache friends resolve with one request carrying every handle."""
    handles = ["Alpha", "Beta", "Gamma", "Delta", "Epsilon"]
    with _api_client(friend_env) as client:
        owner = account_id(client)
        for handle in handles:
            await friend_env.friends.add_friend(owner, handle)
        stub = CodeforcesBatchStub({handle.lower(): handle for handle in handles})

        async with _mock_codeforces(stub):
            response = client.get("/api/auth/friends")

    assert response.status_code == 200
    assert len(stub.requests) == 1
    assert set(stub.requests[0].split(";")) == {handle.lower() for handle in handles}
    payload = response.json()
    assert payload["success"] is True
    assert payload["message"] == "Application-level friend list."
    assert payload["data"]["owner_handle"] == owner
    assert payload["data"]["count"] == 5
    assert payload["data"]["limit"] == 50
    assert [entry["handle"] for entry in payload["data"]["friends"]] == handles
    first_user = payload["data"]["friends"][0]["user"]
    assert first_user["handle"] == "Alpha"
    assert first_user["rating"] == 3000
    assert first_user["max_rating"] == 3200
    assert first_user["organization"] == "Example Org"


@pytest.mark.parametrize(
    "invalid_status",
    [
        pytest.param(400, id="http-400"),
        pytest.param(200, id="http-200-failed"),
    ],
)
@pytest.mark.anyio
async def test_one_invalid_friend_isolates_without_losing_other_friends(
    friend_env: FriendEnv,
    invalid_status: int,
) -> None:
    """Either Codeforces failure shape isolates one bad handle in two requests."""
    handles = ["Alpha", "Beta", "MissingUser", "Delta", "Epsilon"]
    profiles = {
        handle.lower(): handle for handle in handles if handle != "MissingUser"
    }
    stub = CodeforcesBatchStub(profiles, invalid_status=invalid_status)

    with _api_client(friend_env) as client:
        owner = account_id(client)
        for handle in handles:
            await friend_env.friends.add_friend(owner, handle)

        async with _mock_codeforces(stub):
            response = client.get("/api/auth/friends")

    assert response.status_code == 200
    assert len(stub.requests) == 2
    assert "missinguser" in stub.requests[0].split(";")
    assert "missinguser" not in stub.requests[1].split(";")
    payload = response.json()
    assert payload["success"] is True
    assert payload["message"] == "Application-level friend list."
    assert payload["data"]["count"] == 5
    assert [
        (entry["handle"], entry["status"], entry["user"] is None)
        for entry in payload["data"]["friends"]
    ] == [
        ("Alpha", "resolved", False),
        ("Beta", "resolved", False),
        ("MissingUser", "unresolved", True),
        ("Delta", "resolved", False),
        ("Epsilon", "resolved", False),
    ]
    assert [
        entry["user"]["handle"]
        for entry in payload["data"]["friends"]
        if entry["user"] is not None
    ] == ["Alpha", "Beta", "Delta", "Epsilon"]


@pytest.mark.anyio
async def test_second_friend_list_get_uses_the_batch_cache(
    friend_env: FriendEnv,
) -> None:
    """A repeated friend-list GET performs no additional upstream request."""
    handles = ["Alpha", "Beta", "Gamma", "Delta", "Epsilon"]
    stub = CodeforcesBatchStub({handle.lower(): handle for handle in handles})

    with _api_client(friend_env) as client:
        owner = account_id(client)
        for handle in handles:
            await friend_env.friends.add_friend(owner, handle)

        async with _mock_codeforces(stub):
            first = client.get("/api/auth/friends")
            second = client.get("/api/auth/friends")

    assert first.status_code == 200
    assert second.status_code == 200
    assert len(stub.requests) == 1
    assert second.json() == first.json()


@pytest.mark.anyio
async def test_friend_list_propagates_codeforces_rate_limit(
    friend_env: FriendEnv,
) -> None:
    """A Codeforces 429 fails the friend list instead of degrading it."""
    stub = CodeforcesBatchStub({"alpha": "Alpha"}, rate_limit_status=429)

    with _api_client(friend_env) as client:
        owner = account_id(client)
        await friend_env.friends.add_friend(owner, "Alpha")

        async with _mock_codeforces(stub):
            response = client.get("/api/auth/friends")

    assert response.status_code == 429
    assert len(stub.requests) == 1


@pytest.mark.anyio
async def test_friend_list_propagates_rate_limit_from_failed_200_response(
    friend_env: FriendEnv,
) -> None:
    """A failed HTTP 200 rate limit fails without fanning out over the friend list."""
    handles = [f"Friend{index}" for index in range(50)]
    stub = CodeforcesBatchStub({}, rate_limit_status=200)

    with _api_client(friend_env) as client:
        owner = account_id(client)
        for handle in handles:
            await friend_env.friends.add_friend(owner, handle)

        async with _mock_codeforces(stub):
            response = client.get("/api/auth/friends")

    assert response.status_code == 429
    assert len(stub.requests) == 1


@pytest.mark.anyio
async def test_batched_user_populates_the_compatible_single_handle_cache(
    friend_env: FriendEnv,
) -> None:
    """A batched user remains readable through the existing single-handle method."""
    stub = CodeforcesBatchStub({"alpha": "Alpha"})

    with _api_client(friend_env) as client:
        owner = account_id(client)
        await friend_env.friends.add_friend(owner, "Alpha")

        async with _mock_codeforces(stub):
            response = client.get("/api/auth/friends")
            user = await cf_api_service.get_user_info("Alpha")

    assert response.status_code == 200
    assert isinstance(user, CFUser)
    assert user.handle == "Alpha"
    assert len(stub.requests) == 1
