"""Process-wide pacing for outbound Codeforces API requests."""
import asyncio
import sys
from collections.abc import Awaitable, Callable
from time import monotonic
from typing import Protocol

from backend.config import get_settings


Clock = Callable[[], float]
Sleeper = Callable[[float], Awaitable[None]]


class Pacer(Protocol):
    """Contract for granting permission to make one upstream request."""

    async def acquire(self) -> None:
        """Wait until the caller may issue an upstream request."""


class AsyncioPacer:
    """Serialize upstream requests and space their starts by a fixed interval."""

    def __init__(
        self,
        min_interval: float,
        clock: Clock = monotonic,
        sleeper: Sleeper = asyncio.sleep,
    ) -> None:
        """Create a pacer with the minimum interval between request starts."""
        self._min_interval = min_interval
        self._clock = clock
        self._sleeper = sleeper
        self._lock = asyncio.Lock()
        self._last_acquired_at: float | None = None

    async def acquire(self) -> None:
        """Wait until the next globally available upstream request slot."""
        async with self._lock:
            now = self._clock()
            if self._last_acquired_at is not None:
                remaining = self._min_interval - (now - self._last_acquired_at)
                if remaining > 0:
                    await self._sleeper(remaining)
            self._last_acquired_at = self._clock()


class NoOpPacer:
    """Grant every upstream slot immediately.

    The Worker runtime paces through the platform's single global Durable
    Object, which owns the one-request-per-interval guarantee for every
    isolate. The process-level pacer must not wait as well, or a request would
    be paced twice and the upstream budget would be spent at half its rate.
    """

    async def acquire(self) -> None:
        """Grant the slot without waiting."""


_global_pacer = AsyncioPacer(get_settings().cf_api_min_request_interval)
_noop_pacer = NoOpPacer()


def get_global_pacer() -> Pacer:
    """Return the process-wide pacer shared by all Codeforces services.

    The Worker runtime has no process-wide upstream budget: the Durable Object
    owns it there, so the local pacer grants every slot.
    """
    if sys.platform == "emscripten":
        return _noop_pacer
    return _global_pacer


__all__ = ["AsyncioPacer", "NoOpPacer", "Pacer", "get_global_pacer"]
