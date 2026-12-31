"""Review editor language loading against a local build and optional baseline."""
from __future__ import annotations

import argparse
import gzip
import os
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright


class StaticHandler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if not Path(self.translate_path(self.path)).is_file():
            self.path = "/index.html"
        super().do_GET()

    def log_message(self, _format, *_args):
        pass


@contextmanager
def serve(dist: Path):
    if not (dist / "index.html").is_file():
        raise ValueError("Build the frontend before running this review.")
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(StaticHandler, directory=str(dist.resolve())))
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{server.server_port}"
    finally:
        server.shutdown()
        server.server_close()
        thread.join()


def review(browser, origin: str, exercise: bool) -> tuple[int, int]:
    context = browser.new_context(reduced_motion="reduce", service_workers="block")
    javascript = {}
    writes = []
    block_new_scripts = False
    oversized_statement = False

    def route_request(route):
        request = route.request
        path = urlparse(request.url).path
        if not request.url.startswith(origin + "/"):
            route.abort()
        elif path.startswith("/api/"):
            if request.method != "GET":
                writes.append(path)
                route.abort()
            elif path == "/api/auth/me":
                route.fulfill(status=401, json={"detail": "Anonymous fixture"})
            elif path == "/api/general/problems/1801/A/statement":
                route.fulfill(json={"success": True, "data": {
                    "contest_id": 1801, "index": "A", "name": "Fixture problem",
                    "statement_html": "x" * 4_000_001 if oversized_statement else "<p>Read two integers.</p>",
                    "samples": [{"input": "1 2\n", "output": "3\n"}],
                    "source_url": "https://codeforces.com/problemset/problem/1801/A",
                }})
            elif path == "/api/general/health":
                route.fulfill(json={"success": True, "data": {"status": "healthy", "version": "fixture"}})
            elif path == "/api/general/problems":
                route.fulfill(json={"success": True, "data": {"problems": [], "problemStatistics": []}})
            else:
                route.fulfill(json={"success": True, "data": []})
        elif exercise and path == "/solution-runner.worker.js":
            # Exercise the result UI without downloading a compiler or running code.
            route.fulfill(content_type="text/javascript", body="""
              self.onmessage = event => {
                self.postMessage({type: 'ready'});
                for (const test of event.data.cases) self.postMessage({type: 'case', result: {
                  id: test.id, input: test.input, expected: test.expected, actual: '4\\n',
                  stderr: '', exitCode: 0, durationMs: 1
                }});
                self.postMessage({type: 'complete'});
              };
            """)
        elif block_new_scripts and path.endswith(".js") and path not in javascript:
            route.abort()
        else:
            route.continue_()

    context.route("**/*", route_request)
    page = context.new_page()

    def record(response):
        path = urlparse(response.url).path
        if path.endswith(".js") and response.ok:
            javascript[path] = response

    page.on("response", record)
    page.goto(origin + "/solve/1801/A", wait_until="networkidle")
    editor = page.get_by_label("Solution code editor")
    expect(editor).to_be_visible()
    page.wait_for_load_state("networkidle")
    sizes = [len(gzip.compress(response.body(), mtime=0)) for response in javascript.values()]
    initial = len(sizes), sum(sizes)
    if exercise:
        page.get_by_role("button", name="Run tests").focus()
        page.keyboard.press("Enter")
        status = page.get_by_role("status").filter(has_text="0 passed · 1 failed")
        expect(status).to_contain_text("First differing token 1")
        expect(status).to_contain_text("Next experiment: Calculate the first differing value by hand")
        expect(page.get_by_text("Next experiment · Calculate the first differing value", exact=False)).to_be_visible()
        editor.fill("int main() { return 0; }")
        language = page.locator("#solve-language")
        block_new_scripts = True
        language.select_option("python3")
        expect(page.get_by_text("Syntax highlighting could not load.", exact=False)).to_be_visible()
        editor.fill("print(42)")
        block_new_scripts = False
        page.get_by_role("button", name="Retry highlighting").click()
        page.wait_for_load_state("networkidle")
        reload = page.get_by_role("button", name="reloading the page")
        if reload.count():
            # Browsers may cache a failed module load until the document reloads.
            reload.click()
            page.wait_for_load_state("networkidle")
            language.select_option("python3")
        expect(editor).to_contain_text("print(42)")
        language.select_option("java17")
        expect(editor).to_contain_text("class Main")
        language.select_option("cpp17")
        expect(editor).to_contain_text("int main() { return 0; }")
        language.select_option("python3")
        expect(editor).to_contain_text("print(42)")
        assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
        page.set_viewport_size({"width": 390, "height": 844})
        page.get_by_placeholder("Paste custom input").first.fill("existing input")
        page.get_by_text("Design a custom test").click()
        page.get_by_label("Test goal").select_option("counterexample")
        expect(page.get_by_text("Identify an assumption", exact=False)).to_be_visible()
        page.get_by_role("button", name="Add blank custom test").click()
        inputs = page.get_by_placeholder("Paste custom input")
        expect(inputs).to_have_count(2)
        expect(inputs.first).to_have_value("existing input")
        expect(inputs.nth(1)).to_be_focused()
        inputs.nth(1).fill("new input")
        page.reload(wait_until="networkidle")
        expect(page.get_by_placeholder("Paste custom input").nth(1)).to_have_value("new input")
        assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
        page.goto(origin + "/solve/1801/A?topic=binary-search&from=queue", wait_until="networkidle")
        expect(page.get_by_label("Technique to explore")).to_have_value("binary-search")
        page.get_by_text("Reflect on this problem").click()
        page.get_by_label("Key invariant (optional)").fill("The answer stays in the interval.")
        page.get_by_label("Edge case (optional)").fill("An empty list.")
        page.get_by_role("button", name="Open in mistake journal").click()
        expect(page.get_by_role("button", name="Open pending solver reflection")).to_be_visible()
        assert page.evaluate("""() => Object.values(sessionStorage).some(value =>
          value.includes('Key invariant') && value.includes('An empty list.'))""")
        page.goto(origin + "/solve/1801/A?topic=binary-search&from=queue", wait_until="networkidle")
        page.get_by_role("button", name="Back to Practice").focus()
        page.keyboard.press("Enter")
        expect(page.get_by_role("heading", name="Spaced review")).to_be_focused()
        assert page.url.endswith("/practice#review-queue-title")
        oversized_statement = True
        page.goto(origin + "/solve/1801/A", wait_until="networkidle")
        expect(page.get_by_role("status").filter(has_text="too large or complex")).to_be_visible()
        expect(page.get_by_role("link", name="Original statement")).to_have_attribute(
            "href", "https://codeforces.com/problemset/problem/1801/A"
        )
        oversized_statement = False
        page.reload(wait_until="networkidle")
        expect(page.get_by_text("Read two integers.")).to_be_visible()
    assert not writes, writes
    context.close()
    return initial


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist", default="dist")
    parser.add_argument("--baseline-dist")
    parser.add_argument("--chrome", default=os.environ.get("CHROME_PATH"))
    args = parser.parse_args()
    with sync_playwright() as playwright:
        chrome = args.chrome
        if not chrome and os.name == "nt":
            candidate = Path("C:/Program Files/Google/Chrome/Application/chrome.exe")
            chrome = str(candidate) if candidate.exists() else None
        browser = playwright.chromium.launch(headless=True, executable_path=chrome)
        with serve(Path(args.dist)) as origin:
            count, size = review(browser, origin, True)
            print(f"PASS editor language switching and draft preservation, {count} initial JS files, {size} gzip bytes")
        if args.baseline_dist:
            with serve(Path(args.baseline_dist)) as origin:
                count, size = review(browser, origin, False)
                print(f"Baseline {count} initial JS files, {size} gzip bytes")
        browser.close()


if __name__ == "__main__":
    main()
