"""Typed storage seam for SQLite and Cloudflare D1 implementations."""

from backend.storage.context import (
    BindingMetadata,
    BindingResult,
    BoundStatement,
    DatabaseBinding,
    PreparedStatement,
    RequestScope,
    WorkerEnvironment,
    get_request_environment,
    reset_request_environment,
    set_request_environment,
)
from backend.storage.protocol import (
    Database,
    ExecutionResult,
    InvalidDatabaseArgumentError,
    InvalidRowError,
    Row,
    SqlValue,
    Statement,
    row_as_int,
)
from backend.storage.sqlite import SqliteDatabase

__all__ = [
    "BindingMetadata",
    "BindingResult",
    "BoundStatement",
    "Database",
    "DatabaseBinding",
    "ExecutionResult",
    "InvalidDatabaseArgumentError",
    "InvalidRowError",
    "PreparedStatement",
    "RequestScope",
    "Row",
    "SqliteDatabase",
    "SqlValue",
    "Statement",
    "WorkerEnvironment",
    "get_request_environment",
    "reset_request_environment",
    "row_as_int",
    "set_request_environment",
]
