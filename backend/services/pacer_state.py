"""Portable slot-claiming logic for the platform's single global upstream pacer.

The Durable Object pacer and the native test suite drive the SAME code, so the
one-request-per-interval guarantee is proved once and holds in both runtimes.

Nothing in this module imports a runtime: it is pure arithmetic over an
explicit state plus a narrow storage protocol. The native test suite injects a
fake clock and an in-memory store; the Durable Object injects its own storage
and the JavaScript clock.
"""

from __future__ import annotations

import json
from collections.abc import Awaitable, Callable, Mapping
from dataclasses import dataclass
from typing import Final, Protocol

#: The fixed name of the single global pacer object. Every Worker isolate must
#: address this exact name: a generated id would hand every caller its own
#: object, and the upstream limit would stop being global.
GLOBAL_PACER_NAME: Final = "global-pacer"

#: The persisted storage key of the pacer's scheduling state.
STATE_KEY: Final = "pacer:state"

#: The persisted storage-key prefix of one finished upstream ticket.
RESULT_KEY_PREFIX: Final = "pacer:result:"

#: How often the Worker collects a finished ticket from the global object.
TICKET_POLL_INTERVAL_SECONDS: Final = 0.25

#: How long the Worker waits for a ticket before it gives up.
TICKET_POLL_TIMEOUT_SECONDS: Final = 30.0

#: A source of the current time, in seconds since the UNIX epoch.
Clock = Callable[[], float]

#: The upstream call the pacer runs for one claimed ticket.
Perform = Callable[["PendingTicket"], Awaitable[str]]


@dataclass(frozen=True, slots=True)
class PendingTicket:
    """One upstream request waiting for the global slot."""

    ticket_id: str
    endpoint: str
    params: tuple[tuple[str, str], ...] = ()


@dataclass(frozen=True, slots=True)
class PacerState:
    """The persisted scheduling state of the global upstream pacer."""

    next_allowed_at: float
    pending: tuple[PendingTicket, ...] = ()


@dataclass(frozen=True, slots=True)
class UpstreamResult:
    """The outcome of one upstream Codeforces request.

    ``content_type`` is the upstream's media type. Codeforces answers API
    traffic with an HTML Cloudflare challenge page during a contest, and that
    page can carry a 200 status, so the media type is the only reliable signal
    that the response is not the JSON envelope the API promises.
    """

    status_code: int
    body: str
    content_type: str = ""

    def encode(self) -> str:
        """Encode the result for storage against the ticket."""
        return json.dumps(
            {
                "status_code": self.status_code,
                "body": self.body,
                "content_type": self.content_type,
            }
        )

    @classmethod
    def decode(cls, payload: str) -> "UpstreamResult":
        """Parse a stored ticket result."""
        data = json.loads(payload)
        return cls(
            status_code=int(data["status_code"]),
            body=str(data["body"]),
            content_type=str(data.get("content_type", "")),
        )


def encode_pacer_state(state: PacerState) -> str:
    """Encode the scheduling state for the pacer's storage."""
    return json.dumps(
        {
            "next_allowed_at": state.next_allowed_at,
            "pending": [
                {
                    "ticket_id": ticket.ticket_id,
                    "endpoint": ticket.endpoint,
                    "params": [list(pair) for pair in ticket.params],
                }
                for ticket in state.pending
            ],
        }
    )


def decode_pacer_state(raw: object) -> PacerState:
    """Parse the scheduling state out of the pacer's storage."""
    if not isinstance(raw, str):
        return PacerState(0.0, ())
    data = json.loads(raw)
    return PacerState(
        next_allowed_at=float(data["next_allowed_at"]),
        pending=tuple(
            PendingTicket(
                ticket_id=str(item["ticket_id"]),
                endpoint=str(item["endpoint"]),
                params=tuple((str(key), str(value)) for key, value in item["params"]),
            )
            for item in data["pending"]
        ),
    )


def parse_pacer_command(raw: str) -> Mapping[str, object]:
    """Parse one pacer command out of a request body."""
    data = json.loads(raw)
    if not isinstance(data, dict):
        raise ValueError("a pacer command must be a JSON object")
    return {str(key): value for key, value in data.items()}


def alarm_time_ms(next_allowed_at: float) -> int:
    """Return the alarm time in milliseconds, never zero.

    The Durable Objects runtime rejects an alarm time of zero or less, so the
    very first slot still has to ask for a positive time.
    """
    return max(1, int(next_allowed_at * 1000))


@dataclass(frozen=True, slots=True)
class SlotClaim:
    """The outcome of one attempt to claim the global upstream slot.

    ``wait_seconds`` is the time left until the slot opens, so a caller that
    cannot run now knows when to try again.
    """

    granted: bool
    pending: tuple[PendingTicket, ...]
    next_allowed_at: float
    wait_seconds: float


class PacerStorage(Protocol):
    """The persistence the portable pacer needs."""

    async def load_state(self) -> PacerState: ...

    async def save_state(self, state: PacerState) -> None: ...

    async def complete_ticket(
        self,
        ticket_id: str,
        payload: str,
        state: PacerState,
    ) -> None: ...

    async def load_result(self, ticket_id: str) -> str | None: ...


class PacedUpstreamQueue:
    """The serialised upstream queue: one slot, one request in flight.

    The persisted deadline survives the eviction of the object, so a recreated
    object cannot release a burst of upstream requests. The in-flight marker
    lives in memory because it describes the live object: an evicted object has
    no request in flight, and a marker that outlived it would wedge the queue.
    """

    def __init__(
        self,
        storage: PacerStorage,
        clock: Clock,
        min_interval: float,
    ) -> None:
        """Bind the queue to its storage, its clock and the upstream interval."""
        self._storage = storage
        self._clock = clock
        self._min_interval = min_interval
        self._upstream_in_flight = False

    async def submit(self, ticket: PendingTicket) -> PacerState:
        """Queue one upstream request behind the current slot."""
        state = await self._storage.load_state()
        submitted = PacerState(state.next_allowed_at, (*state.pending, ticket))
        await self._storage.save_state(submitted)
        return submitted

    async def claim_head(self) -> SlotClaim:
        """Claim the global slot for the head ticket, or report the wait.

        The claim advances the persisted deadline and raises the in-flight
        marker in one operation, before the caller may touch the upstream API.
        """
        state = await self._storage.load_state()
        now = self._clock()
        wait_seconds = max(0.0, state.next_allowed_at - now)
        if not state.pending or self._upstream_in_flight or wait_seconds > 0.0:
            return SlotClaim(False, state.pending, state.next_allowed_at, wait_seconds)
        self._upstream_in_flight = True
        next_allowed_at = now + self._min_interval
        await self._storage.save_state(PacerState(next_allowed_at, state.pending))
        return SlotClaim(True, state.pending, next_allowed_at, 0.0)

    async def complete(self, ticket_id: str, payload: str) -> PacerState:
        """Store the result of one upstream request and release the slot."""
        state = await self._storage.load_state()
        released = PacerState(
            state.next_allowed_at,
            tuple(ticket for ticket in state.pending if ticket.ticket_id != ticket_id),
        )
        await self._storage.complete_ticket(ticket_id, payload, released)
        self._upstream_in_flight = False
        return released

    async def run_claimed(self, claim: SlotClaim, perform: Perform) -> PacerState:
        """Run the claimed ticket's upstream request and store the result."""
        ticket = claim.pending[0]
        try:
            payload = await perform(ticket)
        except Exception:
            # The slot goes back so a failed request cannot wedge the queue.
            # The failure itself is not swallowed: the caller still sees it.
            self._upstream_in_flight = False
            raise
        return await self.complete(ticket.ticket_id, payload)

    async def collect(self, ticket_id: str) -> str | None:
        """Return the stored result of a finished ticket, if it is ready."""
        return await self._storage.load_result(ticket_id)


__all__ = [
    "Clock",
    "GLOBAL_PACER_NAME",
    "PacerState",
    "PacerStorage",
    "PacedUpstreamQueue",
    "PendingTicket",
    "Perform",
    "RESULT_KEY_PREFIX",
    "STATE_KEY",
    "SlotClaim",
    "TICKET_POLL_INTERVAL_SECONDS",
    "TICKET_POLL_TIMEOUT_SECONDS",
    "UpstreamResult",
    "alarm_time_ms",
    "decode_pacer_state",
    "encode_pacer_state",
    "parse_pacer_command",
]
