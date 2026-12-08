"""Contract tests for the platform's single global upstream pacer."""
import asyncio
from collections.abc import Sequence
from dataclasses import dataclass, field
from typing import Protocol

import anyio
import pytest

from backend.services.pacer_state import (
    PacerState,
    PacerStorage,
    PacedUpstreamQueue,
    PendingTicket,
    SlotClaim,
    UpstreamResult,
    alarm_time_ms,
    decode_pacer_state,
    encode_pacer_state,
)
from backend.services.pacing import AsyncioPacer

PACING_INTERVAL = 0.5
REQUEST_DURATION = 0.1
TIME_TOLERANCE = 1e-9
UPSTREAM_REQUEST_COUNT = 4


class FakeClock:
    """A monotonic clock whose sleeps advance time deterministically."""

    def __init__(self) -> None:
        self.now = 0.0
        self.sleep_delays: list[float] = []

    def monotonic(self) -> float:
        """Return the current fake time."""
        return self.now

    async def sleep(self, delay: float) -> None:
        """Advance fake time by the requested delay."""
        self.now += delay
        self.sleep_delays.append(delay)
        await anyio.lowlevel.checkpoint()


class InMemoryPacerStorage:
    """The pacer's storage contract, backed by plain dictionaries."""

    def __init__(self) -> None:
        self.state = PacerState(0.0, ())
        self.results: dict[str, str] = {}

    async def load_state(self) -> PacerState:
        """Return the persisted scheduling state."""
        return self.state

    async def save_state(self, state: PacerState) -> None:
        """Replace the persisted scheduling state."""
        self.state = state

    async def complete_ticket(self, ticket_id: str, payload: str, state: PacerState) -> None:
        """Store the result and release the ticket in one step."""
        self.results[ticket_id] = payload
        self.state = state

    async def load_result(self, ticket_id: str) -> str | None:
        """Return the stored result of a finished ticket."""
        return self.results.get(ticket_id)


@dataclass
class UpstreamRecorder:
    """Record the fake-time window of every upstream request."""

    clock: FakeClock
    runs: list[tuple[float, float]] = field(default_factory=list)
    ticket_ids: list[str] = field(default_factory=list)

    async def perform(self, ticket: PendingTicket) -> str:
        """Run one upstream request and record when it ran."""
        started_at = self.clock.now
        self.clock.now += REQUEST_DURATION
        self.runs.append((started_at, self.clock.now))
        self.ticket_ids.append(ticket.ticket_id)
        await anyio.lowlevel.checkpoint()
        return UpstreamResult(status_code=200, body="{}").encode()


class PacerDriver(Protocol):
    """One implementation of the shared upstream-pacing contract."""

    async def run_all(self, tickets: Sequence[PendingTicket]) -> None: ...


class AsyncioPacerDriver:
    """Run upstream requests through the process-wide asyncio pacer."""

    def __init__(self, pacer: AsyncioPacer, recorder: UpstreamRecorder) -> None:
        """Bind the driver to its pacer and its recorder."""
        self._pacer = pacer
        self._recorder = recorder

    async def run_all(self, tickets: Sequence[PendingTicket]) -> None:
        """Let every queued caller compete for the shared slot at once."""
        async def run_one(ticket: PendingTicket) -> None:
            await self._pacer.acquire()
            await self._recorder.perform(ticket)

        await asyncio.gather(*(run_one(ticket) for ticket in tickets))


class DurableObjectQueueDriver:
    """Run upstream requests through the queue the global object uses.

    The object arms an alarm for the next slot and returns; the alarm then
    claims the slot and runs the head ticket. The driver performs the same
    two steps against the injected clock.
    """

    def __init__(self, storage: PacerStorage, clock: FakeClock, recorder: UpstreamRecorder) -> None:
        """Bind the driver to its storage, its clock and its recorder."""
        self._queue = PacedUpstreamQueue(storage, clock.monotonic, PACING_INTERVAL)
        self._clock = clock
        self._recorder = recorder

    async def run_all(self, tickets: Sequence[PendingTicket]) -> None:
        """Queue every ticket, then run them one slot at a time."""
        for ticket in tickets:
            await self._queue.submit(ticket)
        remaining = len(tickets)
        while remaining:
            claim = await self._queue.claim_head()
            if claim.granted:
                await self._queue.run_claimed(claim, self._recorder.perform)
                remaining -= 1
                continue
            if not claim.pending:
                return
            await self._clock.sleep(claim.wait_seconds)


@pytest.fixture
def fake_clock() -> FakeClock:
    """Provide a deterministic monotonic clock and sleep recorder."""
    return FakeClock()


@pytest.fixture
def recorder(fake_clock: FakeClock) -> UpstreamRecorder:
    """Provide a recorder of upstream request timings."""
    return UpstreamRecorder(clock=fake_clock)


@pytest.fixture(params=["asyncio-pacer", "global-object-queue"])
def pacer_driver(
    request: pytest.FixtureRequest,
    fake_clock: FakeClock,
    recorder: UpstreamRecorder,
) -> PacerDriver:
    """Provide each implementation of the shared upstream-pacing contract."""
    match request.param:
        case "asyncio-pacer":
            pacer = AsyncioPacer(
                PACING_INTERVAL,
                clock=fake_clock.monotonic,
                sleeper=fake_clock.sleep,
            )
            return AsyncioPacerDriver(pacer=pacer, recorder=recorder)
        case "global-object-queue":
            storage: PacerStorage = InMemoryPacerStorage()
            return DurableObjectQueueDriver(storage, fake_clock, recorder)
        case unreachable:
            raise AssertionError(f"unexpected pacer driver: {unreachable}")


def test_queued_upstream_requests_are_spaced_and_never_overlap(
    pacer_driver: PacerDriver,
    recorder: UpstreamRecorder,
) -> None:
    """Concurrent upstream requests start at least an interval apart and never overlap."""
    tickets = [
        PendingTicket(ticket_id=f"ticket-{index}", endpoint="user.info")
        for index in range(UPSTREAM_REQUEST_COUNT)
    ]

    async def exercise() -> None:
        await pacer_driver.run_all(tickets)

    anyio.run(exercise)

    starts = [started_at for started_at, _ in recorder.runs]
    assert len(starts) == UPSTREAM_REQUEST_COUNT
    assert sorted(recorder.ticket_ids) == sorted(ticket.ticket_id for ticket in tickets)
    assert all(
        later - earlier >= PACING_INTERVAL - TIME_TOLERANCE
        for earlier, later in zip(starts, starts[1:])
    )
    assert all(
        earlier_finish <= later_start
        for (_, earlier_finish), (later_start, _) in zip(recorder.runs, recorder.runs[1:])
    )


def test_the_persisted_deadline_survives_the_loss_of_the_object(
    fake_clock: FakeClock,
) -> None:
    """A recreated object cannot release a burst of upstream requests."""
    storage: PacerStorage = InMemoryPacerStorage()
    first_object = PacedUpstreamQueue(storage, fake_clock.monotonic, PACING_INTERVAL)

    async def exercise() -> SlotClaim:
        await first_object.submit(PendingTicket("ticket-1", "user.info"))
        claim = await first_object.claim_head()
        assert claim.granted
        await first_object.complete("ticket-1", UpstreamResult(200, "{}").encode())
        recreated_object = PacedUpstreamQueue(storage, fake_clock.monotonic, PACING_INTERVAL)
        await recreated_object.submit(PendingTicket("ticket-2", "user.info"))
        return await recreated_object.claim_head()

    claim = anyio.run(exercise)

    assert not claim.granted
    assert claim.wait_seconds == pytest.approx(PACING_INTERVAL)


def test_no_second_upstream_request_starts_while_one_is_in_flight(
    fake_clock: FakeClock,
) -> None:
    """The in-flight marker keeps a second request out of the upstream API."""
    storage: PacerStorage = InMemoryPacerStorage()
    queue = PacedUpstreamQueue(storage, fake_clock.monotonic, PACING_INTERVAL)

    async def exercise() -> tuple[SlotClaim, SlotClaim]:
        await queue.submit(PendingTicket("ticket-1", "user.info"))
        await queue.submit(PendingTicket("ticket-2", "user.info"))
        first = await queue.claim_head()
        fake_clock.now = PACING_INTERVAL * 2
        return first, await queue.claim_head()

    first, second = anyio.run(exercise)

    assert first.granted
    assert not second.granted


def test_a_failed_upstream_request_releases_the_queue(
    fake_clock: FakeClock,
) -> None:
    """A failed upstream request stores its result and lets the queue proceed."""
    storage: PacerStorage = InMemoryPacerStorage()
    queue = PacedUpstreamQueue(storage, fake_clock.monotonic, PACING_INTERVAL)
    failure = UpstreamResult(200, '{"status":"FAILED","comment":"Call limit exceeded"}').encode()

    async def fail(ticket: PendingTicket) -> str:
        """Return the failed envelope of the upstream request."""
        return failure

    async def exercise() -> tuple[PacerState, SlotClaim, str | None]:
        await queue.submit(PendingTicket("ticket-1", "user.info"))
        await queue.submit(PendingTicket("ticket-2", "user.info"))
        claim = await queue.claim_head()
        released = await queue.run_claimed(claim, fail)
        fake_clock.now = PACING_INTERVAL * 2
        return released, await queue.claim_head(), await queue.collect("ticket-1")

    released, next_claim, stored = anyio.run(exercise)

    assert stored == failure
    assert [ticket.ticket_id for ticket in released.pending] == ["ticket-2"]
    assert next_claim.granted
    assert next_claim.pending[0].ticket_id == "ticket-2"


def test_an_upstream_failure_gives_the_slot_back(
    fake_clock: FakeClock,
) -> None:
    """A raising upstream call gives the slot back instead of wedging the queue."""
    storage: PacerStorage = InMemoryPacerStorage()
    queue = PacedUpstreamQueue(storage, fake_clock.monotonic, PACING_INTERVAL)

    async def explode(ticket: PendingTicket) -> str:
        """Fail the upstream request the way an unexpected runtime error does."""
        raise RuntimeError("the upstream call blew up")

    async def exercise() -> SlotClaim:
        await queue.submit(PendingTicket("ticket-1", "user.info"))
        claim = await queue.claim_head()
        with pytest.raises(RuntimeError):
            await queue.run_claimed(claim, explode)
        fake_clock.now = PACING_INTERVAL * 2
        return await queue.claim_head()

    claim = anyio.run(exercise)

    assert claim.granted
    assert claim.pending[0].ticket_id == "ticket-1"


def test_the_scheduling_state_survives_a_storage_round_trip() -> None:
    """The persisted scheduling state keeps its deadline and its queue."""
    ticket = PendingTicket("ticket-1", "user.info", (("handles", "tourist"),))
    state = PacerState(next_allowed_at=1234.5, pending=(ticket,))

    restored = decode_pacer_state(encode_pacer_state(state))

    assert restored == state


def test_the_alarm_time_is_never_zero() -> None:
    """The runtime rejects an alarm time of zero or less."""
    assert alarm_time_ms(0.0) == 1
    assert alarm_time_ms(2.0) == 2000


def test_an_upstream_result_round_trips_its_content_type() -> None:
    """A stored result keeps the media type the upstream answered with."""
    result = UpstreamResult(200, "{}", "application/json")

    restored = UpstreamResult.decode(result.encode())

    assert restored.status_code == 200
    assert restored.body == "{}"
    assert restored.content_type == "application/json"


def test_an_upstream_result_without_a_content_type_decodes_with_an_empty_one() -> None:
    """A result built without a media type decodes to an empty one."""
    assert UpstreamResult.decode(UpstreamResult(502, "boom").encode()).content_type == ""


def test_an_older_payload_without_a_content_type_still_decodes() -> None:
    """A result stored by an older deploy still decodes."""
    assert UpstreamResult.decode('{"status_code": 200, "body": "{}"}').content_type == ""
