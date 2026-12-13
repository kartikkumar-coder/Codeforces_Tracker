from __future__ import annotations

import pytest

from backend.services.problem_statement import (
    ProblemStatementError,
    _parse_statement,
)


def test_statement_parser_extracts_public_samples_and_sanitizes_html() -> None:
    document = """
    <div class="problem-statement">
      <div class="header"><div class="title">A statement</div></div>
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
