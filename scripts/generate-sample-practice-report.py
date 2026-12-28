"""Generate the public report example from fictional, fixed training records."""
from __future__ import annotations

import argparse
import html
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from backend.services.practice_report import practice_report  # noqa: E402

OUTPUT = ROOT / "public" / "examples"
NOW = 1_768_435_200_000


def sample_report() -> str:
    """Use no account data and no live service."""
    state = {
        "version": 1, "target": 1200, "adaptive": False,
        "goal": {"kind": "topic", "rating": None, "topicId": "graphs",
                 "weeklyMinutes": 120, "updatedAt": NOW - 86400000},
        "training": {
            "version": 1, "minutes": 60, "dismissed": [], "plan": None,
            "cards": [{"problem": {"contestId": 4, "index": "A", "name": "Watermelon"},
                       "topicId": "implementation", "source": "manual", "stage": 0,
                       "dueAt": NOW - 86400000, "lastReviewedAt": None, "revision": 1}],
            "journal": [
                {"id": "fictional-1", "topicId": "graphs", "category": "Edge case",
                 "note": "Fictional private note", "resolved": False,
                 "createdAt": NOW - 86400000, "updatedAt": NOW - 86400000},
                {"id": "fictional-2", "topicId": "binary-search", "category": "Complexity",
                 "note": "Another fictional private note", "resolved": False,
                 "createdAt": NOW - 172800000, "updatedAt": NOW - 172800000},
            ],
            "reviewHistory": {"since": NOW - 28 * 86400000, "events": [
                {"key": "4/A", "topicId": "implementation", "dueAt": NOW - 86400000,
                 "reviewedAt": NOW - 86400000, "grade": "good"},
                {"key": "1/A", "topicId": "implementation", "dueAt": NOW - 172800000,
                 "reviewedAt": NOW - 172800000, "grade": "hard"},
            ]},
        },
    }
    return practice_report("ExampleLearner", state, 3, NOW)


def _inline(text: str) -> str:
    """Render only the Codeforces problem links emitted by this example."""
    pattern = r"\[([A-Za-z0-9]+)\]\((https://codeforces\.com/contest/[0-9]+/problem/[A-Z][0-9]{0,2})\)"
    parts = []
    end = 0
    for match in re.finditer(pattern, text):
        parts.extend((html.escape(text[end:match.start()]),
                      f'<a href="{html.escape(match[2], quote=True)}">{html.escape(match[1])}</a>'))
        end = match.end()
    return "".join(parts) + html.escape(text[end:])


def sample_html(report: str) -> str:
    """Render the small, controlled Markdown subset emitted by the report."""
    lines = []
    listing = ""
    for line in report.splitlines():
        heading = re.fullmatch(r"(#{1,3}) (.+)", line)
        bullet = re.fullmatch(r"(?:- |[0-9]+\. )(.+)", line)
        if bullet:
            kind = "ul" if line.startswith("- ") else "ol"
            if listing != kind:
                if listing:
                    lines.append(f"</{listing}>")
                lines.append(f"<{kind}>")
                listing = kind
            lines.append("<li>" + _inline(bullet[1]) + "</li>")
            continue
        if listing:
            lines.append(f"</{listing}>")
            listing = ""
        if heading:
            level = len(heading[1])
            lines.append(f"<h{level}>" + html.escape(heading[2]) + f"</h{level}>")
        elif line:
            lines.append("<p>" + _inline(line) + "</p>")
    if listing:
        lines.append(f"</{listing}>")
    body = "\n".join(lines)
    return """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Example Practice report | CF Tracker</title>
<style>
body { max-width: 48rem; margin: 2rem auto; padding: 0 1rem; font: 1rem/1.6 system-ui, sans-serif; color: #172033; background: #fff; }
a { color: #1746a2; } a:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }
h1, h2, h3 { line-height: 1.25; } li { margin: .3rem 0; }
@media (prefers-color-scheme: dark) { body { color: #edf2f7; background: #151923; } a { color: #a7c7ff; } }
</style>
</head>
<body>
<nav aria-label="Example navigation"><a href="/pricing">Back to pricing</a> · <a href="practice-report-sample.md" download>Download example Markdown</a></nav>
<p>This example uses fictional records. The downloaded report uses your synced records.</p>
<main>
""" + body + "\n</main>\n</body>\n</html>\n"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Verify committed examples")
    args = parser.parse_args()
    report = sample_report()
    files = {"practice-report-sample.md": report, "practice-report-sample.html": sample_html(report)}
    if args.check:
        return int(any(not (OUTPUT / name).exists() or (OUTPUT / name).read_bytes() != content.encode("utf-8")
                       for name, content in files.items()))
    OUTPUT.mkdir(parents=True, exist_ok=True)
    for name, content in files.items():
        (OUTPUT / name).write_bytes(content.encode("utf-8"))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
