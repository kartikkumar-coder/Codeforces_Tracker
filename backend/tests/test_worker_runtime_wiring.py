"""Integration test for the Worker runtime wiring under one simulated Worker.

The deployment depends on three wirings that only ever meet on the Worker
runtime: the D1 database selection, the request-scoped environment binding and
the Durable Object upstream routing. This test proves them together, using the
real production classes over one simulated Worker environment, so a regression
in any of them breaks a single assertion here.
"""

from __future__ import annotations

import json
import sys

import anyio
import httpx
import pytest
from starlette.requests import Request
from starlette.responses import Response
from starlette.types import Scope

from backend.services.cache import CacheService
from backend.services.pacer_state import GLOBAL_PACER_NAME, UpstreamResult
from backend.services.worker_upstream import WorkerUpstreamClient
from backend.storage import D1Database
from backend.storage.context import (
    DatabaseBinding,
    DurableObjectNamespaceBinding,
    DurableObjectResponse,
    DurableObjectStub,
    get_request_environment,
    reset_request_environment,
    set_request_environment,
)
from backend.storage.worker_env import bind_worker_environment
from d1_fakes import (
    FakeD1Binding,
    FakeRequestScope,
    FakeWorkerEnvironment,
    migrated_connection,
)

#: The upstream answer the fake Durable Object gives back for one ticket.
UPSTREAM_RESULT = UpstreamResult(
    status_code=200,
    body='{"status":"OK","result":[{"handle":"tourist"}]}',
    content_type="application/json",
)


class FakeDurableObjectResponse(DurableObjectResponse):
    """The response one fake Durable Object call answers with."""

    def __init__(self, body: str) -> None:
        """Store the body the response carries."""
        self._body = body

    async def text(self) -> str:
        """Return the body the response carries."""
        return self._body


class FakeDurableObjectStub(DurableObjectStub):
    """The stub that answers the pacer commands the upstream client sends."""

    def __init__(self, result: UpstreamResult) -> None:
        """Store the result the object answers a finished ticket with."""
        self._result = result
        self.commands: list[dict[str, object]] = []

    async def fetch(
        self,
        url: str,
        method: str = "POST",
        body: bytes = b"",
    ) -> DurableObjectResponse:
        """Decode the command and answer it the way the Durable Object does."""
        command: dict[str, object] = json.loads(body.decode("utf-8"))
        self.commands.append(command)
        if command.get("action") == "collect":
            return FakeDurableObjectResponse(
                json.dumps({"status": "ready", "payload": self._result.encode()})
            )
        return FakeDurableObjectResponse(
            json.dumps({"status": "queued", "ticket_id": command.get("ticket_id")})
        )


class FakeDurableObjectNamespace(DurableObjectNamespaceBinding):
    """The namespace that owns the one global pacer object."""

    def __init__(self, stub: FakeDurableObjectStub) -> None:
        """Store the stub the namespace hands out."""
        self.stub = stub
        self.names: list[str] = []

    def getByName(self, name: str) -> DurableObjectStub:
        """Record the addressed name and return the stub that owns it."""
        self.names.append(name)
        return self.stub


class WiredWorkerEnvironment(FakeWorkerEnvironment):
    """The Worker environment that carries the D1 binding and the pacer namespace."""

    def __init__(
        self,
        binding: DatabaseBinding,
        namespace: DurableObjectNamespaceBinding,
    ) -> None:
        """Store the database binding and the Durable Object namespace."""
        super().__init__(binding)
        self._namespace = namespace

    @property
    def PACER(self) -> DurableObjectNamespaceBinding:
        """Return the Durable Object namespace the request is bound to."""
        return self._namespace


def _worker_runtime() -> tuple[WiredWorkerEnvironment, FakeDurableObjectNamespace]:
    """Build the simulated Worker runtime: a D1 binding and the global pacer object."""
    connection = migrated_connection()
    stub = FakeDurableObjectStub(UPSTREAM_RESULT)
    namespace = FakeDurableObjectNamespace(stub)
    environment = WiredWorkerEnvironment(FakeD1Binding(connection), namespace)
    return environment, namespace


def test_the_cache_service_writes_through_the_d1_binding_on_the_worker_runtime(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The Worker runtime selects D1 and the cache writes through the bound binding."""
    monkeypatch.setattr(sys, "platform", "emscripten")
    environment, _namespace = _worker_runtime()

    token = set_request_environment(FakeRequestScope(environment))
    try:
        assert isinstance(CacheService().database, D1Database)

        async def write_and_read() -> None:
            """Write one cache entry and read it back through the D1 binding."""
            await CacheService().set("wiring-key", {"value": 1})
            value = await CacheService().get("wiring-key")
            assert value == {"value": 1}

        anyio.run(write_and_read)
    finally:
        reset_request_environment(token)


def test_the_environment_is_bound_for_the_duration_of_a_request() -> None:
    """The middleware binds the Worker environment while the request runs and releases it after."""
    environment, _namespace = _worker_runtime()
    scope: Scope = {
        "type": "http",
        "method": "GET",
        "path": "/",
        "headers": [],
        "query_string": b"",
        "env": environment,
    }
    request = Request(scope)

    async def call_next(_request: Request) -> Response:
        """Answer the request while the environment must be bound."""
        assert get_request_environment() is environment
        return Response("ok")

    response = anyio.run(bind_worker_environment, request, call_next)

    assert response.status_code == 200
    assert get_request_environment() is None


def test_the_upstream_request_runs_inside_the_durable_object() -> None:
    """The upstream request is submitted to the global Durable Object and answered by it."""
    environment, namespace = _worker_runtime()

    token = set_request_environment(FakeRequestScope(environment))
    try:

        async def request_upstream() -> httpx.Response:
            """Ask the upstream client for one Codeforces user."""
            return await WorkerUpstreamClient().get(
                "https://codeforces.com/api/user.info",
                {"handles": "tourist"},
            )

        response = anyio.run(request_upstream)
    finally:
        reset_request_environment(token)

    assert isinstance(response, httpx.Response)
    assert response.status_code == UPSTREAM_RESULT.status_code
    assert response.text == UPSTREAM_RESULT.body

    submit = next(
        command for command in namespace.stub.commands if command["action"] == "submit"
    )
    assert submit["endpoint"] == "user.info"
    assert submit["params"] == [["handles", "tourist"]]

    assert namespace.names
    assert all(name == GLOBAL_PACER_NAME for name in namespace.names)
