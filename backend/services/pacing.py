"""Process-wide pacing for outbound Codeforces API requests."""
import asyncio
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


_global_pacer = AsyncioPacer(get_settings().cf_api_min_request_interval)


def get_global_pacer() -> Pacer:
    """Return the process-wide pacer shared by all Codeforces services."""
    return _global_pacer


__all__ = ["AsyncioPacer", "Pacer", "get_global_pacer"]
