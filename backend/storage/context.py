"""Request-scoped access to the Cloudflare Worker environment binding."""

from __future__ import annotations

from contextvars import ContextVar
from typing import TYPE_CHECKING, Protocol

from backend.storage.protocol import SqlValue

if TYPE_CHECKING:
    from collections.abc import Mapping, Sequence
    from contextvars import Token


class BindingMetadata(Protocol):
    """Metadata returned by a runtime database binding."""

    @property
    def changes(self) -> int: ...


class BindingResult(Protocol):
    """The result shape returned by a runtime database binding."""

    @property
    def results(self) -> list[Mapping[str, SqlValue]]: ...

    @property
    def success(self) -> bool: ...

    @property
    def meta(self) -> BindingMetadata: ...


class BoundStatement(Protocol):
    """A prepared statement with bound parameters."""

    async def all(self) -> BindingResult: ...

    async def first(self) -> BindingResult | None: ...

    async def run(self) -> BindingResult: ...


class PreparedStatement(Protocol):
    """A statement that can bind parameters before execution."""

    def bind(self, *values: SqlValue) -> BoundStatement: ...


class DatabaseBinding(Protocol):
    """The database binding exposed by a Worker environment."""

    def prepare(self, query: str) -> PreparedStatement: ...

    async def batch(
        self,
        statements: Sequence[PreparedStatement],
    ) -> list[BindingResult]: ...


class WorkerEnvironment(Protocol):
    """The Worker environment bindings available during a request."""

    @property
    def DB(self) -> DatabaseBinding: ...


class RequestScope(Protocol):
    """The subset of an ASGI scope needed to bind the Worker environment."""

    def __getitem__(self, key: str) -> WorkerEnvironment: ...


_request_environment: ContextVar[WorkerEnvironment | None] = ContextVar(
    "worker_request_environment",
    default=None,
)


def set_request_environment(scope: RequestScope) -> Token[WorkerEnvironment | None]:
    """Bind the Worker environment from an ASGI scope for the current context."""
    return _request_environment.set(scope["env"])


def get_request_environment() -> WorkerEnvironment | None:
    """Return the Worker environment bound to the current request context."""
    return _request_environment.get()


def reset_request_environment(token: Token[WorkerEnvironment | None]) -> None:
    """Restore the request context that was active before ``token`` was created."""
    _request_environment.reset(token)
