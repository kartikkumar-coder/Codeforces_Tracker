"""Request-scoped access to the Cloudflare Worker environment binding."""

from __future__ import annotations

from collections.abc import Mapping
from contextvars import ContextVar
from typing import TYPE_CHECKING, Protocol, runtime_checkable

from backend.storage.protocol import SqlValue

if TYPE_CHECKING:
    from collections.abc import Sequence
    from contextvars import Token


class BindingMetadata(Protocol):
    """Metadata returned by a runtime database binding."""

    @property
    def changes(self) -> int: ...


class BindingResult(Mapping[str, SqlValue]):
    """The result shape returned by a runtime database binding.

    The runtime hands back a JavaScript object. ``first()`` returns one row and
    ``all()``/``run()`` return the envelope around it, so the static shape is a
    mapping that also carries the envelope's metadata.
    """

    @property
    def results(self) -> list[Mapping[str, SqlValue]]:
        """Return every row of the executed statement."""
        raise NotImplementedError

    @property
    def success(self) -> bool:
        """Return whether the executed statement succeeded."""
        raise NotImplementedError

    @property
    def meta(self) -> BindingMetadata:
        """Return the execution metadata of the statement."""
        raise NotImplementedError


class BoundStatement:
    """A statement with bound parameters.

    The runtime returns the same statement type from ``bind()``, so a bound
    statement still satisfies the prepared statement contract and can be handed
    to ``batch()``.
    """

    def bind(self, *values: SqlValue) -> BoundStatement:
        """Refuse a second binding: the parameters are already bound."""
        raise NotImplementedError

    async def all(self) -> BindingResult:
        """Execute the statement and return every row."""
        raise NotImplementedError

    async def first(self) -> Mapping[str, SqlValue] | None:
        """Execute the statement and return the first row."""
        raise NotImplementedError

    async def run(self) -> BindingResult:
        """Execute the statement and return the result envelope."""
        raise NotImplementedError


class PreparedStatement(Protocol):
    """A statement that can bind parameters before execution."""

    def bind(self, *values: SqlValue) -> BoundStatement: ...


class DatabaseBinding(Protocol):
    """The database binding exposed by a Worker environment."""

    def prepare(self, query: str) -> PreparedStatement: ...

    async def batch(
        self,
        statements: Sequence[BoundStatement],
    ) -> list[BindingResult]: ...


@runtime_checkable
class DurableObjectResponse(Protocol):
    """The response a Durable Object stub returns.

    The Worker runtime hands back a JavaScript object whose ``text()`` is
    awaitable, so the native shape is an awaitable string.
    """

    async def text(self) -> str: ...


@runtime_checkable
class DurableObjectStub(Protocol):
    """One addressed Durable Object."""

    async def fetch(
        self,
        url: str,
        method: str = "POST",
        body: bytes = b"",
    ) -> DurableObjectResponse: ...


@runtime_checkable
class DurableObjectNamespaceBinding(Protocol):
    """The namespace that owns the platform's Durable Objects."""

    def getByName(self, name: str) -> DurableObjectStub: ...


class WorkerEnvironment(Protocol):
    """The Worker environment bindings available during a request."""

    @property
    def DB(self) -> DatabaseBinding: ...

    @property
    def PACER(self) -> DurableObjectNamespaceBinding: ...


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
    """Restore the request context that was active before ``token`` is created."""
    _request_environment.reset(token)
