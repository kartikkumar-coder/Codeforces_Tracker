"""Review public entry and pricing against a local build with no external requests."""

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


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist", default="dist")
    parser.add_argument("--chrome", default=os.environ.get("CHROME_PATH"))
    parser.add_argument("--screenshots", help="Optional directory for desktop and mobile screenshots")
    args = parser.parse_args()
    dist = Path(args.dist).resolve()
    if not (dist / "index.html").is_file():
        parser.error("Build the frontend first.")

    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(StaticHandler, directory=str(dist)))
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    origin = f"http://127.0.0.1:{server.server_port}"
    writes = []

    def route_request(route):
        request = route.request
        if not request.url.startswith(origin + "/"):
            route.abort()
        elif urlparse(request.url).path.startswith("/api/"):
            if request.method != "GET":
                writes.append(request.method + " " + urlparse(request.url).path)
                route.abort()
            elif urlparse(request.url).path == "/api/auth/me":
                route.fulfill(status=401, json={"detail": "Anonymous fixture"})
            elif urlparse(request.url).path == "/api/general/health":
                route.fulfill(json={"success": True, "data": {"status": "healthy", "version": "fixture"}})
            elif urlparse(request.url).path == "/api/general/problems":
                route.fulfill(json={"success": True, "data": {"problems": [], "problemStatistics": []}})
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
            for width, height in [(1280, 900), (390, 844)]:
                context = browser.new_context(viewport={"width": width, "height": height},
                                              reduced_motion="reduce", service_workers="block")
                context.route("**/*", route_request)
                page = context.new_page()
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                page.goto(origin, wait_until="networkidle")
                expect(page.get_by_role("heading", name="Build a better practice routine.")).to_be_visible()
                expect(page.get_by_role("region", name="Example learning session")).to_be_visible()
                assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
                assert page.evaluate("getComputedStyle(document.documentElement).scrollBehavior") == "auto"
                if args.screenshots:
                    directory = Path(args.screenshots)
                    directory.mkdir(parents=True, exist_ok=True)
                    page.screenshot(path=str(directory / f"home-{width}.png"), full_page=True)
                pricing = page.get_by_role("link", name="View pricing")
                pricing.focus()
                page.keyboard.press("Enter")
                expect(page.get_by_role("heading", name="Simple pricing")).to_be_focused()
                assert page.url.endswith("/pricing")
                assert page.title() == "Pricing | CF Tracker"
                if args.screenshots:
                    page.screenshot(path=str(directory / f"pricing-{width}.png"), full_page=True)
                page.get_by_role("region", name="When you need an account").get_by_role("button", name="Sign in to your account").click()
                dialog = page.get_by_role("dialog", name="Sign in")
                expect(dialog.get_by_label("Email")).to_be_focused()
                dialog.get_by_role("button", name="Forgot password?").click()
                expect(page.get_by_role("dialog", name="Reset your password")).to_be_visible()
                page.keyboard.press("Escape")
                expect(dialog).not_to_be_visible()
                page.reload(wait_until="networkidle")
                expect(page.get_by_role("heading", name="Simple pricing")).to_be_visible()
                page.get_by_role("link", name="Open free Practice").click()
                assert page.url.endswith("/practice")
                expect(page.get_by_role("heading", name="Practice", exact=True)).to_be_visible()
                page.go_back(wait_until="networkidle")
                expect(page.get_by_role("heading", name="Simple pricing")).to_be_visible()
                page.get_by_role("link", name="Back to home").click()
                page.get_by_role("link", name="Look up a Codeforces profile").click()
                expect(page.get_by_label("Codeforces handle")).to_be_visible()
                assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
                assert not errors, errors
                print(f"PASS {width}x{height}: public entry, keyboard pricing, recovery access, reload, Practice, history, lookup, reduced motion")
                context.close()
            browser.close()
        assert not writes, writes
        print("PASS no API writes; external requests blocked")
    finally:
        server.shutdown()
        server.server_close()
        thread.join()


if __name__ == "__main__":
    main()
