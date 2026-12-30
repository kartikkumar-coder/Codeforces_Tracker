from __future__ import annotations

import pytest
import httpx

from backend.services import problem_statement as problem_statement_service
from backend.services.problem_statement import (
    ProblemStatementError,
    _parse_statement,
)


def test_statement_parser_extracts_public_samples_and_sanitizes_html() -> None:
    document = """
    <div class="problem-statement">
      <div class="header">
        <div class="title">A statement</div>
        <div class="time-limit"><div class="property-title">time limit per test</div>2 seconds</div>
        <div class="memory-limit"><div class="property-title">memory limit per test</div>256 megabytes</div>
        <div class="input-file"><div class="property-title">input</div>standard input</div>
      </div>
      <div class="statement">
        <p>Read the value <b>x</b>.</p>
        <script>steal()</script>
        <a href="javascript:alert(1)" onclick="steal()">unsafe link</a>
        <img src="https://attacker.example/pixel" onerror="steal()" alt="diagram">
      </div>
      <div class="sample-test">
        <div class="input"><div class="title">Input</div><pre>7
8</pre></div>
        <div class="output"><div class="title">Output</div><pre>15</pre></div>
      </div>
    </div>
    """

    statement, samples = _parse_statement(
        document,
        "https://codeforces.com/problemset/problem/2001/A",
    )

    assert samples == [{"input": "7\n8", "output": "15"}]
    assert "Read the value <b>x</b>." in statement
    assert "steal()" not in statement
    assert "javascript:" not in statement
    assert "onclick" not in statement
    assert "onerror" not in statement
    assert "attacker.example" not in statement
    assert 'class="time-limit"' in statement
    assert 'class="memory-limit"' in statement
    assert 'class="input-file"' in statement
    assert 'class="property-title"' in statement


def test_statement_parser_keeps_only_https_codeforces_links() -> None:
    document = '<div class="problem-statement"><a href="/contest/2001">ok</a><a href="https://codeforces.com.evil.test/x">bad</a></div>'

    statement, samples = _parse_statement(
        document,
        "https://codeforces.com/problemset/problem/2001/A",
    )

    assert 'href="https://codeforces.com/contest/2001"' in statement
    assert "codeforces.com.evil.test" not in statement
    assert samples == []


def test_statement_parser_rejects_documents_without_problem_markup() -> None:
    with pytest.raises(ProblemStatementError, match="readable public problem statement"):
        _parse_statement("<html><body>not a problem</body></html>", "https://codeforces.com/problemset/problem/1/A")


@pytest.mark.parametrize("url", ["https://[invalid", "https://codeforces.com:bad/x", "https://codeforces.com:444/x",
                                 "https://user@codeforces.com/x", "https://codeforces.com\\@evil.test/x", "", "\n/x"])
def test_statement_parser_ignores_malformed_or_disallowed_links(url: str) -> None:
    from html import escape

    document = f'<div class="problem-statement"><a href="{escape(url, quote=True)}">link</a><p>Readable</p></div>'
    statement, _ = _parse_statement(document, "https://codeforces.com/problemset/problem/1/A")
    assert "<a>link</a>" in statement
    assert "Readable" in statement


def test_statement_parser_bounds_untrusted_documents(monkeypatch: pytest.MonkeyPatch) -> None:
    source = "https://codeforces.com/problemset/problem/1/A"
    monkeypatch.setattr(problem_statement_service, "_MAX_PARSE_DEPTH", 8)
    with pytest.raises(ProblemStatementError, match="overly complex"):
        _parse_statement('<div class="problem-statement">' + '<span>' * 10, source)
    monkeypatch.setattr(problem_statement_service, "_MAX_PARSE_NODES", 5)
    with pytest.raises(ProblemStatementError, match="overly complex"):
        _parse_statement('<div class="problem-statement">' + '<br>' * 6, source)
    monkeypatch.setattr(problem_statement_service, "_MAX_DOCUMENT_CHARS", 20)
    with pytest.raises(ProblemStatementError, match="oversized"):
        _parse_statement("x" * 21, source)


def test_statement_parser_handles_html_void_tags_and_parser_errors(monkeypatch: pytest.MonkeyPatch) -> None:
    source = "https://codeforces.com/problemset/problem/1/A"
    statement, _ = _parse_statement('<html><head><meta><link></head><body><div class="problem-statement">ok</div></body></html>', source)
    assert "ok" in statement

    def invalid_feed(_parser: object, _document: str) -> None:
        raise ValueError("invalid markup")

    monkeypatch.setattr(problem_statement_service._ProblemHtmlParser, "feed", invalid_feed)
    with pytest.raises(ProblemStatementError, match="unreadable"):
        _parse_statement('<![invalid]><div class="problem-statement">ok</div>', source)


@pytest.mark.anyio
@pytest.mark.parametrize("first_response", ["blocked", "oversized"])
async def test_statement_fetch_uses_reader_fallback_when_codeforces_blocks_worker(
    monkeypatch: pytest.MonkeyPatch, first_response: str,
) -> None:
    document = """
    <div class="problem-statement">
      <div class="header"><div class="title">A. Example</div></div>
      <div class="statement"><p>Read n.</p></div>
      <div class="sample-test">
        <div class="input"><pre>3</pre></div>
        <div class="output"><pre>3</pre></div>
      </div>
    </div>
    """

    class FakeClient:
        def __init__(self) -> None:
            self.calls: list[tuple[str, dict[str, str] | None]] = []

        async def get(
            self,
            url: str,
            headers: dict[str, str] | None = None,
        ) -> httpx.Response:
            self.calls.append((url, headers))
            request = httpx.Request("GET", url)
            if len(self.calls) == 1:
                if first_response == "oversized":
                    return httpx.Response(200, request=request, headers={"content-type": "text/html"}, text="x" * 4_000_001)
                return httpx.Response(403, request=request, text="blocked")
            return httpx.Response(
                200,
                request=request,
                headers={"content-type": "text/plain; charset=utf-8"},
                text=document,
            )

    client = FakeClient()

    async def no_cache(_key: str) -> None:
        return None

    async def no_cache_set(_key: str, _value: object, *, ttl: int | None = None) -> None:
        return None

    async def get_client() -> FakeClient:
        return client

    class FakePacer:
        async def acquire(self) -> None:
            return None

    monkeypatch.setattr(problem_statement_service.cache_service, "get", no_cache)
    monkeypatch.setattr(problem_statement_service.cache_service, "get_expired", no_cache)
    monkeypatch.setattr(problem_statement_service.cache_service, "set", no_cache_set)
    monkeypatch.setattr(problem_statement_service.cf_api_service, "pacer", FakePacer())
    monkeypatch.setattr(problem_statement_service.cf_api_service, "_get_client", get_client)

    result = await problem_statement_service.get_problem_statement(2001, "A", "Example")

    assert client.calls == [
        ("https://codeforces.com/problemset/problem/2001/A", None),
        (
            "https://r.jina.ai/http://codeforces.com/problemset/problem/2001/A",
            {"X-Respond-With": "html", "Accept": "text/html"},
        ),
    ]
    assert "Read n." in result["statement_html"]
    assert result["samples"] == [{"input": "3", "output": "3"}]
    assert result["source_url"] == "https://codeforces.com/problemset/problem/2001/A"


@pytest.mark.anyio
async def test_statement_fetch_keeps_legacy_stale_cache_during_refresh_failure(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    stale_statement = {
        "contest_id": 2001,
        "index": "A",
        "name": "Example",
        "statement_html": "<div class=\"problem-statement\">cached statement</div>",
        "samples": [],
        "source_url": "https://codeforces.com/problemset/problem/2001/A",
    }
    requested_expired_keys: list[str] = []

    class FakeClient:
        async def get(self, url: str, headers: dict[str, str] | None = None) -> httpx.Response:
            return httpx.Response(403, request=httpx.Request("GET", url), text="blocked")

    async def no_cache(_key: str) -> None:
        return None

    async def expired_cache(key: str) -> dict[str, object] | None:
        requested_expired_keys.append(key)
        return stale_statement if key == "cf:problem-statement:2001:A" else None

    async def get_client() -> FakeClient:
        return FakeClient()

    class FakePacer:
        async def acquire(self) -> None:
            return None

    monkeypatch.setattr(problem_statement_service.cache_service, "get", no_cache)
    monkeypatch.setattr(problem_statement_service.cache_service, "get_expired", expired_cache)
    monkeypatch.setattr(problem_statement_service.cf_api_service, "pacer", FakePacer())
    monkeypatch.setattr(problem_statement_service.cf_api_service, "_get_client", get_client)

    result = await problem_statement_service.get_problem_statement(2001, "A", "Example")

    assert result == {**stale_statement, "stale": True}
    assert requested_expired_keys == [
        "cf:problem-statement:v2:2001:A",
        "cf:problem-statement:2001:A",
    ]


@pytest.mark.anyio
async def test_statement_fetch_does_not_proxy_a_definitive_codeforces_404(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    class FakeClient:
        def __init__(self) -> None:
            self.calls = 0

        async def get(self, url: str) -> httpx.Response:
            self.calls += 1
            return httpx.Response(
                404,
                request=httpx.Request("GET", url),
                headers={"content-type": "text/html"},
            )

    client = FakeClient()

    async def no_cache(_key: str) -> None:
        return None

    async def get_client() -> FakeClient:
        return client

    class FakePacer:
        async def acquire(self) -> None:
            return None

    monkeypatch.setattr(problem_statement_service.cache_service, "get", no_cache)
    monkeypatch.setattr(problem_statement_service.cache_service, "get_expired", no_cache)
    monkeypatch.setattr(problem_statement_service.cf_api_service, "pacer", FakePacer())
    monkeypatch.setattr(problem_statement_service.cf_api_service, "_get_client", get_client)

    with pytest.raises(ProblemStatementError) as error:
        await problem_statement_service.get_problem_statement(2001, "A", "Example")

    assert error.value.status_code == 404
    assert client.calls == 1
