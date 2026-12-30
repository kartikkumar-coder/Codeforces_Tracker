"""Check account export in a local build with a fully mocked account API."""
import argparse
import json
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


class StaticHandler(SimpleHTTPRequestHandler):
    def do_GET(self):
        target = Path(self.translate_path(self.path))
        if not target.is_file():
            self.path = "/index.html"
        super().do_GET()

    def log_message(self, _format, *_args):
        pass


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--chrome", default=os.environ.get("CHROME_PATH"))
    parser.add_argument("--dist", default="dist")
    args = parser.parse_args()
    assert (Path(args.dist) / "index.html").is_file(), "Build the client first"
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(StaticHandler, directory=str(Path(args.dist).resolve())))
    Thread(target=server.serve_forever, daemon=True).start()
    origin = f"http://127.0.0.1:{server.server_port}"
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=args.chrome, headless=True)
            for width in (1280, 390):
                context = browser.new_context(viewport={"width": width, "height": 900}, reduced_motion="reduce", accept_downloads=True)
                attempts = []

                def route_request(route):
                    request = route.request
                    path = urlsplit(request.url).path
                    if not request.url.startswith(origin + "/"):
                        route.abort()
                    elif path == "/api/auth/me":
                        route.fulfill(json={"user": {"id": "fixture", "email": "fixture@example.test", "is_admin": False,
                                                     "created_at": "2026-01-01T00:00:00Z", "last_login_at": None}})
                    elif path == "/api/auth/export-account" and request.method == "POST":
                        assert request.headers.get("x-account-id") == "fixture"
                        attempts.append(request.post_data_json)
                        if len(attempts) == 1:
                            route.fulfill(status=413, json={"detail": "Fixture limit"})
                        else:
                            route.fulfill(json={"version": 1, "data": {"account": {"email": "fixture@example.test"}}})
                    elif path.startswith("/api/"):
                        if request.method == "GET":
                            route.fulfill(json={"success": True, "data": []})
                        else:
                            route.abort()
                    else:
                        route.continue_()

                context.route("**/*", route_request)
                page = context.new_page()
                page.goto(origin + "/settings#data")
                trigger = page.get_by_role("button", name="Download account data")
                expect(trigger).to_be_visible(timeout=30000)
                trigger.focus()
                page.keyboard.press("Enter")
                password = page.get_by_label("Current password")
                expect(password).to_be_focused()
                password.fill("fixture password")
                page.get_by_role("button", name="Download JSON").click()
                expect(page.get_by_role("alert")).to_contain_text("exceeds the download limit")
                expect(password).to_have_value("")
                password.fill("fixture password")
                with page.expect_download() as download:
                    page.get_by_role("button", name="Download JSON").click()
                data = json.loads(Path(download.value.path()).read_text(encoding="utf-8"))
                assert data["data"]["account"]["email"] == "fixture@example.test"
                expect(page.get_by_role("status")).to_contain_text("download started")
                assert len(attempts) == 2
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
                page.get_by_role("button", name="Cancel").click()
                expect(trigger).to_be_focused()
                context.close()
                print(f"PASS account export at {width}px, keyboard, retry, download and reduced motion")
            browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    main()
