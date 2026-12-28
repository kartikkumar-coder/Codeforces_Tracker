"""Read the Codeforces upstream's answer and map the ways it can refuse.

The upstream answers in three shapes: the JSON envelope the API promises, an
HTTP error, and — during a contest — a Cloudflare challenge page that can even
carry a 200 status. This module owns the reading of those shapes, so the
service that calls it only owns the cache and the pacing.
"""

from __future__ import annotations

import logging
import re
from typing import Any, Final, Optional

import httpx

logger = logging.getLogger(__name__)

_USER_NOT_FOUND_COMMENT: Final[re.Pattern[str]] = re.compile(
    r"user with handle\s+\S+\s+not found",
    re.IGNORECASE,
)


class CodeforcesAPIError(Exception):
    """Custom exception for Codeforces API errors.

    `upstream_refusal` is True when the upstream refused to answer: a timeout,
    a 429, a 5xx, a FAILED envelope, or a non-JSON challenge page. A definitive
    answer - a 404, or a 400 naming a missing handle - leaves it False, because
    a stale row must not resurrect a handle that no longer exists.
    """

    def __init__(
        self,
        message: str,
        status_code: int = 400,
        detail: Optional[str] = None,
        *,
        upstream_refusal: bool = False,
    ):
        super().__init__(message)
        self.status_code = status_code
        self.detail = detail
        self.upstream_refusal = upstream_refusal


def map_status_error(endpoint: str, response: httpx.Response) -> CodeforcesAPIError:
    """Map one failed HTTP status into the platform's error."""
    status_code = response.status_code
    logger.error(
        f"HTTP error for {endpoint}: {status_code} - {response.text[:200]}"
    )
    if status_code == 404:
        return CodeforcesAPIError("Resource not found", status_code=404)
    if status_code == 429:
        return CodeforcesAPIError(
            "Rate limit exceeded",
            status_code=429,
            upstream_refusal=True,
        )
    detail = None
    if status_code == 400:
        try:
            payload = response.json()
        except ValueError:
            payload = {}
        comment = payload.get("comment") if isinstance(payload, dict) else None
        if isinstance(comment, str):
            detail = comment
            if _USER_NOT_FOUND_COMMENT.search(comment):
                return CodeforcesAPIError(
                    "User not found",
                    status_code=404,
                    detail=detail,
                )
    return CodeforcesAPIError(
        f"API error: {status_code}",
        status_code=status_code,
        detail=detail,
        upstream_refusal=status_code >= 500,
    )


def read_upstream_result(endpoint: str, response: httpx.Response) -> Any:
    """Read the upstream's result, or refuse the answer it gave.

    A challenge page arrives as HTML and can carry a 200 status, so the media
    type — not the status — is what tells a refusal from an answer.
    """
    content_type = response.headers.get("content-type", "").lower()
    if content_type and "json" not in content_type:
        logger.warning(
            f"Codeforces returned a non-JSON response for {endpoint}"
            f" (content-type {content_type!r}, status {response.status_code})"
        )
        raise CodeforcesAPIError(
            "Upstream refused the request",
            status_code=502,
            upstream_refusal=True,
        )

    try:
        data = response.json()
    except ValueError:
        logger.warning(
            f"Codeforces returned an unparsable response for {endpoint}"
            f" (status {response.status_code})"
        )
        raise CodeforcesAPIError(
            "Upstream refused the request",
            status_code=502,
            upstream_refusal=True,
        ) from None
    if not isinstance(data, dict):
        logger.warning(
            f"Codeforces returned an unexpected payload for {endpoint}"
        )
        raise CodeforcesAPIError(
            "Upstream refused the request",
            status_code=502,
            upstream_refusal=True,
        )

    status = data.get("status")
    comment = data.get("comment")
    if (status not in ("OK", "FAILED") or (status == "OK" and data.get("result") is None)
            or (status == "FAILED" and (not isinstance(comment, str) or not comment.strip()))):
        logger.warning("Codeforces returned a malformed envelope for %s", endpoint)
        raise CodeforcesAPIError("Upstream refused the request", status_code=502, upstream_refusal=True)

    if status == "FAILED":
        assert isinstance(comment, str)
        logger.warning(f"Codeforces API error: {comment}")
        if "call limit exceeded" in comment.lower():
            raise CodeforcesAPIError(
                "Rate limit exceeded",
                status_code=429,
                detail=comment,
                upstream_refusal=True,
            )
        if _USER_NOT_FOUND_COMMENT.search(comment):
            raise CodeforcesAPIError(
                "User not found",
                status_code=404,
                detail=comment,
            )
        raise CodeforcesAPIError(
            comment,
            status_code=400,
            detail=comment,
            upstream_refusal=True,
        )

    return data["result"]


__all__ = [
    "CodeforcesAPIError",
    "map_status_error",
    "read_upstream_result",
]
