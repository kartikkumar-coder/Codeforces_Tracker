"""Exercise optional Practice measurement against an isolated browser fixture."""
from __future__ import annotations

import argparse
import json
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright
from browser_catalog_fixture import catalog_response


class StaticHandler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if not Path(self.translate_path(self.path)).is_file():
            self.path = "/index.html"
        super().do_GET()

    def log_message(self, _format, *_args):
        pass


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist", default="dist")
    parser.add_argument("--chrome", default=os.environ.get("CHROME_PATH"))
    args = parser.parse_args()
    dist = Path(args.dist).resolve()
    if not (dist / "index.html").is_file():
        parser.error("Build the frontend first.")
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(StaticHandler, directory=str(dist)))
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    origin = f"http://127.0.0.1:{server.server_port}"
    events: list[dict] = []
    unexpected: list[str] = []
    problems = [{"contestId": 2100 + i, "index": "A", "name": f"Exercise {rating}",
                 "type": "PROGRAMMING", "rating": rating, "tags": ["implementation"]}
                for i, rating in enumerate([800, 900, 1000, 1100, 1200, 1400])]

    def route_request(route):
        request = route.request
        path = urlparse(request.url).path
        if not request.url.startswith(origin + "/"):
            route.abort()
        elif path == "/api/general/first-session":
            body = json.loads(request.post_data or "{}")
            assert request.method == "POST" and set(body) == {"session", "event", "consent"}
            assert body["consent"] is True and body["session"].startswith("v2") and len(body["session"]) == 66
            assert "cookie" not in request.headers and "referer" not in request.headers
            events.append(body)
            route.fulfill(status=204)
        elif path.startswith("/api/"):
            if request.method != "GET":
                unexpected.append(request.method + " " + path)
                route.abort()
            elif path == "/api/auth/me":
                route.fulfill(status=401, json={"detail": "Guest fixture"})
            elif path == "/api/general/practice/catalog":
                route.fulfill(json=catalog_response(request.url, problems))
            elif path == "/api/general/problems":
                route.fulfill(json={"success": True, "data": {"problems": problems, "problemStatistics": []}})
            else:
                route.fulfill(json={"success": True, "data": []})
        else:
            route.continue_()

    try:
        with sync_playwright() as playwright:
            chrome = args.chrome
            if not chrome and os.name == "nt":
                candidate = Path("C:/Program Files/Google/Chrome/Application/chrome.exe")
                chrome = str(candidate) if candidate.exists() else None
            browser = playwright.chromium.launch(headless=True, executable_path=chrome)
            for width in (1280, 390):
                events.clear()
                context = browser.new_context(viewport={"width": width, "height": 850}, reduced_motion="reduce", service_workers="block")
                context.route("**/*", route_request)
                page = context.new_page()
                page.goto(origin + "/practice", wait_until="networkidle")
                panel = page.get_by_role("region", name="Optional Practice measurement")
                agree = panel.get_by_role("button", name="Agree to measure my next session")
                expect(agree).to_be_visible()
                assert panel.evaluate("""element => Boolean(document.getElementById('practice-home-title')
                    .compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING)""")
                assert not events
                agree.focus()
                page.keyboard.press("Enter")
                panel.get_by_role("button", name="Cancel measurement").click()
                assert not events
                agree.click()
                with page.expect_response(lambda response: response.url.endswith("/api/general/first-session")):
                    page.get_by_role("button", name="Start today’s plan").first.click()
                expect(panel.get_by_text("Measurement is enabled for this session.")).to_be_visible()
                page.reload(wait_until="networkidle")
                expect(panel.get_by_text("Measurement is paused after returning to Practice.")).to_be_visible()
                assert [event["event"] for event in events] == ["started"]
                panel.get_by_role("button", name="Resume measurement").click()
                plan = page.get_by_role("region", name="Today’s training plan")
                while plan.get_by_role("button", name="Mark done").count():
                    plan.get_by_role("button", name="Mark done").first.click()
                expect(panel.get_by_text("Completion recorded.")).to_be_visible()
                assert [event["event"] for event in events] == ["started", "completed"]
                assert events[0]["session"] == events[1]["session"]
                panel.get_by_role("button", name="Stop and remove measurement").focus()
                page.keyboard.press("Enter")
                expect(panel.get_by_role("status")).to_have_text("Measurement removed.")
                assert [event["event"] for event in events] == ["started", "completed", "revoked"]
                assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
                context.close()
                print(f"PASS {width}px: consent, cancel, start, completion, withdrawal, payload and keyboard")
            browser.close()
        assert not unexpected, unexpected
    finally:
        server.shutdown()
        server.server_close()
        thread.join()


if __name__ == "__main__":
    main()
