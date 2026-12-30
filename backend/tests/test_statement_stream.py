"""Exercise bounded statement reads without contacting an upstream."""
from __future__ import annotations

import httpx
import pytest

from backend.services import statement_stream
from backend.services.statement_stream import StatementResponseTooLarge, fetch_statement_response, read_worker_statement


class ChunkValue:
    def __init__(self, data: bytes) -> None:
        self.data = data
        self.byteLength = len(data)

    def to_py(self) -> memoryview:
        return memoryview(self.data)


class WorkerReader:
    def __init__(self, chunks: list[bytes]) -> None:
        self.chunks = chunks
        self.reads = 0
        self.canceled = False

    async def read(self):
        self.reads += 1
        if not self.chunks:
            return type("Result", (), {"done": True})()
        return type("Result", (), {"done": False, "value": ChunkValue(self.chunks.pop(0))})()

    async def cancel(self) -> None:
        self.canceled = True


class WorkerBody:
    def __init__(self, reader: WorkerReader) -> None:
        self.reader = reader

    def getReader(self) -> WorkerReader:
        return self.reader


@pytest.mark.anyio
async def test_worker_stream_decodes_split_utf8_and_cancels_at_limit(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(statement_stream, "MAX_STATEMENT_BYTES", 8)
    reader = WorkerReader([b"\xef\xbb\xbf", b"\xc3", b"\xa9"])
    assert await read_worker_statement(type("Response", (), {"body": WorkerBody(reader)})()) == "é"
    assert not reader.canceled
    reader = WorkerReader([b"1234", b"56789", b"unread"])
    with pytest.raises(StatementResponseTooLarge):
        await read_worker_statement(type("Response", (), {"body": WorkerBody(reader)})())
    assert reader.canceled and reader.reads == 2 and reader.chunks == [b"unread"]


class NativeStream(httpx.AsyncByteStream):
    def __init__(self) -> None:
        self.closed = False
        self.reads = 0

    async def __aiter__(self):
        for chunk in (b"1234", b"56789", b"unread"):
            self.reads += 1
            yield chunk

    async def aclose(self) -> None:
        self.closed = True


@pytest.mark.anyio
async def test_native_stream_closes_after_limit(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(statement_stream, "MAX_STATEMENT_BYTES", 8)
    stream = NativeStream()
    transport = httpx.MockTransport(lambda _request: httpx.Response(200, stream=stream))
    async with httpx.AsyncClient(transport=transport) as client:
        with pytest.raises(StatementResponseTooLarge):
            await fetch_statement_response(client, "https://codeforces.com/problemset/problem/1/A")
    assert stream.closed
    assert stream.reads == 2
