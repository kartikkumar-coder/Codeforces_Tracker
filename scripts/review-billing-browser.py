"""Exercise the report UI against a static build and controlled API responses."""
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
    try:
        with sync_playwright() as playwright:
            chrome = args.chrome
            if not chrome and os.name == "nt":
                candidate = Path("C:/Program Files/Google/Chrome/Application/chrome.exe")
                chrome = str(candidate) if candidate.exists() else None
            browser = playwright.chromium.launch(headless=True, executable_path=chrome)
            for width, height in [(1280, 900), (390, 844)]:
                context = browser.new_context(viewport={"width": width, "height": height},
                                              reduced_motion="reduce", service_workers="block",
                                              accept_downloads=True)
                state = {"paid": False}
                writes: list[str] = []

                def route_request(route):
                    request = route.request
                    path = urlparse(request.url).path
                    if request.url == "https://checkout.stripe.com/c/pay/fixture":
                        route.fulfill(status=200, content_type="text/html", body="<h1>Hosted checkout fixture</h1>")
                    elif not request.url.startswith(origin + "/"):
                        route.abort()
                    elif path.startswith("/api/"):
                        if request.method != "GET":
                            writes.append(path)
                            if path == "/api/billing/confirm":
                                state["paid"] = True
                                route.fulfill(json={"entitled": True})
                            elif path == "/api/billing/checkout":
                                route.fulfill(json={"url": "https://checkout.stripe.com/c/pay/fixture"})
                            else:
                                route.abort()
                        elif path == "/api/auth/me":
                            route.fulfill(json={"user": {"id": "fixture", "email": "fixture@example.test",
                                                         "is_admin": False, "created_at": "", "last_login_at": None}})
                        elif path == "/api/billing/offer":
                            route.fulfill(json={"available": True, "amountUsdCents": 499, "testMode": True})
                        elif path == "/api/billing/status":
                            route.fulfill(json={"entitled": state["paid"], "reviewRequired": False,
                                                "pending": not state["paid"] and bool(writes),
                                                "profiles": ["tourist"], "moreProfiles": False})
                        elif path == "/api/billing/reports/tourist":
                            route.fulfill(content_type="text/plain", body="# Practice report for tourist")
                        elif path == "/api/billing/reports/tourist/calendar":
                            route.fulfill(content_type="text/calendar", body="BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n")
                        elif path == "/api/general/health":
                            route.fulfill(json={"success": True, "data": {"status": "healthy", "version": "fixture"}})
                        else:
                            route.fulfill(json={"success": True, "data": []})
                    else:
                        route.continue_()

                context.route("**/*", route_request)
                page = context.new_page()
                errors: list[str] = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                page.goto(origin + "/pricing", wait_until="networkidle")
                expect(page.get_by_text("$4.99 USD once")).to_be_visible()
                checkout = page.get_by_role("button", name="Continue to secure checkout")
                checkout.focus()
                page.keyboard.press("Enter")
                expect(page.get_by_role("heading", name="Hosted checkout fixture")).to_be_visible()
                page.goto(origin + "/pricing?checkout=return", wait_until="networkidle")
                download = page.get_by_role("button", name="Download report")
                expect(download).to_be_visible()
                with page.expect_download() as event:
                    download.click()
                assert event.value.suggested_filename == "practice-report-tourist.md"
                calendar = page.get_by_role("button", name="Download calendar")
                calendar.focus()
                with page.expect_download() as event:
                    page.keyboard.press("Enter")
                assert event.value.suggested_filename == "practice-plan-tourist.ics"
                assert writes == ["/api/billing/checkout", "/api/billing/confirm"], writes
                assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
                assert not errors, errors
                print(f"PASS {width}x{height}: price, keyboard checkout, confirmation, private download, reduced motion")
                context.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()
        thread.join()


if __name__ == "__main__":
    main()
