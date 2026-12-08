"""Regression tests for the portable database seam."""

from __future__ import annotations

import sqlite3
from contextlib import asynccontextmanager
from pathlib import Path
from typing import TYPE_CHECKING

import pytest

from backend.services.cache import CacheService
from backend.storage import (
    BindingResult,
    BoundStatement,
    Database,
    DatabaseBinding,
    ExecutionResult,
    PreparedStatement,
    RequestScope,
    Row,
    SqlValue,
    SqliteDatabase,
    Statement,
    WorkerEnvironment,
    get_request_environment,
    reset_request_environment,
    set_request_environment,
)
from backend.storage.context import DurableObjectNamespaceBinding, DurableObjectStub

if TYPE_CHECKING:
    from collections.abc import AsyncIterator, Sequence


class FakeBoundStatement(BoundStatement):
    """A bound statement that is never executed by the context test."""

    async def all(self) -> BindingResult:
        """Reject an unexpected query."""
        raise AssertionError

    async def first(self) -> BindingResult | None:
        """Reject an unexpected query."""
        raise AssertionError

    async def run(self) -> BindingResult:
        """Reject an unexpected write."""
        raise AssertionError


class FakePreparedStatement(PreparedStatement):
    """A prepared statement used only to satisfy the binding contract."""

    def bind(self, *values: SqlValue) -> BoundStatement:
        """Return an unbound statement for the context test."""
        return FakeBoundStatement()


class FakeDatabaseBinding(DatabaseBinding):
    """A database binding used only to identify the request environment."""

    def prepare(self, query: str) -> PreparedStatement:
        """Return a prepared statement for the context test."""
        return FakePreparedStatement()

    async def batch(
        self,
        statements: Sequence[PreparedStatement],
    ) -> list[BindingResult]:
        """Accept an empty batch for the context test."""
        return []


class FakePacerNamespace:
    """A Durable Object namespace that the storage tests never address."""

    def getByName(self, name: str) -> DurableObjectStub:
        """Refuse the address: the storage tests never reach the Durable Object."""
        raise AssertionError(
            f"the storage tests never address the Durable Object {name!r}"
        )


class FakeWorkerEnvironment(WorkerEnvironment):
    """Expose one identifiable database binding."""

    def __init__(self, database: DatabaseBinding) -> None:
        """Store the binding exposed to the request."""
        self._database = database
        self._pacer = FakePacerNamespace()

    @property
    def DB(self) -> DatabaseBinding:
        """Return the request's database binding."""
        return self._database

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


class DatabaseWriteError(Exception):
    """Represent a database write failure."""


class FailingDatabase:
    """Fail writes and record whether the surrounding transaction rolled back."""

    def __init__(self) -> None:
        """Initialize the transaction observations."""
        self.error = DatabaseWriteError("write failed")
        self.write_attempted = False
        self.rolled_back = False
        self.committed = False

    async def fetch_one(
        self,
        sql: str,
        params: Sequence[SqlValue] = (),
    ) -> None:
        """Return no row without touching the failing write path."""
        return None

    async def fetch_all(
        self,
        sql: str,
        params: Sequence[SqlValue] = (),
    ) -> list[Row]:
        """Return no rows without touching the failing write path."""
        return []

    async def execute(
        self,
        sql: str,
        params: Sequence[SqlValue] = (),
    ) -> ExecutionResult:
        """Raise the configured write failure."""
        self.write_attempted = True
        raise self.error

    async def execute_many(
        self,
        sql: str,
        params: Sequence[Sequence[SqlValue]] = (),
    ) -> ExecutionResult:
        """Return an empty execution result without writing."""
        return ExecutionResult(0)

    async def init_schema(self, statements: Sequence[str]) -> None:
        """Accept schema initialization without writing."""
        return None

    async def batch(self, statements: Sequence[Statement]) -> list[ExecutionResult]:
        """Return no batch results without writing."""
        return []

    @asynccontextmanager
    async def transaction(self, immediate: bool = False) -> AsyncIterator[Database]:
        """Record the transaction outcome while preserving the raised error."""
        try:
            yield self
        except DatabaseWriteError:
            self.rolled_back = True
            raise
        else:
            self.committed = True


@pytest.mark.anyio
async def test_sqlite_batch_commits_all_statements(tmp_path: Path) -> None:
    """A database batch writes every statement before returning."""
    database = SqliteDatabase(str(tmp_path / "batch.db"))
    await database.init_schema(("CREATE TABLE items (name TEXT NOT NULL)",))

    results = await database.batch(
        (
            Statement("INSERT INTO items (name) VALUES (?)", ("first",)),
            Statement("INSERT INTO items (name) VALUES (?)", ("second",)),
        )
    )
    rows = await database.fetch_all("SELECT name FROM items ORDER BY name")

    assert [result.rowcount for result in results] == [1, 1]
    assert [row["name"] for row in rows] == ["first", "second"]


@pytest.mark.anyio
async def test_sqlite_batch_rolls_back_when_a_statement_fails(tmp_path: Path) -> None:
    """A failed batch leaves none of its writes committed."""
    database = SqliteDatabase(str(tmp_path / "batch-rollback.db"))
    await database.init_schema(("CREATE TABLE items (name TEXT NOT NULL UNIQUE)",))

    with pytest.raises(sqlite3.IntegrityError):
        await database.batch(
            (
                Statement("INSERT INTO items (name) VALUES (?)", ("first",)),
                Statement("INSERT INTO items (name) VALUES (?)", ("first",)),
            )
        )
    rows = await database.fetch_all("SELECT name FROM items")

    assert rows == []


def test_request_environment_is_reachable_through_the_context() -> None:
    """A scope-bound Worker environment can be read without call-site threading."""
    binding = FakeDatabaseBinding()
    environment = FakeWorkerEnvironment(binding)
    scope = FakeRequestScope(environment)

    token = set_request_environment(scope)
    try:
        current = get_request_environment()
        assert current is environment
        assert current is not None
        assert current.DB is binding
    finally:
        reset_request_environment(token)


@pytest.mark.anyio
async def test_cache_service_surfaces_database_write_failures() -> None:
    """A failed write reaches the caller and rolls back its transaction."""
    database = FailingDatabase()
    service = CacheService(database)

    with pytest.raises(DatabaseWriteError) as raised:
        await service.set("key", {"value": 42})

    assert raised.value is database.error
    assert database.write_attempted is True
    assert database.rolled_back is True
    assert database.committed is False
