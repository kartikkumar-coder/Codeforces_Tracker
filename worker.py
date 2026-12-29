"""Cloudflare Python Worker entrypoint for the existing FastAPI application."""

from __future__ import annotations

import asyncio
import json
import os
from collections.abc import Awaitable, Callable, Mapping
from typing import TYPE_CHECKING, Final, cast
from urllib.parse import urlencode, urlsplit
from uuid import uuid4

from fastapi import Request
from fastapi.responses import JSONResponse
from js import AbortSignal, Date, Object
from js import fetch as js_fetch
from pyodide.ffi import JsException, to_js
from starlette.responses import Response
from workers import asgi
from workers import DurableObject, Request as WorkerRequest, Response as WorkerResponse

if TYPE_CHECKING:
    from js import (
        DurableObjectNamespace,
        DurableObjectState,
        DurableObjectStorage,
        Env,
    )

_WORKER_DB_PATH: Final = "/tmp/cf_tracker.db"

os.environ.setdefault("DB_PATH", _WORKER_DB_PATH)

from backend.config import get_settings  # noqa: E402
from backend.site_routes import is_solve_detail_path  # noqa: E402
from backend.services.pacer_retention import PacerResultRetention, RETENTION_SECONDS  # noqa: E402
from backend.services.pacer_state import (  # noqa: E402
    GLOBAL_PACER_NAME,
    STATE_KEY,
    TICKET_POLL_INTERVAL_SECONDS,
    TICKET_POLL_TIMEOUT_SECONDS,
    PacerState,
    PacerQueueFull,
    PacedUpstreamQueue,
    PendingTicket,
    TICKET_LIFETIME_SECONDS,
    UPSTREAM_TIMEOUT_SECONDS,
    UpstreamResult,
    alarm_time_ms,
    decode_pacer_state,
    encode_pacer_state,
    parse_pacer_command,
)
from backend.services.worker_upstream import (  # noqa: E402
    STATEMENT_READER_HEADERS,
    is_public_statement_reader_url,
    is_public_statement_url,
)
from backend.services.pacing import PacerQuotaExhausted  # noqa: E402
from backend.storage.worker_env import register_worker_environment  # noqa: E402
from backend.storage import RequestScope, reset_request_environment, set_request_environment  # noqa: E402
from backend.notification_job import run_notifications  # noqa: E402
from backend.services.workflow_watchdog import WorkflowFetchError, check_workflows  # noqa: E402
from main import app  # noqa: E402


def _now_seconds() -> float:
    """Read the JavaScript clock once, in seconds since the UNIX epoch."""
    return float(Date.now()) / 1000.0


async def _fetch_public_workflow_json(url: str) -> object:
    """Read a fixed public GitHub endpoint with a short timeout and no credentials."""
    signal = AbortSignal.timeout(5000)
    options: dict[str, object] = {
        "method": "GET",
        "headers": {"Accept": "application/vnd.github+json", "User-Agent": "cf-tracker-schedule-watchdog"},
        "redirect": "error",
        "signal": signal,
    }
    try:
        response = await js_fetch(url, to_js(options, dict_converter=Object.fromEntries))
        status = int(response.status)
        if not 200 <= status < 300:
            reason = {403: "http_403", 429: "http_429"}.get(status, "http_error")
            raise WorkflowFetchError(reason)
        body = await response.text()
    except WorkflowFetchError:
        raise
    except Exception:
        reason = "timeout" if signal.aborted else "fetch_error"
        raise WorkflowFetchError(reason) from None
    try:
        return json.loads(str(body))
    except (ValueError, TypeError):
        raise WorkflowFetchError("invalid_json") from None


def _decode_params(raw: object) -> tuple[tuple[str, str], ...]:
    """Parse the query parameters of one upstream request."""
    if not isinstance(raw, list):
        return ()
    return tuple((str(pair[0]), str(pair[1])) for pair in raw)


def _failed_body(comment: str) -> str:
    """Build the failed envelope of an upstream request that never arrived."""
    return json.dumps({"status": "FAILED", "comment": comment})


class DurableObjectPacerStorage:
    """The Durable Object storage behind the portable pacer."""

    def __init__(self, storage: DurableObjectStorage) -> None:
        """Bind the adapter to the object's key-value storage."""
        self._storage = storage
        self.results = PacerResultRetention(self, _now_seconds)

    async def read_value(self, key: str) -> str | None:
        raw = await self._storage.get(key)
        return raw if isinstance(raw, str) else None

    async def write_values(self, values: Mapping[str, str]) -> None:
        # A single bulk put is atomic in Durable Object storage.
        await self._storage.put(dict(values))

    async def list_keys(self, prefix: str, limit: int) -> list[str]:
        entries = await self._storage.list({"prefix": prefix, "limit": limit})
        return list(entries.keys())

    async def delete_keys(self, keys: list[str]) -> None:
        if keys:
            await self._storage.delete(keys)

    async def load_state(self) -> PacerState:
        """Read the persisted scheduling state."""
        return decode_pacer_state(await self._storage.get(STATE_KEY))

    async def save_state(self, state: PacerState) -> None:
        """Persist the scheduling state."""
        await self._storage.put(STATE_KEY, encode_pacer_state(state))

    async def complete_ticket(
        self,
        ticket_id: str,
        payload: str,
        state: PacerState,
    ) -> None:
        """Store the result and the released state in one atomic transaction.

        The result, expiry index and released state use a single bulk put.
        """
        await self.results.save(ticket_id, payload, STATE_KEY, encode_pacer_state(state))

    async def load_result(self, ticket_id: str) -> str | None:
        """Read the stored result of a finished ticket."""
        return await self.results.read(ticket_id)


class GlobalPacer(DurableObject):
    """The platform's single global upstream queue for Codeforces.

    Every Worker isolate addresses this object by the fixed name
    ``GLOBAL_PACER_NAME``: a generated id would hand every caller its own
    queue, and the one-request-per-interval limit would stop being global.

    The object never sleeps. It stores the next allowed upstream time, arms an
    alarm for it and returns, so the runtime can hibernate the object instead
    of billing the wait against the Durable Objects Free budget.
    """

    def __init__(self, ctx: DurableObjectState, env: Env) -> None:
        """Bind the object to its storage and to the shared pacing settings."""
        super().__init__(ctx, env)
        settings = get_settings()
        self._api_base = settings.cf_api_base
        self._storage = DurableObjectPacerStorage(ctx.storage)
        self._queue = PacedUpstreamQueue(
            self._storage,
            _now_seconds,
            settings.cf_api_min_request_interval,
        )

    async def fetch(self, request: WorkerRequest) -> WorkerResponse:
        """Accept one upstream request, or collect one finished ticket."""
        command = parse_pacer_command(await request.text())
        action = command.get("action")
        if action == "submit":
            return await self._submit(command)
        if action == "collect":
            return await self._collect(str(command.get("ticket_id", "")))
        return WorkerResponse.from_json({"error": "unknown pacer action"}, status=400)

    async def _submit(self, command: Mapping[str, object]) -> WorkerResponse:
        """Queue one upstream request and arm the alarm for its slot."""
        ticket = PendingTicket(
            ticket_id=str(command.get("ticket_id", uuid4().hex)),
            endpoint=str(command.get("endpoint", "")),
            params=_decode_params(command.get("params")),
            expires_at=_now_seconds() + TICKET_LIFETIME_SECONDS,
        )
        try:
            state = await self._queue.submit(ticket)
        except PacerQueueFull:
            # A prior alarm may have exhausted its retries after a storage error.
            await self._arm_alarm(_now_seconds() + 1)
            return WorkerResponse.from_json({"status": "overloaded"}, status=503)
        await self._arm_alarm(state.next_allowed_at)
        return WorkerResponse.from_json(
            {"ticket_id": ticket.ticket_id, "status": "queued"},
        )

    async def _collect(self, ticket_id: str) -> WorkerResponse:
        """Return the result of a finished ticket, if it is ready."""
        payload = await self._queue.collect(ticket_id)
        if payload is None:
            return WorkerResponse.from_json({"status": "pending"})
        return WorkerResponse.from_json({"status": "ready", "payload": payload})

    async def alarm(self) -> None:
        """Run the head ticket once its slot opens.

        The alarm is at-least-once and is retried with exponential backoff, so
        this handler claims one ticket, runs it once and stores the result
        against it: a retry finds no pending head and does nothing.
        """
        maintenance_at = await self._storage.results.cleanup()
        if maintenance_at is not None:
            await self._arm_alarm(maintenance_at)
        claim = await self._queue.claim_head()
        if claim.expired_count:
            await self._arm_alarm(_now_seconds() + RETENTION_SECONDS)
        if not claim.granted:
            if claim.pending:
                # An upstream call may still be in flight after its slot opens.
                retry_at = claim.next_allowed_at if claim.wait_seconds > 0 else _now_seconds() + 1
                await self._arm_alarm(retry_at)
            return
        released = await self._queue.run_claimed(claim, self._run_ticket)
        await self._arm_alarm(_now_seconds() + RETENTION_SECONDS)
        if released.pending:
            await self._arm_alarm(released.next_allowed_at)

    async def _run_ticket(self, ticket: PendingTicket) -> str:
        """Run one claimed ticket: perform its upstream request, or grant the slot."""
        if not ticket.endpoint:
            return UpstreamResult(status_code=200, body="").encode()
        return await self._fetch_upstream(ticket)

    async def _fetch_upstream(self, ticket: PendingTicket) -> str:
        """Perform one upstream Codeforces request and encode its outcome.

        The request goes through the JavaScript fetch, because the Worker
        runtime has no SSL socket support: only the runtime's own fetch can
        reach an HTTPS upstream.
        """
        if is_public_statement_url(ticket.endpoint):
            if ticket.params:
                return UpstreamResult(400, _failed_body("Invalid statement request")).encode()
            url = ticket.endpoint
        elif ticket.endpoint.startswith("https://"):
            return UpstreamResult(400, _failed_body("Unsupported upstream URL")).encode()
        else:
            url = f"{self._api_base}/{ticket.endpoint}"
        if ticket.params:
            url = f"{url}?{urlencode(ticket.params)}"
        remaining = UPSTREAM_TIMEOUT_SECONDS
        if ticket.expires_at is not None:
            remaining = min(remaining, ticket.expires_at - _now_seconds())
        signal = AbortSignal.timeout(max(1, int(remaining * 1000)))
        options: dict[str, object] = {"signal": signal}
        if is_public_statement_reader_url(url):
            options["headers"] = STATEMENT_READER_HEADERS
        try:
            response = await js_fetch(url, to_js(options, dict_converter=Object.fromEntries))
            raw_content_type = response.headers.get("content-type")
            content_type = raw_content_type if isinstance(raw_content_type, str) else ""
            body = await response.text()
        except JsException:
            if signal.aborted:
                return UpstreamResult(504, _failed_body("Upstream request timed out")).encode()
            return UpstreamResult(502, _failed_body("Upstream request failed")).encode()
        return UpstreamResult(int(response.status), body, content_type).encode()

    async def _arm_alarm(self, next_allowed_at: float) -> None:
        """Keep the earliest alarm for either queued work or result cleanup."""
        desired = alarm_time_ms(next_allowed_at)
        current = await self.ctx.storage.getAlarm()
        if current is None or int(current) > desired:
            await self.ctx.storage.setAlarm(desired)


class DurableObjectPacer:
    """The Pacer seam backed by the platform's single global Durable Object.

    The object owns the upstream deadline, so every Worker isolate shares one
    queue. ``acquire`` satisfies the ``Pacer`` protocol for a caller that
    issues the upstream request itself; ``run_upstream`` is the production
    path, because the object performs the request and therefore owns the whole
    one-request-per-interval guarantee.
    """

    def __init__(self, namespace: DurableObjectNamespace) -> None:
        """Bind the pacer to the namespace that owns the global object."""
        self._namespace = namespace

    async def acquire(self) -> None:
        """Wait until the caller may issue an upstream request."""
        await self._await_ticket(await self._submit("", ()))

    async def run_upstream(
        self,
        endpoint: str,
        params: Mapping[str, str],
    ) -> UpstreamResult:
        """Run one upstream request through the global queue."""
        ticket_id = await self._submit(endpoint, tuple(params.items()))
        return await self._await_ticket(ticket_id)

    async def _submit(self, endpoint: str, params: tuple[tuple[str, str], ...]) -> str:
        """Submit one ticket to the global object and return its ticket id."""
        ticket_id = uuid4().hex
        body = json.dumps(
            {
                "action": "submit",
                "ticket_id": ticket_id,
                "endpoint": endpoint,
                "params": [list(pair) for pair in params],
            }
        ).encode()
        submitted = parse_pacer_command(await self._call("submit", body))
        if submitted.get("status") == "overloaded":
            raise PacerQuotaExhausted("The global upstream queue is full")
        return ticket_id

    async def _await_ticket(self, ticket_id: str) -> UpstreamResult:
        """Poll the global object until the ticket carries its result."""
        deadline = _now_seconds() + TICKET_POLL_TIMEOUT_SECONDS
        while True:
            body = await self._call(
                "collect",
                json.dumps({"action": "collect", "ticket_id": ticket_id}).encode(),
            )
            command = parse_pacer_command(body)
            if command.get("status") == "ready":
                return UpstreamResult.decode(str(command["payload"]))
            if _now_seconds() >= deadline:
                raise TimeoutError(f"the global pacer did not answer ticket {ticket_id}")
            await asyncio.sleep(TICKET_POLL_INTERVAL_SECONDS)

    async def _call(self, action: str, body: bytes) -> str:
        """Send one command to the global object and return its answer."""
        stub = self._namespace.getByName(GLOBAL_PACER_NAME)
        response = await stub.fetch(f"https://pacer.invalid/{action}", method="POST", body=body)
        return await response.text()


register_worker_environment(app)


@app.middleware("http")
async def reject_exact_api_root(
    request: Request,
    call_next: Callable[[Request], Awaitable[Response]],
) -> Response:
    """Return JSON for the exact /api path instead of the SPA fallback."""
    if request.url.path == "/api":
        return JSONResponse({"detail": "API endpoint not found"}, status_code=404)
    return await call_next(request)


class Default(asgi.entrypoint(app)):
    """Serve the ASGI app and run scheduled notification checks."""

    async def fetch(self, request: WorkerRequest) -> object:
        """Validate solver URLs before the static asset wildcard rewrite."""
        path = urlsplit(request.url).path
        if path.startswith("/solve/"):
            if path != "/solve/" and not is_solve_detail_path(path):
                return WorkerResponse(
                    '<!doctype html><html lang="en"><head><meta name="robots" content="noindex">'
                    '<title>Page not found</title></head><body><h1>Page not found</h1>'
                    '<p><a href="/practice">Return to Practice</a></p></body></html>',
                    status=404, headers={"Content-Type": "text/html; charset=utf-8"},
                ).js_object
            return await self.env.ASSETS.fetch(request.js_object if isinstance(request, WorkerRequest) else request)
        return await super().fetch(request)

    async def scheduled(self, controller: object, env: object, ctx: object) -> None:
        token = set_request_environment(cast(RequestScope, {"env": self.env}))
        try:
            try:
                await run_notifications()
            finally:
                await check_workflows(_fetch_public_workflow_json, _now_seconds())
        finally:
            reset_request_environment(token)
