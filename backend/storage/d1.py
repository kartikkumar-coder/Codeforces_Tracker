"""Cloudflare D1 implementation of the portable database contract."""

from __future__ import annotations

from contextlib import asynccontextmanager
from typing import TYPE_CHECKING, overload

from backend.storage.context import get_request_environment
from backend.storage.protocol import ExecutionResult, Row, SqlValue, Statement

if TYPE_CHECKING:
    from collections.abc import AsyncIterator, Mapping, Sequence

    from backend.storage.context import BoundStatement, DatabaseBinding


class D1BindingUnavailableError(Exception):
    """Raised when no Worker database binding is bound to the current request."""


class _D1Row:
    """One D1 result row, addressable by column name or by column position."""

    __slots__ = ("_columns", "_values")

    def __init__(self, values: Mapping[str, SqlValue]) -> None:
        """Store the row's columns in their result order."""
        self._columns = tuple(values)
        self._values = dict(values)

    @overload
    def __getitem__(self, key: int) -> int | float | str | bytes | None: ...

    @overload
    def __getitem__(self, key: str) -> SqlValue: ...

    def __getitem__(self, key: int | str) -> SqlValue:
        """Read one cell by column name or by zero-based column position."""
        match key:
            case int():
                return self._values[self._columns[key]]
            case str():
                return self._values[key]


class D1Database:
    """Implements the async database contract against a Cloudflare D1 binding.

    D1 rejects ``BEGIN``/``COMMIT``/``ROLLBACK``: every statement commits on
    its own and ``batch()`` is the only multi-statement transaction. The
    transaction scope is therefore a no-op and the schema belongs to the
    migration runner, not to this adapter.
    """

    def __init__(self, binding: DatabaseBinding | None = None) -> None:
        """Store an explicit binding, or resolve one from the request context."""
        self._binding = binding

    def _resolve_binding(self) -> DatabaseBinding:
        """Return the binding this call must use."""
        if self._binding is not None:
            return self._binding
        environment = get_request_environment()
        if environment is None:
            raise D1BindingUnavailableError(
                "No Worker database binding is bound to the current request."
            )
        return environment.DB

    def _prepare(self, sql: str, params: Sequence[SqlValue]) -> BoundStatement:
        """Prepare one statement and bind its parameters."""
        return self._resolve_binding().prepare(sql).bind(*params)

    async def fetch_one(
        self,
        sql: str,
        params: Sequence[SqlValue] = (),
    ) -> Row | None:
        """Fetch one row from D1."""
        row = await self._prepare(sql, params).first()
        if row is None:
            return None
        return _D1Row(dict(row))

    async def fetch_all(
        self,
        sql: str,
        params: Sequence[SqlValue] = (),
    ) -> list[Row]:
        """Fetch every row of one statement from D1."""
        result = await self._prepare(sql, params).all()
        return [_D1Row(dict(row)) for row in result.results]

    async def execute(
        self,
        sql: str,
        params: Sequence[SqlValue] = (),
    ) -> ExecutionResult:
        """Execute one statement against D1."""
        result = await self._prepare(sql, params).run()
        return ExecutionResult(result.meta.changes)

    async def execute_many(
        self,
        sql: str,
        params: Sequence[Sequence[SqlValue]] = (),
    ) -> ExecutionResult:
        """Execute one statement per parameter set in a single D1 transaction."""
        if not params:
            return ExecutionResult(0)
        results = await self.batch(
            tuple(Statement(sql, tuple(values)) for values in params)
        )
        return ExecutionResult(sum(result.rowcount for result in results))

    async def init_schema(self, statements: Sequence[str]) -> None:
        """Skip schema creation: the migration runner owns the D1 schema."""
        return None

    async def batch(self, statements: Sequence[Statement]) -> list[ExecutionResult]:
        """Run prepared statements in one D1 transaction."""
        prepared = [self._prepare(item.sql, item.params) for item in statements]
        results = await self._resolve_binding().batch(prepared)
        return [ExecutionResult(result.meta.changes) for result in results]

    @asynccontextmanager
    async def transaction(self, immediate: bool = False) -> AsyncIterator[D1Database]:
        """Yield the adapter: D1 commits every statement on its own."""
        yield self
