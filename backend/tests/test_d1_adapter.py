"""Tests for the Cloudflare D1 storage adapter."""

from __future__ import annotations

from typing import TYPE_CHECKING

import anyio
import pytest

from backend.services.cache import CacheService
from backend.services.friends import (
    FriendAlreadyExistsError,
    FriendListFullError,
    FriendsService,
)
from backend.storage import D1BindingUnavailableError, D1Database, SqliteDatabase
from d1_fakes import d1_environment, migrated_connection, seed_accounts

if TYPE_CHECKING:
    from pathlib import Path

    from backend.storage import Database

ACCOUNT_A = "account-a"
ACCOUNT_B = "account-b"


async def _cache_outcomes(database: Database) -> dict[str, object]:
    """Exercise the cache service and return every observable outcome."""
    service = CacheService(database)
    service.settings = service.settings.model_copy(update={"cache_max_size": 3})
    await service.init_db()

    await service.set("one", {"value": 1}, ttl=3600)
    await service.set("two", {"value": 2}, ttl=3600)
    await service.set("three", {"value": 3}, ttl=3600)
    await service.set("four", {"value": 4}, ttl=3600)
    evicted = await service.get("one")
    removed = await service.delete("two")
    removed_again = await service.delete("two")
    await service.set("stale", {"value": 5}, ttl=-1)
    expired = await service.get("stale")
    stats_before = await service.get_stats()
    cleaned = await service.cleanup_expired()
    stats_after = await service.get_stats()
    cleared = await service.clear()
    stats_cleared = await service.get_stats()

    return {
        "evicted": evicted,
        "removed": removed,
        "removed_again": removed_again,
        "expired": expired,
        "stats_before": stats_before,
        "cleaned": cleaned,
        "stats_after": stats_after,
        "cleared": cleared,
        "stats_cleared": stats_cleared,
    }


async def _friend_outcomes(database: Database) -> dict[str, object]:
    """Exercise the friend service and return every observable outcome."""
    service = FriendsService(database)
    await service.init_db()
    await seed_accounts(database, ACCOUNT_A, ACCOUNT_B)

    outcomes: dict[str, object] = {}
    outcomes["first"] = await service.add_friend(ACCOUNT_A, "Petr")
    try:
        await service.add_friend(ACCOUNT_A, "PETR")
    except FriendAlreadyExistsError:
        outcomes["duplicate"] = "duplicate"
    outcomes["listed"] = await service.list_friend_handles(ACCOUNT_A)
    outcomes["reverse"] = await service.add_friend(ACCOUNT_B, "tourist")
    outcomes["removed"] = await service.remove_friend(ACCOUNT_A, "PETR")
    outcomes["missing"] = await service.remove_friend(ACCOUNT_A, "petr")
    return outcomes


async def _race_adds(
    service: FriendsService,
    owner: str,
    handles: list[str],
) -> list[str]:
    """Add every handle concurrently and report each outcome."""
    outcomes: list[str] = []

    async def add(handle: str) -> None:
        try:
            await service.add_friend(owner, handle)
        except FriendAlreadyExistsError:
            outcomes.append("duplicate")
        except FriendListFullError:
            outcomes.append("full")
        else:
            outcomes.append("added")

    async with anyio.create_task_group() as group:
        for handle in handles:
            group.start_soon(add, handle)
    return outcomes


@pytest.mark.anyio
async def test_cache_service_on_d1_matches_the_sqlite_outcomes(tmp_path: Path) -> None:
    """The D1 path caches, expires and evicts exactly like the SQLite path."""
    connection = migrated_connection()
    async with d1_environment(connection) as d1:
        sqlite_outcomes = await _cache_outcomes(SqliteDatabase(str(tmp_path / "cache.db")))
        d1_outcomes = await _cache_outcomes(d1)

    assert d1_outcomes == sqlite_outcomes


@pytest.mark.anyio
async def test_friend_service_on_d1_matches_the_sqlite_outcomes(tmp_path: Path) -> None:
    """The D1 path stores, rejects and removes friends exactly like SQLite."""
    connection = migrated_connection()
    async with d1_environment(connection) as d1:
        sqlite_outcomes = await _friend_outcomes(SqliteDatabase(str(tmp_path / "friends.db")))
        d1_outcomes = await _friend_outcomes(d1)

    assert d1_outcomes == sqlite_outcomes


@pytest.mark.anyio
async def test_concurrent_inserts_keep_one_row_per_friend() -> None:
    """Concurrent adds of one friend keep exactly one row."""
    connection = migrated_connection()
    async with d1_environment(connection) as d1:
        service = FriendsService(d1)
        await service.init_db()
        await seed_accounts(d1, "owner")

        outcomes = await _race_adds(service, "owner", ["petr"] * 8)

        assert outcomes.count("added") == 1
        assert outcomes.count("duplicate") == 7
        assert await service.list_friend_handles("owner") == [("petr", "petr")]


@pytest.mark.anyio
async def test_concurrent_inserts_never_exceed_the_friend_cap() -> None:
    """Concurrent adds of different friends never push the list past fifty."""
    connection = migrated_connection()
    async with d1_environment(connection) as d1:
        service = FriendsService(d1)
        await service.init_db()
        await seed_accounts(d1, "owner")
        for index in range(49):
            await service.add_friend("owner", f"friend_{index}")

        outcomes = await _race_adds(service, "owner", [f"racer_{index}" for index in range(8)])

        assert outcomes.count("added") == 1
        assert outcomes.count("full") == 7
        assert len(await service.list_friend_handles("owner")) == 50


@pytest.mark.anyio
async def test_d1_migration_creates_the_schema_the_services_write_to() -> None:
    """The migration's tables are the ones the runtime services read and write."""
    connection = migrated_connection()
    tables = {
        str(row[0])
        for row in connection.execute("SELECT name FROM sqlite_master WHERE type = 'table'")
    }

    assert tables == {
        "cache",
        "friends",
        "users",
        "sessions",
        "saved_handles",
        "practice_queue",
        "practice_activity",
        "practice_catalog_index",
        "practice_catalog_generation",
        "practice_first_sessions",
        "practice_first_session_landings",
        "practice_measurement_windows",
        "practice_experiment_runs",
        "practice_experiment_sessions",
        "practice_experiment_windows",
        "practice_experiment_event_windows",
        "practice_experiment_observations",
        "user_preferences",
        "friends_legacy_archive",
        "notification_preferences",
        "notifications",
        "notification_scan",
        "password_reset_tokens",
        "password_reset_limits",
        "login_attempt_limits",
        "product_feedback",
        "feedback_rate_windows",
        "feedback_receipts",
        "training_sync",
        "practice_reminder_preferences",
        "study_challenges",
        "billing_checkouts",
        "billing_purchases",
        "billing_restrictions",
        "billing_disputes",
        "billing_limits",
        "support_conversations",
        "support_messages",
        "performance_budgets",
        "performance_histograms",
        "workflow_heartbeats",
        "workflow_watch_state",
        "workflow_incidents",
        "workflow_alert_deliveries",
    }

    async with d1_environment(connection) as d1:
        cache = CacheService(d1)
        await cache.init_db()
        await cache.set("key", {"value": 1})
        assert await cache.get("key") == {"value": 1}

        friends = FriendsService(d1)
        await friends.init_db()
        await seed_accounts(d1, "owner")
        assert await friends.add_friend("owner", "Petr") == 1
        assert await friends.list_friend_handles("owner") == [("Petr", "petr")]


@pytest.mark.anyio
async def test_adapter_without_a_bound_environment_reports_the_missing_binding() -> None:
    """An unbound request fails loudly instead of falling back to SQLite."""
    database = D1Database()

    with pytest.raises(D1BindingUnavailableError):
        await database.fetch_one("SELECT 1")
