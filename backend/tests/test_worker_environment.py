"""Tests for the Worker environment protocol and its Durable Object bindings."""

from __future__ import annotations

from backend.storage.context import (
    DurableObjectNamespaceBinding,
    DurableObjectResponse,
    DurableObjectStub,
    RequestScope,
    WorkerEnvironment,
)


class FakeResponse:
    """A response that mimics the Durable Object runtime response."""

    async def text(self) -> str:
        """Return the canned body."""
        return "ok"


class FakeStub:
    """A stub that mimics one addressed Durable Object."""

    async def fetch(
        self,
        url: str,
        method: str = "POST",
        body: bytes = b"",
    ) -> DurableObjectResponse:
        """Return the canned response."""
        return FakeResponse()


class FakeNamespace:
    """A namespace that mimics the Durable Object namespace."""

    def getByName(self, name: str) -> DurableObjectStub:
        """Return the stub that owns the requested name."""
        return FakeStub()


def test_the_worker_environment_declares_the_database_and_pacer_bindings() -> None:
    """The Worker environment exposes both the database and the pacer bindings."""
    assert hasattr(WorkerEnvironment, "DB")
    assert hasattr(WorkerEnvironment, "PACER")


def test_a_fake_namespace_satisfies_the_durable_object_namespace_shape() -> None:
    """A structurally matching namespace satisfies the runtime-checkable protocol."""
    fake_namespace = FakeNamespace()

    assert isinstance(fake_namespace, DurableObjectNamespaceBinding)


def test_the_existing_request_scope_protocol_is_unchanged() -> None:
    """The request scope still reads the environment by key."""
    assert hasattr(RequestScope, "__getitem__")
