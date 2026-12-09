"""SQLite implementation of the database protocol."""

from __future__ import annotations

import sqlite3
from contextlib import asynccontextmanager, closing
from contextvars import ContextVar
from pathlib import Path
from typing import TYPE_CHECKING

from backend.storage.protocol import Database, ExecutionResult, Row, SqlValue, Statement

if TYPE_CHECKING:
    from collections.abc import AsyncIterator, Sequence


class SqliteDatabase:
    """Expose one SQLite file through the portable database contract."""

    def __init__(self, path: str) -> None:
        """Store the SQLite database path."""
        self._path = path
        self._active_connection: ContextVar[sqlite3.Connection | None] = ContextVar(
            f"sqlite_connection_{path}",
            default=None,
        )

    def _connect(self) -> sqlite3.Connection:
        """Open a connection with the application's row factory."""
        self._ensure_parent_directory()
        connection = sqlite3.connect(self._path)
        connection.row_factory = sqlite3.Row
        return connection

    def _ensure_parent_directory(self) -> None:
        """Create the directory the database lives in, when it is missing.

        The database directory is gitignored, so a fresh checkout has no
        `data/` and the application cannot open its own database. The
        directory is created here rather than by the caller, so every path
        that opens the file works, not only the startup path.
        """
        parent = Path(self._path).parent
        if parent and not parent.exists():
            parent.mkdir(parents=True, exist_ok=True)

    async def fetch_one(
        self,
        sql: str,
        params: Sequence[SqlValue] = (),
    ) -> Row | None:
        """Fetch one row from the current transaction or a new connection."""
        active = self._active_connection.get()
        if active is not None:
            return active.execute(sql, tuple(params)).fetchone()

        with closing(self._connect()) as connection:
            return connection.execute(sql, tuple(params)).fetchone()

    async def fetch_all(
        self,
        sql: str,
        params: Sequence[SqlValue] = (),
    ) -> list[Row]:
        """Fetch all rows from the current transaction or a new connection."""
        active = self._active_connection.get()
        if active is not None:
            rows: list[Row] = active.execute(sql, tuple(params)).fetchall()
            return rows

        with closing(self._connect()) as connection:
            rows = connection.execute(sql, tuple(params)).fetchall()
            return rows

    async def execute(
        self,
        sql: str,
        params: Sequence[SqlValue] = (),
    ) -> ExecutionResult:
        """Execute one statement and commit it outside an active transaction."""
        active = self._active_connection.get()
        if active is not None:
            return self._execute(active, sql, params, commit=False)

        with closing(self._connect()) as connection:
            return self._execute(connection, sql, params, commit=True)

    async def execute_many(
        self,
        sql: str,
        params: Sequence[Sequence[SqlValue]] = (),
    ) -> ExecutionResult:
        """Execute one statement for each parameter set and commit the writes."""
        active = self._active_connection.get()
        if active is not None:
            return self._execute_many(active, sql, params, commit=False)

        with closing(self._connect()) as connection:
            return self._execute_many(connection, sql, params, commit=True)

    async def init_schema(self, statements: Sequence[str]) -> None:
        """Create schema objects and commit them as one operation."""
        active = self._active_connection.get()
        if active is not None:
            for statement in statements:
                active.execute(statement)
            return

        with closing(self._connect()) as connection:
            for statement in statements:
                connection.execute(statement)
            connection.commit()

    async def batch(self, statements: Sequence[Statement]) -> list[ExecutionResult]:
        """Execute statements atomically in one SQLite transaction."""
        active = self._active_connection.get()
        if active is not None:
            return [self._execute(active, item.sql, item.params, commit=False) for item in statements]

        connection = self._connect()
        committed = False
        try:
            connection.execute("BEGIN")
            results = [
                self._execute(connection, item.sql, item.params, commit=False)
                for item in statements
            ]
            connection.commit()
            committed = True
            return results
        finally:
            if not committed:
                connection.rollback()
            connection.close()

    @asynccontextmanager
    async def transaction(self, immediate: bool = False) -> AsyncIterator[Database]:
        """Run a group of operations in one SQLite transaction."""
        connection = self._connect()
        token = self._active_connection.set(connection)
        committed = False
        try:
            if immediate:
                connection.execute("BEGIN IMMEDIATE")
            yield self
            connection.commit()
            committed = True
        finally:
            if not committed:
                connection.rollback()
            self._active_connection.reset(token)
            connection.close()

    @staticmethod
    def _execute(
        connection: sqlite3.Connection,
        sql: str,
        params: Sequence[SqlValue],
        commit: bool,
    ) -> ExecutionResult:
        """Execute one statement on a connection."""
        cursor = connection.execute(sql, tuple(params))
        if commit:
            connection.commit()
        return ExecutionResult(cursor.rowcount)

    @staticmethod
    def _execute_many(
        connection: sqlite3.Connection,
        sql: str,
        params: Sequence[Sequence[SqlValue]],
        commit: bool,
    ) -> ExecutionResult:
        """Execute one statement for each parameter set on a connection."""
        cursor = connection.executemany(sql, (tuple(values) for values in params))
        if commit:
            connection.commit()
        return ExecutionResult(cursor.rowcount)
