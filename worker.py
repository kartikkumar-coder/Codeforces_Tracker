"""Cloudflare Python Worker entrypoint for the existing FastAPI application."""

from __future__ import annotations

import os
from collections.abc import Awaitable, Callable
from typing import Final

from fastapi import Request
from fastapi.responses import JSONResponse
from starlette.responses import Response
from workers import asgi

_WORKER_DB_PATH: Final = "/tmp/cf_tracker.db"

os.environ.setdefault("DB_PATH", _WORKER_DB_PATH)

from main import app  # noqa: E402


@app.middleware("http")
async def reject_exact_api_root(
    request: Request,
    call_next: Callable[[Request], Awaitable[Response]],
) -> Response:
    """Return JSON for the exact /api path instead of the SPA fallback."""
    if request.url.path == "/api":
        return JSONResponse({"detail": "API endpoint not found"}, status_code=404)
    return await call_next(request)


Default = asgi.entrypoint(app)
