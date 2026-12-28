"""Route upstream Codeforces requests through the platform's global pacer.

The Worker runtime has no TLS socket support, so ``httpx`` cannot reach an
HTTPS upstream there. The Durable Object performs the request with the
runtime's own fetch and owns the one-request-per-interval guarantee for every
isolate, so the caller hands it a ticket and collects the answer.

This module is the native half of that conversation: it imports no runtime
module, so it is unit-testable and it works in both runtimes.
"""

from __future__ import annotations

import asyncio
import json
import re
import time
from collections.abc import Mapping
from typing import Final
from uuid import uuid4

import httpx

from backend.config import get_settings
from backend.services.pacer_state import (
    GLOBAL_PACER_NAME,
    TICKET_POLL_INTERVAL_SECONDS,
    TICKET_POLL_TIMEOUT_SECONDS,
    UpstreamResult,
    parse_pacer_command,
)
from backend.services.pacing import PacerQuotaExhausted
from backend.storage.context import get_request_environment

#: The address the Durable Object stub is called on. It is never resolved: the
#: stub is addressed by name, and the URL only names the action.
PACER_URL_PREFIX: Final = "https://pacer.invalid"
STATEMENT_READER_HEADERS: Final = {
    "X-Respond-With": "html",
    "Accept": "text/html",
}
_CODEFORCES_STATEMENT_URL = re.compile(
    r"https://codeforces\.com/problemset/problem/[1-9][0-9]*/[A-Z][0-9]{0,2}"
)
_READER_STATEMENT_URL = re.compile(
    r"https://r\.jina\.ai/http://codeforces\.com/problemset/problem/[1-9][0-9]*/[A-Z][0-9]{0,2}"
)
_ARCHIVE_STATEMENT_URL = re.compile(
    r"https://codewithsathya\.github\.io/codeforces-problems/content/[1-9][0-9]*:[A-Z][0-9]{0,2}\.html"
)


def is_public_statement_url(url: str) -> bool:
    """Allow only exact public Codeforces statement URLs and their Reader proxy."""
    return bool(
        _CODEFORCES_STATEMENT_URL.fullmatch(url)
        or _READER_STATEMENT_URL.fullmatch(url)
        or _ARCHIVE_STATEMENT_URL.fullmatch(url)
    )


def is_public_statement_reader_url(url: str) -> bool:
    """Report whether a URL is the narrowly scoped public statement fallback."""
    return bool(_READER_STATEMENT_URL.fullmatch(url))


class WorkerUpstreamUnavailableError(RuntimeError):
    """Raised when no Durable Object binding is bound to the current request."""


class WorkerUpstreamClient:
    """An httpx-shaped client that runs its requests inside the Durable Object.

    The native path uses ``httpx.AsyncClient`` directly. This client has the
    same call shape — ``get(url, params)`` returning an ``httpx.Response`` —
    so the service that calls it does not branch on the runtime.
    """

    def __init__(self, api_base: str | None = None) -> None:
        """Bind the client to the upstream base URL it strips from a request."""
        self._api_base = api_base if api_base is not None else get_settings().cf_api_base
        self._closed = False

    @property
    def is_closed(self) -> bool:
        """Report whether the client has been closed."""
        return self._closed

    async def aclose(self) -> None:
        """Close the client."""
        self._closed = True

    def _endpoint_for(self, url: str) -> str:
        """Return the Codeforces endpoint inside one absolute URL."""
        prefix = f"{self._api_base}/"
        if url.startswith(prefix):
            return url[len(prefix) :]
        if is_public_statement_url(url):
            return url
        return url

    async def _call(self, action: str, body: bytes) -> str:
        """Send one command to the global object and return its answer."""
        environment = get_request_environment()
        if environment is None:
            raise WorkerUpstreamUnavailableError(
                "No Durable Object binding is bound to the current request."
            )
        stub = environment.PACER.getByName(GLOBAL_PACER_NAME)
        response = await stub.fetch(
            f"{PACER_URL_PREFIX}/{action}",
            method="POST",
            body=body,
        )
        return await response.text()

    async def get(
        self,
        url: str,
        params: Mapping[str, object] | None = None,
        headers: Mapping[str, str] | None = None,
    ) -> httpx.Response:
        """Run one upstream request through the global object and answer it."""
        if headers is not None:
            normalized_headers = {key.lower(): value for key, value in headers.items()}
            expected_headers = {
                key.lower(): value for key, value in STATEMENT_READER_HEADERS.items()
            }
            if (
                not is_public_statement_reader_url(url)
                or normalized_headers != expected_headers
            ):
                raise ValueError("custom upstream headers are restricted to the statement reader")
        endpoint = self._endpoint_for(url)
        ticket_id = uuid4().hex
        submitted = parse_pacer_command(await self._call(
            "submit",
            json.dumps(
                {
                    "action": "submit",
                    "ticket_id": ticket_id,
                    "endpoint": endpoint,
                    "params": [list(pair) for pair in (params or {}).items()],
                }
            ).encode("utf-8"),
        ))
        if submitted.get("status") == "overloaded":
            raise PacerQuotaExhausted("The global upstream queue is full")

        deadline = time.time() + TICKET_POLL_TIMEOUT_SECONDS
        while True:
            command = parse_pacer_command(
                await self._call(
                    "collect",
                    json.dumps(
                        {"action": "collect", "ticket_id": ticket_id}
                    ).encode("utf-8"),
                )
            )
            if command.get("status") == "ready":
                result = UpstreamResult.decode(str(command["payload"]))
                headers = {}
                if result.content_type:
                    headers["content-type"] = result.content_type
                return httpx.Response(
                    result.status_code,
                    headers=headers,
                    content=result.body,
                    request=httpx.Request("GET", url),
                )
            if time.time() >= deadline:
                raise httpx.TimeoutException(
                    "the global pacer did not answer the upstream ticket"
                )
            await asyncio.sleep(TICKET_POLL_INTERVAL_SECONDS)


__all__ = [
    "PACER_URL_PREFIX",
    "STATEMENT_READER_HEADERS",
    "WorkerUpstreamClient",
    "WorkerUpstreamUnavailableError",
    "is_public_statement_reader_url",
    "is_public_statement_url",
]
