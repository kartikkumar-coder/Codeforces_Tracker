"""A fake D1 binding that runs statements against a SQLite database.

The fake reproduces the measured D1 behaviour the adapter depends on: one
statement at a time, a row object from ``first()`` and an envelope from
``all()`` and ``run()``.
"""

from __future__ import annotations

import sqlite3
from contextlib import asynccontextmanager
from pathlib import Path
from typing import TYPE_CHECKING

import anyio

from backend.storage import (
    BindingMetadata,
    BindingResult,
    BoundStatement,
    D1Database,
    DatabaseBinding,
    PreparedStatement,
    RequestScope,
    WorkerEnvironment,
    reset_request_environment,
    set_request_environment,
)
from backend.storage.context import DurableObjectNamespaceBinding, DurableObjectStub

if TYPE_CHECKING:
    from collections.abc import AsyncIterator, Iterator, Mapping, Sequence

    from backend.storage import Database, SqlValue


async def seed_accounts(database: Database, *ids: str) -> None:
    """Create synthetic owners for services whose storage rejects orphan writes."""
    from backend.services.auth import USERS_SCHEMA_SQL

    await database.init_schema((USERS_SCHEMA_SQL,))
    for user_id in ids:
        await database.execute(
            "INSERT OR IGNORE INTO users(id,email,password_hash,created_at) VALUES (?,?,?,?)",
            (user_id, user_id + "@example.test", "fixture-hash", 1),
        )


MIGRATIONS_DIR = Path(__file__).resolve().parents[2] / "migrations"
MIGRATION_PATHS = (
    MIGRATIONS_DIR / "0001_init.sql",
    MIGRATIONS_DIR / "0002_friends_user_id.sql",
    MIGRATIONS_DIR / "0003_practice_queue.sql",
    MIGRATIONS_DIR / "0004_practice_activity.sql",
    MIGRATIONS_DIR / "0005_notifications.sql",
    MIGRATIONS_DIR / "0006_password_reset.sql",
    MIGRATIONS_DIR / "0007_training_sync.sql",
    MIGRATIONS_DIR / "0008_practice_reminders.sql",
    MIGRATIONS_DIR / "0009_peer_study.sql",
    MIGRATIONS_DIR / "0010_login_attempt_limits.sql",
    MIGRATIONS_DIR / "0011_billing_reports.sql",
    MIGRATIONS_DIR / "0012_product_feedback.sql",
    MIGRATIONS_DIR / "0013_account_removal.sql",
    MIGRATIONS_DIR / "0014_first_session.sql",
    MIGRATIONS_DIR / "0015_practice_experiment.sql",
    MIGRATIONS_DIR / "0016_feedback_receipts.sql",
    MIGRATIONS_DIR / "0017_support_conversations.sql",
    MIGRATIONS_DIR / "0018_peer_goal_timestamps.sql",
    MIGRATIONS_DIR / "0019_performance_histograms.sql",
    MIGRATIONS_DIR / "0020_practice_experiment_observations.sql",
    MIGRATIONS_DIR / "0021_notification_retention_index.sql",
    MIGRATIONS_DIR / "0022_practice_catalog_index.sql",
    MIGRATIONS_DIR / "0023_workflow_heartbeats.sql",
    MIGRATIONS_DIR / "0024_workflow_incidents.sql",
    MIGRATIONS_DIR / "0025_workflow_alert_deliveries.sql",
    MIGRATIONS_DIR / "0026_first_session_landings.sql",
)


class FakeBindingMetadata(BindingMetadata):
    """The execution metadata a fake statement reports."""

    def __init__(self, changes: int) -> None:
        """Store the number of changed rows."""
        self._changes = changes

    @property
    def changes(self) -> int:
        """Return the number of rows the statement changed."""
        return self._changes


class FakeBindingResult(BindingResult):
    """The envelope a fake statement returns."""

    def __init__(self, results: list[Mapping[str, SqlValue]], changes: int) -> None:
        """Store the rows and the number of changed rows."""
        self._results = results
        self._changes = changes

    def __getitem__(self, key: str) -> SqlValue:
        """Refuse a column read: the envelope carries no columns."""
        raise KeyError(key)

    def __iter__(self) -> Iterator[str]:
        """Iterate over no columns: the envelope carries no columns."""
        return iter(())

    def __len__(self) -> int:
        """Report no columns: the envelope carries no columns."""
        return 0

    @property
    def results(self) -> list[Mapping[str, SqlValue]]:
        """Return every row of the executed statement."""
        return self._results

    @property
    def success(self) -> bool:
        """Return that the executed statement succeeded."""
        return True

    @property
    def meta(self) -> BindingMetadata:
        """Return the execution metadata of the statement."""
        return FakeBindingMetadata(self._changes)


class FakeBoundStatement(BoundStatement):
    """One prepared statement executed against a SQLite database."""

    def __init__(
        self,
        connection: sqlite3.Connection,
        lock: anyio.Lock,
        sql: str,
        params: tuple[SqlValue, ...],
    ) -> None:
        """Store the statement's connection, lock, SQL text and parameters."""
        self._connection = connection
        self._lock = lock
        self._sql = sql
        self._params = params

    def bind(self, *values: SqlValue) -> BoundStatement:
        """Return the same statement with the given parameters bound."""
        return FakeBoundStatement(self._connection, self._lock, self._sql, values)

    def execute(self) -> sqlite3.Cursor:
        """Run the statement without taking the lock."""
        return self._connection.execute(self._sql, self._params)

    async def all(self) -> BindingResult:
        """Execute the statement and return every row."""
        async with self._lock:
            cursor = self.execute()
            rows: list[Mapping[str, SqlValue]] = [dict(row) for row in cursor.fetchall()]
            return FakeBindingResult(rows, _changes(cursor))

    async def first(self) -> Mapping[str, SqlValue] | None:
        """Execute the statement and return the first row."""
        async with self._lock:
            row = self.execute().fetchone()
            return None if row is None else dict(row)

    async def run(self) -> BindingResult:
        """Execute the statement and commit its writes."""
        async with self._lock:
            cursor = self.execute()
            self._connection.commit()
            return FakeBindingResult([], _changes(cursor))


class FakeD1Binding(DatabaseBinding):
    """A D1 binding backed by one SQLite database."""

    def __init__(self, connection: sqlite3.Connection) -> None:
        """Store the connection every statement runs against."""
        self._connection = connection
        self._lock = anyio.Lock()

    def prepare(self, query: str) -> PreparedStatement:
        """Return a prepared statement for the query."""
        return FakeBoundStatement(self._connection, self._lock, query, ())

    async def batch(self, statements: Sequence[BoundStatement]) -> list[BindingResult]:
        """Run every statement in one SQLite transaction, as D1 does."""
        results: list[BindingResult] = []
        async with self._lock:
            try:
                for statement in statements:
                    if not isinstance(statement, FakeBoundStatement):
                        raise TypeError("the fake binding only runs its own statements")
                    results.append(FakeBindingResult([], _changes(statement.execute())))
                self._connection.commit()
            except Exception:
                self._connection.rollback()
                raise
        return results


class FakePacerNamespace:
    """A Durable Object namespace that the database tests never address."""

    def getByName(self, name: str) -> DurableObjectStub:
        """Refuse the address: the database tests never reach the Durable Object."""
        raise AssertionError(
            f"the database tests never address the Durable Object {name!r}"
        )


class FakeWorkerEnvironment(WorkerEnvironment):
    """Expose one database binding as the Worker's environment."""

    def __init__(self, binding: DatabaseBinding) -> None:
        """Store the binding exposed to the request."""
        self._binding = binding
        self._pacer = FakePacerNamespace()

    @property
    def DB(self) -> DatabaseBinding:
        """Return the request's database binding."""
        return self._binding

    @property
    def PACER(self) -> DurableObjectNamespaceBinding:
        """Return the Durable Object namespace the request is bound to."""
        return self._pacer


class FakeRequestScope(RequestScope):
    """Expose a Worker environment through an ASGI-style scope."""

    def __init__(self, environment: WorkerEnvironment) -> None:
        """Store the environment returned for the ``env`` scope key."""
        self._environment = environment

    def __getitem__(self, key: str) -> WorkerEnvironment:
        """Return the Worker environment stored in the scope."""
        if key != "env":
            raise KeyError(key)
        return self._environment


def _changes(cursor: sqlite3.Cursor) -> int:
    """Return the number of rows a statement changed."""
    return cursor.rowcount if cursor.rowcount >= 0 else 0


def migrated_connection() -> sqlite3.Connection:
    """Return a SQLite database holding the migrated D1 schema."""
    connection = sqlite3.connect(":memory:")
    connection.row_factory = sqlite3.Row
    for migration_path in MIGRATION_PATHS:
        connection.executescript(migration_path.read_text(encoding="utf-8"))
    return connection


@asynccontextmanager
async def d1_environment(connection: sqlite3.Connection) -> AsyncIterator[D1Database]:
    """Bind a fake Worker environment and yield the adapter that reads it."""
    environment = FakeWorkerEnvironment(FakeD1Binding(connection))
    token = set_request_environment(FakeRequestScope(environment))
    try:
        yield D1Database()
    finally:
        reset_request_environment(token)
