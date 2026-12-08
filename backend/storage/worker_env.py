"""Bind the Worker environment bindings for the duration of a request."""

from __future__ import annotations

from collections.abc import Awaitable, Callable

from fastapi import FastAPI
from starlette.requests import Request
from starlette.responses import Response

from backend.storage.context import (
    RequestScope,
    reset_request_environment,
    set_request_environment,
)


def register_worker_environment(app: FastAPI) -> None:
    """Install the environment binding on one application.

    The middleware is registered last, so it becomes the outermost one: the
    binding is in place before any other middleware or route runs, and the
    scope is restored when the request finishes.
    """
    app.middleware("http")(bind_worker_environment)


async def bind_worker_environment(
    request: Request,
    call_next: Callable[[Request], Awaitable[Response]],
) -> Response:
    """Bind the Worker environment bindings for the duration of the request.

    The services reach the D1 binding and the Durable Object through the
    request-scoped environment, so it must be bound before the route runs. A
    native request carries no ``env`` in its scope, so it passes straight
    through and the local database keeps working.
    """
    scope: RequestScope = request.scope
    if "env" not in request.scope:
        return await call_next(request)
    token = set_request_environment(scope)
    try:
        return await call_next(request)
    finally:
        reset_request_environment(token)


__all__ = ["bind_worker_environment", "register_worker_environment"]
