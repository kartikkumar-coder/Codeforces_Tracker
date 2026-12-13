"""Tests for the native client that routes upstream requests through the Durable Object."""

from __future__ import annotations

import json
from collections.abc import Mapping, Sequence

import httpx
import pytest

from backend.services import worker_upstream as worker_upstream_module
from backend.services.pacer_state import UpstreamResult
from backend.services.worker_upstream import (
    STATEMENT_READER_HEADERS,
    WorkerUpstreamClient,
    WorkerUpstreamUnavailableError,
    is_public_statement_reader_url,
    is_public_statement_url,
)
from backend.storage.context import (
    DatabaseBinding,
    DurableObjectNamespaceBinding,
    DurableObjectResponse,
    DurableObjectStub,
    WorkerEnvironment,
    get_request_environment,
    reset_request_environment,
    set_request_environment,
)

API_BASE = "https://codeforces.com/api"
READY_RESULT = UpstreamResult(
    status_code=200,
    body="{}",
    content_type="application/json",
)


def test_worker_upstream_preserves_full_statement_url_for_the_worker_allowlist() -> None:
    client = WorkerUpstreamClient(api_base=API_BASE)

    assert client._endpoint_for("https://codeforces.com/problemset/problem/2001/A") == (
        "https://codeforces.com/problemset/problem/2001/A"
    )
    reader_url = "https://r.jina.ai/http://codeforces.com/problemset/problem/2001/A"
    assert client._endpoint_for(reader_url) == reader_url
    assert is_public_statement_url(reader_url)
    assert is_public_statement_reader_url(reader_url)
    assert not is_public_statement_url(
        "https://r.jina.ai/http://codeforces.com.evil.test/problemset/problem/2001/A"
    )
    assert client._endpoint_for(f"{API_BASE}/user.info") == "user.info"


@pytest.mark.anyio
async def test_custom_headers_are_restricted_to_the_statement_reader() -> None:
    client = WorkerUpstreamClient(api_base=API_BASE)

    with pytest.raises(ValueError, match="restricted to the statement reader"):
        await client.get(
            f"{API_BASE}/user.info",
            headers=STATEMENT_READER_HEADERS,
        )


class FakeResponse(DurableObjectResponse):
    """A Durable Object response that carries one canned body."""

    def __init__(self, body: str) -> None:
        """Store the body the fake response will return."""
        self._body = body

    async def text(self) -> str:
        """Return the canned body."""
        return self._body


class FakePacerStub(DurableObjectStub):
    """A Durable Object stub that answers pacer commands from a script."""

    def __init__(self, collect_answers: Sequence[Mapping[str, object]]) -> None:
        """Store the answers the collect command returns, in order."""
        if not collect_answers:
            raise ValueError("the fake pacer needs at least one collect answer")
        self.commands: list[dict[str, object]] = []
        self._collect_answers = list(collect_answers)
        self._collect_count = 0

    async def fetch(
        self,
        url: str,
        method: str = "POST",
        body: bytes = b"",
    ) -> DurableObjectResponse:
        """Decode the command and answer it the way the Durable Object does."""
        command = json.loads(body.decode("utf-8"))
        self.commands.append(command)
        if command.get("action") == "collect":
            index = min(self._collect_count, len(self._collect_answers) - 1)
            self._collect_count += 1
            return FakeResponse(json.dumps(self._collect_answers[index]))
        return FakeResponse(
            json.dumps({"ticket_id": command.get("ticket_id"), "status": "queued"})
        )


class FakePacerNamespace(DurableObjectNamespaceBinding):
    """The namespace that owns the fake global pacer."""

    def __init__(self, stub: DurableObjectStub) -> None:
        """Store the stub the namespace hands out."""
        self._stub = stub
        self.names: list[str] = []

    def getByName(self, name: str) -> DurableObjectStub:
        """Return the stub that owns the requested name."""
        self.names.append(name)
        return self._stub


class FakeWorkerEnvironment(WorkerEnvironment):
    """The Worker environment that exposes the fake pacer namespace."""

    def __init__(self, namespace: DurableObjectNamespaceBinding) -> None:
        """Store the namespace exposed to the request."""
        self._namespace = namespace

    @property
    def DB(self) -> DatabaseBinding:
        """The upstream client never reads the database binding."""
        raise NotImplementedError("the upstream client never reads the database")

    @property
    def PACER(self) -> DurableObjectNamespaceBinding:
        """Return the request's Durable Object namespace."""
        return self._namespace


def _ready_answer() -> Mapping[str, object]:
    """Answer a collect command with one finished upstream result."""
    return {"status": "ready", "payload": READY_RESULT.encode()}


@pytest.mark.anyio
async def test_the_client_returns_the_upstream_result_as_an_http_response() -> None:
    """The client hands the upstream result back as a real httpx response."""
    stub = FakePacerStub([_ready_answer()])
    environment = FakeWorkerEnvironment(FakePacerNamespace(stub))
    token = set_request_environment({"env": environment})
    try:
        response = await WorkerUpstreamClient(api_base=API_BASE).get(
            f"{API_BASE}/user.info",
        )
    finally:
        reset_request_environment(token)

    assert isinstance(response, httpx.Response)
    assert response.status_code == 200
    assert response.text == "{}"
    assert response.headers["content-type"] == "application/json"


@pytest.mark.anyio
async def test_the_response_can_raise_for_status() -> None:
    """A successful response passes the status check the service performs."""
    stub = FakePacerStub([_ready_answer()])
    environment = FakeWorkerEnvironment(FakePacerNamespace(stub))
    token = set_request_environment({"env": environment})
    try:
        response = await WorkerUpstreamClient(api_base=API_BASE).get(
            f"{API_BASE}/user.info",
        )
    finally:
        reset_request_environment(token)

    response.raise_for_status()


@pytest.mark.anyio
async def test_a_refused_response_raises_the_status_error() -> None:
    """A refused response raises the same error httpx raises natively."""
    stub = FakePacerStub(
        [
            {
                "status": "ready",
                "payload": UpstreamResult(502, "upstream refused").encode(),
            }
        ]
    )
    environment = FakeWorkerEnvironment(FakePacerNamespace(stub))
    token = set_request_environment({"env": environment})
    try:
        response = await WorkerUpstreamClient(api_base=API_BASE).get(
            f"{API_BASE}/user.info",
        )
    finally:
        reset_request_environment(token)

    with pytest.raises(httpx.HTTPStatusError):
        response.raise_for_status()


@pytest.mark.anyio
async def test_the_client_submits_the_endpoint_and_the_params() -> None:
    """The submit command carries the endpoint without the base URL and the params as pairs."""
    stub = FakePacerStub([_ready_answer()])
    environment = FakeWorkerEnvironment(FakePacerNamespace(stub))
    token = set_request_environment({"env": environment})
    try:
        await WorkerUpstreamClient(api_base=API_BASE).get(
            f"{API_BASE}/user.info",
            {"handle": "tourist"},
        )
    finally:
        reset_request_environment(token)

    submit = next(
        command for command in stub.commands if command["action"] == "submit"
    )
    assert submit["endpoint"] == "user.info"
    assert submit["params"] == [["handle", "tourist"]]


@pytest.mark.anyio
async def test_the_client_polls_until_the_ticket_is_ready(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The client keeps polling while the ticket is pending and answers when it is ready."""
    monkeypatch.setattr(worker_upstream_module, "TICKET_POLL_INTERVAL_SECONDS", 0.001)
    stub = FakePacerStub(
        [
            {"status": "pending"},
            _ready_answer(),
        ]
    )
    environment = FakeWorkerEnvironment(FakePacerNamespace(stub))
    token = set_request_environment({"env": environment})
    try:
        response = await WorkerUpstreamClient(api_base=API_BASE).get(
            f"{API_BASE}/user.info",
        )
    finally:
        reset_request_environment(token)

    assert response.status_code == 200
    assert response.text == "{}"
    collects = [
        command for command in stub.commands if command["action"] == "collect"
    ]
    assert len(collects) == 2


@pytest.mark.anyio
async def test_the_client_raises_when_no_binding_is_bound() -> None:
    """Without a bound Durable Object the client refuses to run."""
    assert get_request_environment() is None

    with pytest.raises(WorkerUpstreamUnavailableError):
        await WorkerUpstreamClient(api_base=API_BASE).get(
            f"{API_BASE}/user.info",
        )
