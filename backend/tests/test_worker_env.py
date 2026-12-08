"""Tests for the Worker environment binding middleware."""

from __future__ import annotations

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.requests import Request
from starlette.responses import Response

from backend.storage.context import get_request_environment
from backend.storage.worker_env import (
    bind_worker_environment,
    register_worker_environment,
)


class FakeEnvironment:
    """A stand-in for the Worker environment bindings."""


def _worker_request(environment: FakeEnvironment) -> Request:
    """Build a request whose scope carries a Worker environment."""
    scope: dict[str, object] = {
        "type": "http",
        "method": "GET",
        "path": "/",
        "headers": [],
        "query_string": b"",
        "env": environment,
    }
    return Request(scope)


def _native_request() -> Request:
    """Build a request whose scope carries no Worker environment."""
    scope: dict[str, object] = {
        "type": "http",
        "method": "GET",
        "path": "/",
        "headers": [],
        "query_string": b"",
    }
    return Request(scope)


async def _pass_through(
    request: Request,
    call_next: RequestResponseEndpoint,
) -> Response:
    """A plain middleware that changes nothing, used to check the ordering."""
    return await call_next(request)


@pytest.mark.anyio
async def test_the_environment_is_bound_while_the_route_runs() -> None:
    """The route sees the Worker environment for the duration of the request."""
    fake_environment = FakeEnvironment()
    request = _worker_request(fake_environment)
    expected_response = Response("ok")

    async def call_next(_request: Request) -> Response:
        """Answer the request while the environment is bound."""
        assert get_request_environment() is fake_environment
        return expected_response

    response = await bind_worker_environment(request, call_next)

    assert response is expected_response


@pytest.mark.anyio
async def test_the_environment_is_unbound_after_the_request() -> None:
    """The binding does not outlive the request that carried it."""
    fake_environment = FakeEnvironment()
    request = _worker_request(fake_environment)

    async def call_next(_request: Request) -> Response:
        """Answer the request without inspecting the binding."""
        return Response("ok")

    await bind_worker_environment(request, call_next)

    assert get_request_environment() is None


@pytest.mark.anyio
async def test_a_native_request_without_an_env_passes_straight_through() -> None:
    """A native request has no bindings, so the route is called unchanged."""
    request = _native_request()
    expected_response = Response("ok")
    route_ran = False

    async def call_next(_request: Request) -> Response:
        """Record that the route ran and answer the request."""
        nonlocal route_ran
        route_ran = True
        assert get_request_environment() is None
        return expected_response

    response = await bind_worker_environment(request, call_next)

    assert route_ran is True
    assert response is expected_response
    assert get_request_environment() is None


@pytest.mark.anyio
async def test_the_environment_is_unbound_even_when_the_route_raises() -> None:
    """A failing route does not leave the binding behind."""
    fake_environment = FakeEnvironment()
    request = _worker_request(fake_environment)

    async def call_next(_request: Request) -> Response:
        """Fail the request."""
        raise RuntimeError("the route failed")

    with pytest.raises(RuntimeError, match="the route failed"):
        await bind_worker_environment(request, call_next)

    assert get_request_environment() is None


def test_registering_the_middleware_puts_it_outermost() -> None:
    """The binding middleware wraps every other middleware and every route."""
    app = FastAPI()
    app.middleware("http")(_pass_through)

    register_worker_environment(app)

    middleware = app.user_middleware[0]
    assert middleware.cls is BaseHTTPMiddleware
    assert middleware.kwargs["dispatch"] is bind_worker_environment


def test_a_registered_application_still_serves_a_native_request() -> None:
    """A native request has no bindings, so the application answers it."""
    app = FastAPI()
    register_worker_environment(app)

    @app.get("/probe")
    async def probe() -> dict[str, str]:
        """Answer with a small body."""
        return {"status": "ok"}

    with TestClient(app) as client:
        response = client.get("/probe")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
