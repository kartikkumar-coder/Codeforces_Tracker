"""Regression tests for the rate limiter's client key and its exempt paths."""
import logging
from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient

from backend.config import get_settings
from main import app

CF_IP_HEADER = "cf-connecting-ip"
HEALTH_PATH = "/api/general/health"
ORDINARY_PATH = "/api/version"


@pytest.fixture(autouse=True)
def quiet_middleware_logs() -> Iterator[None]:
    """Keep the middleware's per-request log lines out of the test output."""
    middleware_logger = logging.getLogger("backend.middleware")
    previous_level = middleware_logger.level
    middleware_logger.setLevel(logging.WARNING)
    try:
        yield
    finally:
        middleware_logger.setLevel(previous_level)


@pytest.fixture
def client() -> Iterator[TestClient]:
    """A client for the shared application, without its startup side effects."""
    test_client = TestClient(app)
    try:
        yield test_client
    finally:
        test_client.close()


def _edge_headers(address: str, user_agent: str = "test-agent") -> dict[str, str]:
    """Return the headers Cloudflare's edge puts on an incoming request."""
    return {CF_IP_HEADER: address, "user-agent": user_agent}


def test_the_health_path_is_exempt_while_an_ordinary_path_is_not(
    client: TestClient,
) -> None:
    """Health checks never spend the client's budget; other paths do."""
    limit = get_settings().rate_limit_requests
    address = "203.0.113.10"

    for _ in range(limit + 5):
        response = client.get(HEALTH_PATH, headers=_edge_headers(address))
        assert response.status_code == 200

    for _ in range(limit):
        response = client.get(ORDINARY_PATH, headers=_edge_headers(address))
        assert response.status_code == 200

    assert client.get(ORDINARY_PATH, headers=_edge_headers(address)).status_code == 429


def test_a_rotated_user_agent_does_not_open_a_new_bucket(
    client: TestClient,
) -> None:
    """The budget belongs to the address, so a new User-Agent buys nothing."""
    limit = get_settings().rate_limit_requests
    address = "203.0.113.11"

    for _ in range(limit):
        response = client.get(ORDINARY_PATH, headers=_edge_headers(address, "agent-one"))
        assert response.status_code == 200

    rotated = client.get(ORDINARY_PATH, headers=_edge_headers(address, "agent-two"))
    assert rotated.status_code == 429


def test_two_addresses_have_separate_buckets(client: TestClient) -> None:
    """One client spending its budget leaves another client's budget intact."""
    limit = get_settings().rate_limit_requests
    first_address = "203.0.113.20"
    second_address = "203.0.113.21"

    for _ in range(limit):
        response = client.get(ORDINARY_PATH, headers=_edge_headers(first_address))
        assert response.status_code == 200

    assert client.get(ORDINARY_PATH, headers=_edge_headers(first_address)).status_code == 429
    assert client.get(ORDINARY_PATH, headers=_edge_headers(second_address)).status_code == 200


def test_requests_without_the_edge_header_do_not_share_a_bucket(
    client: TestClient,
) -> None:
    """A request without the edge header never joins another caller's bucket."""
    limit = get_settings().rate_limit_requests

    for _ in range(limit + 5):
        response = client.get(ORDINARY_PATH, headers={"user-agent": "test-agent"})
        assert response.status_code == 200


def test_a_forged_forwarded_for_header_does_not_move_the_bucket(
    client: TestClient,
) -> None:
    """The bucket follows the edge address, never a client-supplied chain."""
    limit = get_settings().rate_limit_requests
    first_address = "203.0.113.30"
    second_address = "203.0.113.31"

    for _ in range(limit):
        headers = {**_edge_headers(first_address), "x-forwarded-for": "198.51.100.7"}
        response = client.get(ORDINARY_PATH, headers=headers)
        assert response.status_code == 200

    same_address = {**_edge_headers(first_address), "x-forwarded-for": "198.51.100.9"}
    assert client.get(ORDINARY_PATH, headers=same_address).status_code == 429

    other_address = {**_edge_headers(second_address), "x-forwarded-for": "198.51.100.7"}
    assert client.get(ORDINARY_PATH, headers=other_address).status_code == 200
