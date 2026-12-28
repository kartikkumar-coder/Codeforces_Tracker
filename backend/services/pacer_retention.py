"""Bounded retention for Durable Object upstream results."""
from __future__ import annotations

from collections.abc import Callable, Mapping
from typing import Protocol

from backend.services.pacer_state import RESULT_KEY_PREFIX

RESULT_PREFIX = "pacer:v2:result:"
EXPIRY_PREFIX = "pacer:v2:expiry:"
LEGACY_DEADLINE = "pacer:v2:legacy-cleanup-after"
RETENTION_SECONDS = 300
_BATCH = 50  # At most 100 keys are deleted in one storage operation.
_LEGACY_BATCH = 5  # Legacy entries contain full upstream responses.


class RetentionStorage(Protocol):
    """The small key/value surface used by the Durable Object adapter."""

    async def read_value(self, key: str) -> str | None: ...
    async def write_values(self, values: Mapping[str, str]) -> None: ...
    async def list_keys(self, prefix: str, limit: int) -> list[str]: ...
    async def delete_keys(self, keys: list[str]) -> None: ...


class PacerResultRetention:
    """Retain retryable results briefly and incrementally remove old data."""

    def __init__(self, storage: RetentionStorage, clock: Callable[[], float]) -> None:
        self._storage = storage
        self._clock = clock

    async def save(self, ticket_id: str, payload: str, state_key: str, state: str) -> float:
        """Write the result, expiry index and released queue state together."""
        expires_ms = int((self._clock() + RETENTION_SECONDS) * 1000)
        index = f"{EXPIRY_PREFIX}{expires_ms:016d}:{ticket_id}"
        await self._storage.write_values({RESULT_PREFIX + ticket_id: payload, index: ticket_id, state_key: state})
        return expires_ms / 1000

    async def read(self, ticket_id: str) -> str | None:
        """Allow repeated collection, including of pre-upgrade results."""
        value = await self._storage.read_value(RESULT_PREFIX + ticket_id)
        return value if value is not None else await self._storage.read_value(RESULT_KEY_PREFIX + ticket_id)

    async def cleanup(self) -> float | None:
        """Delete a bounded batch and return the next maintenance time, if any."""
        now_ms = int(self._clock() * 1000)
        indexes = await self._storage.list_keys(EXPIRY_PREFIX, _BATCH)
        delete: list[str] = []
        next_at: float | None = None
        for index in indexes:
            raw = index.removeprefix(EXPIRY_PREFIX)
            timestamp, separator, ticket_id = raw.partition(":")
            if not separator or not timestamp.isdigit() or not ticket_id:
                delete.append(index)
                continue
            expires_ms = int(timestamp)
            if expires_ms > now_ms:
                next_at = expires_ms / 1000
                break
            delete.extend((index, RESULT_PREFIX + ticket_id))
        if delete:
            await self._storage.delete_keys(delete)
        if len(indexes) == _BATCH and next_at is None:
            next_at = (now_ms + 1) / 1000

        # Existing results have no timestamp. Keep them for one full retention
        # period after first observation so old clients can still collect them.
        legacy = await self._storage.list_keys(RESULT_KEY_PREFIX, 1)
        if legacy:
            deadline = await self._storage.read_value(LEGACY_DEADLINE)
            if deadline is None:
                deadline = str(now_ms + RETENTION_SECONDS * 1000)
                await self._storage.write_values({LEGACY_DEADLINE: deadline})
            legacy_ms = int(deadline)
            if legacy_ms <= now_ms:
                old_keys = await self._storage.list_keys(RESULT_KEY_PREFIX, _LEGACY_BATCH)
                if len(old_keys) < _LEGACY_BATCH:
                    old_keys.append(LEGACY_DEADLINE)
                await self._storage.delete_keys(old_keys)
                legacy_at = (now_ms + 1) / 1000
            else:
                legacy_at = legacy_ms / 1000
            next_at = legacy_at if next_at is None else min(next_at, legacy_at)
        elif await self._storage.read_value(LEGACY_DEADLINE) is not None:
            await self._storage.delete_keys([LEGACY_DEADLINE])
        return next_at
