"""Bound public statement bodies before buffering them for parsing."""
from __future__ import annotations

from typing import Any

import httpx

MAX_STATEMENT_BYTES = 4_000_000


class StatementResponseTooLarge(Exception):
    """The public statement exceeded the allowed decoded body size."""


async def read_worker_statement(response: Any) -> str:
    """Read a Worker fetch response through its JavaScript stream reader."""
    if response.body is None:
        return ""
    reader = response.body.getReader()
    body = bytearray()
    while True:
        chunk = await reader.read()
        if chunk.done:
            break
        if int(chunk.value.byteLength) > MAX_STATEMENT_BYTES - len(body):
            try:
                await reader.cancel()
            finally:
                raise StatementResponseTooLarge()
        body.extend(bytes(chunk.value.to_py()))
    return body.decode("utf-8-sig", errors="replace")


async def fetch_statement_response(client: Any, url: str, headers: dict[str, str] | None = None) -> httpx.Response:
    """Stream native HTTP responses and validate already-bounded Worker responses."""
    if not isinstance(client, httpx.AsyncClient):
        # WorkerUpstreamClient obtains its body from the globally paced Worker fetch.
        response = await client.get(url, **({"headers": headers} if headers else {}))
        if len(response.content) > MAX_STATEMENT_BYTES:
            raise StatementResponseTooLarge()
        return response
    async with client.stream("GET", url, headers=headers) as response:
        body = bytearray()
        async for chunk in response.aiter_bytes():
            if len(chunk) > MAX_STATEMENT_BYTES - len(body):
                raise StatementResponseTooLarge()
            body.extend(chunk)
        return httpx.Response(response.status_code, content=bytes(body), request=response.request,
                              headers={"content-type": response.headers.get("content-type", "")})
