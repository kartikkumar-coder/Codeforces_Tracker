"""Tests for the way the upstream's answer is read and its failures mapped."""
from __future__ import annotations

import httpx
import pytest

from backend.services.upstream import (
    CodeforcesAPIError,
    map_status_error,
    read_upstream_result,
)


def _response(
    status_code: int,
    *,
    json: object = None,
    content: bytes | None = None,
    headers: dict[str, str] | None = None,
) -> httpx.Response:
    return httpx.Response(status_code, json=json, content=content, headers=headers)


def test_a_not_found_status_maps_to_a_not_found_error() -> None:
    """A 404 stays a definitive answer: no stale row may resurrect the handle."""
    error = map_status_error("user.info", _response(404))

    assert error.status_code == 404
    assert error.upstream_refusal is False


def test_a_rate_limit_maps_to_an_upstream_refusal() -> None:
    """A 429 is a refusal, so the stale row may be served."""
    error = map_status_error("user.info", _response(429))

    assert error.status_code == 429
    assert error.upstream_refusal is True


def test_a_missing_handle_in_a_bad_request_maps_to_a_not_found() -> None:
    """A 400 naming a missing handle is definitive, not a refusal."""
    response = _response(
        400,
        json={"status": "FAILED", "comment": "handles: User with handle ghost not found"},
    )

    error = map_status_error("user.info", response)

    assert error.status_code == 404
    assert error.detail == "handles: User with handle ghost not found"
    assert error.upstream_refusal is False


def test_a_server_error_maps_to_an_upstream_refusal() -> None:
    """A 5xx is a refusal."""
    error = map_status_error("user.info", _response(503))

    assert error.status_code == 503
    assert error.upstream_refusal is True


def test_the_json_envelope_yields_its_result() -> None:
    """A normal envelope is read as the upstream's result."""
    response = _response(
        200,
        json={"status": "OK", "result": [{"handle": "tourist"}]},
        headers={"content-type": "application/json"},
    )

    assert read_upstream_result("user.info", response) == [{"handle": "tourist"}]


def test_an_html_answer_is_refused_even_with_a_200_status() -> None:
    """The challenge page arrives as HTML and can carry a 200 status."""
    response = _response(
        200,
        content=b"<html>Just a moment...</html>",
        headers={"content-type": "text/html; charset=UTF-8"},
    )

    with pytest.raises(CodeforcesAPIError) as raised:
        read_upstream_result("user.info", response)

    assert raised.value.status_code == 502
    assert raised.value.upstream_refusal is True


def test_an_unparsable_body_is_refused() -> None:
    """A body that is not JSON is a refusal, not a crash."""
    response = _response(
        200,
        content=b"not json at all",
        headers={"content-type": "application/json"},
    )

    with pytest.raises(CodeforcesAPIError) as raised:
        read_upstream_result("user.info", response)

    assert raised.value.status_code == 502
    assert raised.value.upstream_refusal is True


@pytest.mark.parametrize("payload", [
    {}, {"status": "OK"}, {"status": "OK", "result": None},
    {"status": "FAILED", "comment": None}, {"status": "FAILED", "comment": 123},
    {"status": "unexpected", "comment": "bad response"}, {"status": []},
])
def test_malformed_envelopes_are_refusals(payload: dict[str, object]) -> None:
    with pytest.raises(CodeforcesAPIError) as raised:
        read_upstream_result("user.info", _response(200, json=payload))
    assert raised.value.status_code == 502
    assert raised.value.upstream_refusal is True


def test_a_failed_envelope_is_an_upstream_refusal() -> None:
    """The FAILED envelope is a refusal."""
    response = _response(
        200,
        json={"status": "FAILED", "comment": "Call limit exceeded"},
        headers={"content-type": "application/json"},
    )

    with pytest.raises(CodeforcesAPIError) as raised:
        read_upstream_result("user.info", response)

    assert raised.value.status_code == 429
    assert raised.value.upstream_refusal is True


def test_a_failed_envelope_naming_a_missing_handle_is_definitive() -> None:
    """A FAILED envelope naming a missing handle must not be a refusal."""
    response = _response(
        200,
        json={"status": "FAILED", "comment": "handles: User with handle ghost not found"},
        headers={"content-type": "application/json"},
    )

    with pytest.raises(CodeforcesAPIError) as raised:
        read_upstream_result("user.info", response)

    assert raised.value.status_code == 404
    assert raised.value.upstream_refusal is False
