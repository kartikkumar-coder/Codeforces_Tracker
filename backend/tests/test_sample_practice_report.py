"""Keep the public example aligned with the private report generator."""
from pathlib import Path
import runpy

ROOT = Path(__file__).resolve().parents[2]


def test_public_sample_matches_report_and_contains_no_journal_notes():
    example = runpy.run_path(str(ROOT / "scripts" / "generate-sample-practice-report.py"))
    report = example["sample_report"]()
    page = example["sample_html"](report)
    assert "ExampleLearner" in report and "50%" in report
    assert "Fictional private note" not in report
    assert "1 unresolved journal entry," in report
    assert "<h1>Practice report for ExampleLearner</h1>" in page
    assert "Open the due implementation review in Practice" in page
    assert "codeforces.com" not in report and "codeforces.com" not in page
    assert (ROOT / "public/examples/practice-report-sample.md").read_bytes() == report.encode()
    assert (ROOT / "public/examples/practice-report-sample.html").read_bytes() == page.encode()


def test_sample_html_escapes_text():
    example = runpy.run_path(str(ROOT / "scripts" / "generate-sample-practice-report.py"))
    page = example["sample_html"]("# <script>alert(1)</script>\n\n- <img src=x>\n\n[x](javascript:alert(1))")
    assert "<script>" not in page and "<img " not in page
    assert "&lt;script&gt;" in page and "&lt;img" in page
    assert 'href="javascript:' not in page
