"""Retention, restart and migration tests for the portable pacer result store."""
from __future__ import annotations

import asyncio
from collections.abc import Mapping

import anyio

from backend.services.pacer_retention import (
    EXPIRY_PREFIX, LEGACY_DEADLINE, RESULT_PREFIX, RETENTION_SECONDS, PacerResultRetention,
)
from backend.services.pacer_state import RESULT_KEY_PREFIX, STATE_KEY


class Store:
    def __init__(self) -> None:
        self.values: dict[str, str] = {}
        self.deletions: list[list[str]] = []

    async def read_value(self, key: str) -> str | None:
        return self.values.get(key)

    async def write_values(self, values: Mapping[str, str]) -> None:
        self.values.update(values)

    async def list_keys(self, prefix: str, limit: int) -> list[str]:
        return sorted(key for key in self.values if key.startswith(prefix))[:limit]

    async def delete_keys(self, keys: list[str]) -> None:
        self.deletions.append(keys)
        for key in keys:
            self.values.pop(key, None)


def test_results_survive_retries_restart_and_expire_without_changing_queue_state() -> None:
    async def run() -> None:
        store = Store()
        now = [1_800_000_000.0]
        results = PacerResultRetention(store, lambda: now[0])
        first_expiry = await results.save("a", "payload-a", STATE_KEY, "queue-a")
        now[0] += 10
        second_expiry = await results.save("b", "payload-b", STATE_KEY, "queue-b")
        restarted = PacerResultRetention(store, lambda: now[0])
        assert await restarted.read("a") == await restarted.read("a") == "payload-a"
        assert await restarted.cleanup() == first_expiry
        now[0] = first_expiry
        assert await restarted.cleanup() == second_expiry
        assert await restarted.read("a") is None
        assert await restarted.read("b") == "payload-b"
        assert store.values[STATE_KEY] == "queue-b"
        now[0] = second_expiry
        assert await restarted.cleanup() is None
        assert await restarted.read("b") is None
        assert not any(key.startswith(EXPIRY_PREFIX) for key in store.values)
    anyio.run(run)


def test_legacy_results_get_grace_then_are_removed_in_bounded_batches() -> None:
    async def run() -> None:
        store = Store()
        store.values.update({RESULT_KEY_PREFIX + f"{i:03}": str(i) for i in range(125)})
        now = [1_800_000_000.0]
        results = PacerResultRetention(store, lambda: now[0])
        deadline = now[0] + RETENTION_SECONDS
        assert await results.cleanup() == deadline
        assert await results.read("000") == "0"
        assert LEGACY_DEADLINE in store.values
        now[0] += 100
        restarted = PacerResultRetention(store, lambda: now[0])
        assert await restarted.cleanup() == deadline
        await restarted.save("new", "new-payload", STATE_KEY, "queue")
        now[0] = deadline
        for _ in range(27):
            await restarted.cleanup()
        assert not any(key.startswith(RESULT_KEY_PREFIX) for key in store.values)
        assert LEGACY_DEADLINE not in store.values
        assert store.values[RESULT_PREFIX + "new"] == "new-payload"
        assert all(len(keys) <= 100 for keys in store.deletions)
    anyio.run(run)


def test_cleanup_does_not_delete_a_concurrently_saved_result() -> None:
    async def run() -> None:
        store = Store()
        now = [1_800_000_000.0]
        results = PacerResultRetention(store, lambda: now[0])
        expiry = await results.save("old", "old-payload", STATE_KEY, "old-state")
        now[0] = expiry
        snapshot, resume = asyncio.Event(), asyncio.Event()
        original = store.list_keys

        async def pause_after_snapshot(prefix: str, limit: int) -> list[str]:
            keys = await original(prefix, limit)
            if prefix == EXPIRY_PREFIX:
                snapshot.set()
                await resume.wait()
            return keys

        store.list_keys = pause_after_snapshot  # type: ignore[method-assign]
        cleanup = asyncio.create_task(results.cleanup())
        await snapshot.wait()
        await results.save("new", "new-payload", STATE_KEY, "new-state")
        resume.set()
        await cleanup
        assert await results.read("old") is None
        assert await results.read("new") == "new-payload"
        assert store.values[STATE_KEY] == "new-state"
    anyio.run(run)
