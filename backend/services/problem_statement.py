"""Fetch and sanitize public Codeforces problem statements on demand."""

from __future__ import annotations

import html
import re
from dataclasses import dataclass, field
from html.parser import HTMLParser
from typing import Any
from urllib.parse import urljoin, urlparse

import httpx

from backend.services.cache import cache_service
from backend.services.cf_api import cf_api_service
from backend.services.statement_stream import StatementResponseTooLarge, fetch_statement_response
from backend.services.worker_upstream import STATEMENT_READER_HEADERS

STATEMENT_CACHE_TTL = 24 * 60 * 60
_INDEX_PATTERN = re.compile(r"^[A-Z][0-9]{0,2}$")
_ALLOWED_TAGS = {
    "a", "b", "blockquote", "br", "code", "div", "em", "h1", "h2", "h3", "h4",
    "hr", "i", "img", "li", "ol", "p", "pre", "span", "strong", "sub", "sup",
    "table", "tbody", "td", "th", "thead", "tr", "ul",
}
_VOID_TAGS = {"br", "hr", "img"}
_HTML_VOID_TAGS = _VOID_TAGS | {"area", "base", "col", "embed", "input", "link", "meta", "param", "source", "track", "wbr"}
_MAX_DOCUMENT_CHARS = 4_000_000
_MAX_PARSE_DEPTH = 128
_MAX_PARSE_NODES = 50_000
_DROP_CONTENT_TAGS = {"iframe", "object", "script", "style", "svg", "video", "audio"}
_ALLOWED_CLASSES = {"tex-span", "tex-font-style", "section-title", "tex"}
_ALLOWED_DIV_CLASSES = {
    "problem-statement", "header", "title", "input-output", "sample-test", "input", "output",
    "section-title", "property-title", "time-limit", "memory-limit", "input-file", "output-file",
    "input-specification", "output-specification", "note",
}
_BLOCK_TAGS = {"div", "h1", "h2", "h3", "h4", "li", "p", "pre", "tr"}


@dataclass
class _Node:
    tag: str | None
    attrs: dict[str, str]
    children: list["_Node | str"] = field(default_factory=list)


class _ProblemHtmlParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.root = _Node(None, {})
        self.stack = [self.root]
        self.node_count = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self.node_count += 1
        if self.node_count > _MAX_PARSE_NODES or len(self.stack) > _MAX_PARSE_DEPTH:
            raise ProblemStatementError("Codeforces returned an overly complex statement.", 502)
        node = _Node(tag.lower(), {key.lower(): value or "" for key, value in attrs})
        self.stack[-1].children.append(node)
        if tag.lower() not in _HTML_VOID_TAGS:
            self.stack.append(node)

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self.handle_starttag(tag, attrs)
        if tag.lower() not in _HTML_VOID_TAGS:
            self.handle_endtag(tag)

    def handle_endtag(self, tag: str) -> None:
        for position in range(len(self.stack) - 1, 0, -1):
            if self.stack[position].tag == tag.lower():
                del self.stack[position:]
                break

    def handle_data(self, data: str) -> None:
        if data:
            self.stack[-1].children.append(data)


def _has_class(node: _Node, name: str) -> bool:
    return name in node.attrs.get("class", "").split()


def _descendants(node: _Node):
    for child in node.children:
        if isinstance(child, _Node):
            yield child
            yield from _descendants(child)


def _text_content(node: _Node) -> str:
    pieces: list[str] = []

    def visit(current: _Node) -> None:
        for child in current.children:
            if isinstance(child, str):
                pieces.append(child)
            elif child.tag == "br":
                pieces.append("\n")
            else:
                if child.tag in _BLOCK_TAGS and pieces and not pieces[-1].endswith("\n"):
                    pieces.append("\n")
                visit(child)
                if child.tag in _BLOCK_TAGS and pieces and not pieces[-1].endswith("\n"):
                    pieces.append("\n")

    visit(node)
    return "".join(pieces).strip("\n")


def _safe_link(value: str, base_url: str) -> str | None:
    if not value or "\\" in value or any(ord(char) <= 32 or ord(char) == 127 for char in value):
        return None
    try:
        resolved = urljoin(base_url, value)
        parsed = urlparse(resolved)
        host = (parsed.hostname or "").lower()
        if (parsed.scheme != "https" or parsed.username is not None or parsed.password is not None
                or parsed.port not in (None, 443) or not (host == "codeforces.com" or host.endswith(".codeforces.com"))):
            return None
        return resolved
    except ValueError:
        return None


def _sanitize_node(node: _Node, base_url: str) -> str:
    if node.tag is None or node.tag in _DROP_CONTENT_TAGS:
        return ""
    children = "".join(
        html.escape(child, quote=False) if isinstance(child, str) else _sanitize_node(child, base_url)
        for child in node.children
    )
    tag = node.tag
    if tag not in _ALLOWED_TAGS:
        return children

    attrs: list[str] = []
    if tag == "span":
        classes = [name for name in node.attrs.get("class", "").split() if name in _ALLOWED_CLASSES]
        if classes:
            attrs.append('class="' + html.escape(" ".join(classes), quote=True) + '"')
    elif tag == "div":
        classes = [name for name in node.attrs.get("class", "").split() if name in _ALLOWED_DIV_CLASSES]
        if classes:
            attrs.append('class="' + html.escape(" ".join(classes), quote=True) + '"')
    elif tag == "img":
        src = _safe_link(node.attrs.get("src", ""), base_url)
        if src:
            attrs.append('src="' + html.escape(src, quote=True) + '"')
        alt = node.attrs.get("alt", "")
        attrs.append('alt="' + html.escape(alt, quote=True) + '"')
    elif tag == "a":
        href = _safe_link(node.attrs.get("href", ""), base_url)
        if href:
            attrs.extend((
                'href="' + html.escape(href, quote=True) + '"',
                'target="_blank"',
                'rel="noopener noreferrer"',
            ))

    attr_text = (" " + " ".join(attrs)) if attrs else ""
    if tag in _VOID_TAGS:
        return f"<{tag}{attr_text}>"
    return f"<{tag}{attr_text}>{children}</{tag}>"


def _parse_statement(document: str, source_url: str) -> tuple[str, list[dict[str, str]]]:
    if len(document) > _MAX_DOCUMENT_CHARS:
        raise ProblemStatementError("Codeforces returned an oversized statement.", 502)
    parser = _ProblemHtmlParser()
    try:
        parser.feed(document)
        parser.close()
    except (AssertionError, ValueError) as error:
        raise ProblemStatementError("Codeforces returned an unreadable statement.", 502) from error
    statement = next(
        (node for node in _descendants(parser.root) if node.tag == "div" and _has_class(node, "problem-statement")),
        None,
    )
    if statement is None:
        raise ProblemStatementError("Codeforces did not return a readable public problem statement.", 502)

    sample_tests: list[dict[str, str]] = []
    for sample in _descendants(statement):
        if sample.tag != "div" or not _has_class(sample, "sample-test"):
            continue
        input_node = next((node for node in _descendants(sample) if node.tag == "div" and _has_class(node, "input")), None)
        output_node = next((node for node in _descendants(sample) if node.tag == "div" and _has_class(node, "output")), None)
        input_pre = next((node for node in _descendants(input_node) if node.tag == "pre"), None) if input_node else None
        output_pre = next((node for node in _descendants(output_node) if node.tag == "pre"), None) if output_node else None
        if input_pre is not None and output_pre is not None:
            sample_tests.append({"input": _text_content(input_pre), "output": _text_content(output_pre)})

    return _sanitize_node(statement, source_url), sample_tests


class ProblemStatementError(Exception):
    def __init__(self, message: str, status_code: int = 502):
        super().__init__(message)
        self.status_code = status_code


async def get_problem_statement(contest_id: int, index: str, name: str) -> dict[str, Any]:
    if contest_id <= 0 or not _INDEX_PATTERN.fullmatch(index):
        raise ProblemStatementError("Use a standard Codeforces contest problem ID.", 404)

    cache_key = f"cf:problem-statement:v2:{contest_id}:{index}"
    legacy_cache_key = f"cf:problem-statement:{contest_id}:{index}"
    cached = await cache_service.get(cache_key)
    if isinstance(cached, dict):
        return cached
    stale = await cache_service.get_expired(cache_key)
    if stale is None:
        stale = await cache_service.get_expired(legacy_cache_key)

    def stale_response() -> dict[str, Any] | None:
        return {**stale, "stale": True} if isinstance(stale, dict) else None

    source_url = f"https://codeforces.com/problemset/problem/{contest_id}/{index}"
    reader_url = (
        "https://r.jina.ai/http://codeforces.com/problemset/problem/"
        f"{contest_id}/{index}"
    )
    archive_url = (
        "https://codewithsathya.github.io/codeforces-problems/content/"
        f"{contest_id}:{index}.html"
    )
    client = await cf_api_service._get_client()
    try:
        await cf_api_service.pacer.acquire()
        response = await fetch_statement_response(client, source_url)
        if response.status_code == 404:
            raise ProblemStatementError("That problem was not found on Codeforces.", 404)
        response.raise_for_status()
        if "html" not in response.headers.get("content-type", "").lower():
            raise ProblemStatementError(
                "Codeforces returned an unexpected statement response.", 502
            )
        statement_html, samples = _parse_statement(response.text, source_url)
    except ProblemStatementError as error:
        if error.status_code == 404:
            raise
    except httpx.HTTPStatusError as error:
        if error.response.status_code == 404:
            raise ProblemStatementError("That problem was not found on Codeforces.", 404) from error
    except (httpx.TimeoutException, httpx.RequestError, TimeoutError, StatementResponseTooLarge):
        pass
    else:
        payload = {
            "contest_id": contest_id,
            "index": index,
            "name": name,
            "statement_html": statement_html,
            "samples": samples,
            "source_url": source_url,
        }
        await cache_service.set(cache_key, payload, ttl=STATEMENT_CACHE_TTL)
        return payload

    try:
        await cf_api_service.pacer.acquire()
        response = await fetch_statement_response(client, reader_url, headers=STATEMENT_READER_HEADERS)
        response.raise_for_status()
        statement_html, samples = _parse_statement(response.text, source_url)
    except (
        httpx.HTTPStatusError,
        httpx.TimeoutException,
        httpx.RequestError,
        TimeoutError,
        StatementResponseTooLarge,
        ProblemStatementError,
    ):
        try:
            await cf_api_service.pacer.acquire()
            response = await fetch_statement_response(client, archive_url)
            response.raise_for_status()
            statement_html, samples = _parse_statement(response.text, source_url)
        except (
            httpx.HTTPStatusError,
            httpx.TimeoutException,
            httpx.RequestError,
            TimeoutError,
            StatementResponseTooLarge,
            ProblemStatementError,
        ) as error:
            if stale_response() is not None:
                return stale_response() or {}
            raise ProblemStatementError(
                "Codeforces could not provide the statement right now.", 502
            ) from error
    payload = {
        "contest_id": contest_id,
        "index": index,
        "name": name,
        "statement_html": statement_html,
        "samples": samples,
        "source_url": source_url,
    }
    await cache_service.set(cache_key, payload, ttl=STATEMENT_CACHE_TTL)
    return payload


__all__ = ["ProblemStatementError", "get_problem_statement"]
