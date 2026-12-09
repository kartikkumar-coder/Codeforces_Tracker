"""Typed database contract shared by the SQLite and D1 adapters."""

from __future__ import annotations

from dataclasses import dataclass
from typing import TYPE_CHECKING, Protocol, overload, runtime_checkable

if TYPE_CHECKING:
    from collections.abc import Sequence
    from contextlib import AbstractAsyncContextManager

SqlValue = str | int | float | bool | bytes | None


@dataclass(frozen=True, slots=True)
class Statement:
    """One SQL statement and its bound parameters."""

    sql: str
    params: tuple[SqlValue, ...] = ()


@dataclass(frozen=True, slots=True)
class ExecutionResult:
    """The number of rows affected by an executed statement."""

    rowcount: int


class Row(Protocol):
    """A database row addressable by column name or position."""

    @overload
    def __getitem__(self, key: int) -> int | float | str | bytes | None: ...

    @overload
    def __getitem__(self, key: str) -> SqlValue: ...


class InvalidRowError(Exception):
    """Raised when a required database row or integer value is missing."""


class InvalidDatabaseArgumentError(Exception):
    """Raised when incompatible database constructor arguments are supplied."""


@overload
def row_as_int(row: Row | None, key: int) -> int: ...


@overload
def row_as_int(row: Row | None, key: str) -> int: ...


def row_as_int(row: Row | None, key: int | str) -> int:
    """Read a required integer from a database row."""
    if row is None:
        raise InvalidRowError(f"Database row for {key!r} is missing.")

    match key:
        case int():
            value = row[key]
        case str():
            value = row[key]

    match value:
        case bool():
            raise InvalidRowError(f"Database value for {key!r} is not an integer.")
        case int() as count:
            return count
        case str() | bytes() | float() | None:
            raise InvalidRowError(f"Database value for {key!r} is not an integer.")


@runtime_checkable
class Database(Protocol):
    """The storage operations required by backend services."""

    async def fetch_one(
        self,
        sql: str,
        params: Sequence[SqlValue] = (),
    ) -> Row | None: ...

    async def fetch_all(
        self,
        sql: str,
        params: Sequence[SqlValue] = (),
    ) -> list[Row]: ...

    async def execute(
        self,
        sql: str,
        params: Sequence[SqlValue] = (),
    ) -> ExecutionResult: ...

    async def execute_many(
        self,
        sql: str,
        params: Sequence[Sequence[SqlValue]] = (),
    ) -> ExecutionResult: ...

    async def init_schema(self, statements: Sequence[str]) -> None: ...

    async def batch(self, statements: Sequence[Statement]) -> list[ExecutionResult]: ...

    def transaction(self, immediate: bool = False) -> AbstractAsyncContextManager[Database]:
        """Return an async transaction scope whose writes commit or roll back together."""
        ...
