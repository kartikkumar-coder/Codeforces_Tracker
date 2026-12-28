"""Review runnable study labs with a local build and a mocked Python runtime."""
from __future__ import annotations

import argparse
import os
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


def review(browser, origin, width):
    context = browser.new_context(viewport={"width": width, "height": 900},
                                  reduced_motion="reduce", service_workers="block")
    unexpected = []
    mode = "normal"
    runtime_requests = []

    def route_request(route):
        request = route.request
        url = urlparse(request.url)
        if request.url.startswith(origin + "/"):
            if url.path.startswith("/api/"):
                if request.method != "GET":
                    unexpected.append(request.method + " " + url.path)
                    route.abort()
                elif url.path == "/api/auth/me":
                    route.fulfill(status=401, json={"detail": "Anonymous fixture"})
                elif url.path == "/api/general/health":
                    route.fulfill(json={"success": True, "data": {"status": "healthy", "version": "fixture"}})
                else:
                    route.fulfill(json={"success": True, "data": []})
            else:
                route.continue_()
        elif url.hostname == "cdn.jsdelivr.net" and url.path == "/pyodide/v0.29.5/full/pyodide.mjs":
            runtime_requests.append(url.path)
            if mode == "failure":
                body = "export async function loadPyodide() { throw Error('Fixture runtime unavailable'); }"
            elif mode == "slow":
                body = "export async function loadPyodide() { return new Promise(() => {}); }"
            else:
                body = """
                  export async function loadPyodide() {
                    let input = '';
                    return {
                      globals: { set(key, value) { if (key === '_cf_input') input = value; } },
                      async runPythonAsync() {
                        const answers = {'3 2\\n3 2 2\\n':'4\\n', '3 1\\n1 2 3\\n':'6\\n',
                          '3 5\\n2 8 1\\n':'8\\n', '1 1\\n7\\n':'7\\n'};
                        return { toJs: () => [answers[input] ?? 'wrong', '', 0], destroy() {} };
                      }
                    };
                  }
                """
            route.fulfill(body=body, content_type="text/javascript", headers={"Access-Control-Allow-Origin": "*"})
        else:
            unexpected.append(request.method + " " + url.netloc + url.path)
            route.abort()

    context.route("**/*", route_request)
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(origin + "/practice", wait_until="networkidle")
    page.get_by_label("Choose a topic").select_option("binary-search")
    levels = page.get_by_role("group", name="Study and problem levels")
    levels.get_by_role("button", name="Advanced").click()
    open_lab = page.get_by_text("Code this lab locally")
    open_lab.focus()
    page.keyboard.press("Enter")
    code = page.get_by_label("Lab code")
    expect(code).to_be_visible()
    expect(open_lab.locator("..").get_by_text("Constraints.", exact=True)).to_be_visible()
    page.get_by_text("Get an approach hint").click()
    expect(page.get_by_text("Target time", exact=False)).to_be_visible()
    page.get_by_label("Lab language").select_option("python3")
    code.fill("print('synthetic fixture')")
    page.get_by_role("button", name="Run examples").click()
    expect(page.get_by_role("status").filter(has_text="3 of 3 examples passed")).to_be_visible(timeout=30000)
    page.get_by_text("Add your own test cases").click()
    page.get_by_role("textbox", name="Custom input", exact=True).fill("1 1\n7\n")
    page.get_by_role("textbox", name="Expected output", exact=True).fill("7\n")
    page.get_by_role("button", name="Add custom test").click()
    mode = "failure"
    page.get_by_role("button", name="Run examples").click()
    expect(page.get_by_role("status").filter(has_text="Fixture runtime unavailable")).to_be_visible(timeout=30000)
    mode = "slow"
    page.get_by_role("button", name="Run examples").click()
    page.get_by_role("button", name="Stop run").click()
    expect(page.locator("iframe[title='Isolated code runtime']")).to_have_count(0)
    mode = "normal"
    page.get_by_role("button", name="Run examples").click()
    expect(page.get_by_role("status").filter(has_text="4 of 4 examples passed")).to_be_visible(timeout=30000)
    page.reload(wait_until="networkidle")
    page.get_by_label("Choose a topic").select_option("binary-search")
    page.get_by_role("group", name="Study and problem levels").get_by_role("button", name="Advanced").click()
    page.get_by_text("Code this lab locally").click()
    page.get_by_label("Lab language").select_option("python3")
    expect(page.get_by_label("Lab code")).to_have_value("print('synthetic fixture')")
    page.get_by_label("Lab language").select_option("java17")
    expect(page.get_by_text("Built with CheerpJ")).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    assert not unexpected, unexpected
    assert not errors, errors
    assert len(runtime_requests) >= 3
    context.close()
    print(f"PASS {width}px: keyboard, drafts, custom cases, failure, cancellation, retry, no API writes")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist", default="dist")
    parser.add_argument("--chrome", default=os.environ.get("CHROME_PATH"))
    args = parser.parse_args()
    dist = Path(args.dist).resolve()
    if not (dist / "index.html").is_file():
        parser.error("Build the frontend first.")
    chrome = args.chrome
    if not chrome and os.name == "nt":
        candidate = Path("C:/Program Files/Google/Chrome/Application/chrome.exe")
        chrome = str(candidate) if candidate.exists() else None
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(StaticHandler, directory=str(dist)))
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(headless=True, executable_path=chrome)
            try:
                for width in (1280, 390):
                    review(browser, f"http://127.0.0.1:{server.server_port}", width)
            finally:
                browser.close()
    finally:
        server.shutdown()
        server.server_close()
        thread.join()


if __name__ == "__main__":
    main()
