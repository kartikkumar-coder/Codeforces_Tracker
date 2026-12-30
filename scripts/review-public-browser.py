"""Review public entry and pricing against a local build with no external requests."""

import argparse
import os
import time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright


class StaticHandler(SimpleHTTPRequestHandler):
    def do_GET(self):
        target = Path(self.translate_path(self.path))
        if not target.is_file() and not (target.is_dir() and (target / "index.html").is_file()):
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
            # The command list is only needed after the keyboard shortcut.
            assert len(list((dist / "assets").glob("CommandPalette-*.js"))) == 1
            deferred_context = browser.new_context(service_workers="block", reduced_motion="reduce")
            deferred_context.route("**/*", route_request)
            deferred_page = deferred_context.new_page()
            requested = []
            deferred_page.on("request", lambda request: requested.append(Path(urlparse(request.url).path).name))
            deferred_page.goto(origin + "/practice", wait_until="networkidle")
            expect(deferred_page.get_by_role("heading", name="Practice", exact=True)).to_be_visible()
            assert not any(name.startswith("CommandPalette-") for name in requested)
            assert not any(name.startswith(("AuthDialog-", "AppearancePanel-")) for name in requested)
            appearance = deferred_page.get_by_role("button", name="Appearance", exact=True)
            appearance.focus()
            deferred_page.keyboard.press("Enter")
            expect(deferred_page.get_by_role("radiogroup", name="Background")).to_be_visible()
            assert any(name.startswith("AppearancePanel-") for name in requested)
            deferred_page.keyboard.press("Escape")
            expect(appearance).to_be_focused()
            sign_in = deferred_page.get_by_role("button", name="Sign in to your account")
            sign_in.focus()
            deferred_page.keyboard.press("Enter")
            expect(deferred_page.get_by_role("dialog", name="Sign in").get_by_label("Email")).to_be_focused()
            assert any(name.startswith("AuthDialog-") for name in requested)
            deferred_page.keyboard.press("Escape")
            expect(sign_in).to_be_focused()
            opener = deferred_page.get_by_role("button", name="Open lesson", exact=True).first
            expect(opener).to_be_visible()
            opener.focus()
            deferred_page.keyboard.press("Control+Shift+K")
            expect(deferred_page.get_by_role("dialog", name="Command palette")).to_be_visible()
            assert any(name.startswith("CommandPalette-") for name in requested)
            deferred_page.keyboard.press("Escape")
            expect(deferred_page.get_by_role("dialog", name="Command palette")).not_to_be_visible()
            expect(opener).to_be_focused()
            deferred_page.keyboard.press("Control+Shift+K")
            palette = deferred_page.get_by_role("dialog", name="Command palette")
            palette.get_by_label("Command palette search").fill("Go to Settings")
            deferred_page.keyboard.press("Enter")
            expect(deferred_page.get_by_role("heading", name="Settings", exact=True)).to_be_visible()
            expect(palette).not_to_be_visible()
            deferred_context.close()
            print("PASS command palette, appearance and sign-in load on demand and restore keyboard focus")
            failed_context = browser.new_context(service_workers="block")
            failed_context.route("**/*", route_request)
            failed_page = failed_context.new_page()
            failed_page.route("**/assets/AuthDialog-*.js", lambda route: route.abort())
            failed_page.goto(origin + "/practice", wait_until="networkidle")
            failed_sign_in = failed_page.get_by_role("button", name="Sign in to your account")
            failed_sign_in.focus()
            failed_page.keyboard.press("Enter")
            expect(failed_page.get_by_role("alert")).to_contain_text("Sign in could not be loaded")
            failed_page.get_by_role("button", name="Close", exact=True).click()
            expect(failed_sign_in).to_be_focused()
            failed_context.close()
            print("PASS sign-in chunk failure keeps Practice usable and restores focus")
            preview_context = browser.new_context(service_workers="block", reduced_motion="reduce")
            preview_context.route("**/*", route_request)
            preview_context.route("**/api/auth/me", lambda route: route.fulfill(json={"user": {
                "id": "fixture-user", "email": "fixture@example.test", "is_admin": False,
                "created_at": "2026-01-01T00:00:00Z", "last_login_at": None,
            }}))
            preview_context.route("**/api/notifications/preferences", lambda route: route.fulfill(json={
                "preferences": {"handle": "fixture", "contest_reminder": True, "rating_change": True,
                    "streak_reminder": True, "weekly_summary": False, "weekly_email": False, "new_features": False,
                    "reminder_hour": 18, "practice_reminder": False, "time_zone": "UTC", "practice_hour": 18,
                    "quiet_start": 22, "quiet_end": 8}, "email_available": False, "email_verified": False, "email_failures": 0,
            }))
            preview_context.route("**/api/notifications/inbox*", lambda route: route.fulfill(json={"items": [], "unread": 0}))
            preview_requests = []
            def preview_activity(route):
                preview_requests.append(route.request.method)
                route.fulfill(json={"success": True, "data": [
                    {"id": 1, "contest_id": 10, "creation_time_seconds": int(time.time()),
                     "relative_time_seconds": 0, "problem": {"index": "A"}, "verdict": "OK"},
                    {"id": 2, "contest_id": 10, "creation_time_seconds": int(time.time()),
                     "relative_time_seconds": 0, "problem": {"index": "A"}, "verdict": "OK"},
                ]})
            preview_context.route("**/api/user/fixture/submissions*", preview_activity)
            preview_page = preview_context.new_page()
            preview_page.goto(origin + "/settings#notifications", wait_until="networkidle")
            preview_page.get_by_text("Preview weekly summary").click()
            assert not preview_requests
            preview_page.get_by_role("button", name="Load activity preview").click()
            expect(preview_page.get_by_role("status")).to_contain_text("2 submissions and 1 distinct accepted problem")
            expect(preview_page.get_by_role("switch", name="Weekly summary")).not_to_be_checked()
            expect(preview_page.get_by_role("link", name="Open weekly dashboard", exact=False)).to_have_attribute("href", "/practice#weekly-dashboard")
            assert preview_requests == ["GET"] and not writes
            preview_context.close()
            print("PASS optional weekly preview uses a public GET without saving or sending")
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
                first = page.get_by_role("link", name="Read the first lesson")
                first.focus()
                page.keyboard.press("Enter")
                expect(page.get_by_role("heading", name="Implementation", exact=True)).to_be_visible()
                expect(page.get_by_role("heading", name="Worked example")).to_be_visible()
                expect(page.get_by_text("Check your reasoning")).to_be_visible()
                page.get_by_role("link", name="Practice Implementation").click()
                expect(page.get_by_label("Choose a topic")).to_have_value("implementation")
                expect(page.get_by_role("heading", name="Practice this topic")).to_be_focused()
                assert page.url.endswith("/practice?topic=implementation&level=foundation#practice-topic-problems")
                page.goto(origin, wait_until="networkidle")
                starter = page.get_by_role("link", name="New to competitive programming? Start here")
                starter.focus()
                page.keyboard.press("Enter")
                starter_region = page.get_by_role("region", name="Start here if you’re new")
                expect(starter_region).to_be_visible()
                assert page.url.endswith("/topics/#start-here")
                expect(starter_region.get_by_role("link")).to_have_count(3)
                first_lesson = starter_region.get_by_role("link", name="Implementation")
                first_lesson.focus()
                page.keyboard.press("Enter")
                expect(page.get_by_role("heading", name="Implementation", exact=True)).to_be_visible()
                expect(page.get_by_role("link", name="Practice Implementation")).to_have_attribute("href", "/practice?topic=implementation&level=foundation#practice-topic-problems")
                page.go_back(wait_until="networkidle")
                starter_region.get_by_role("link", name="Brute force").click()
                page.get_by_role("link", name="Practice Brute force").click()
                expect(page.get_by_label("Choose a topic")).to_have_value("brute-force")
                assert page.url.endswith("/practice?topic=brute-force&level=foundation#practice-topic-problems")
                page.goto(origin, wait_until="networkidle")
                expect(page.get_by_role("heading", name="Build a better practice routine.")).to_be_visible()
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
                example = page.get_by_role("link", name="View example report")
                example.focus()
                page.keyboard.press("Enter")
                expect(page.get_by_role("heading", name="Practice report for ExampleLearner")).to_be_visible()
                expect(page.get_by_role("listitem").filter(has_text="Open the due implementation review in Practice")).to_be_visible()
                expect(page.locator('a[href*="codeforces.com"]')).to_have_count(0)
                page.get_by_role("link", name="Back to pricing").click()
                expect(page.get_by_role("heading", name="Simple pricing")).to_be_visible()
                worksheet = page.get_by_role("link", name="Download free planning worksheet")
                worksheet.focus()
                with page.expect_download() as event:
                    page.keyboard.press("Enter")
                assert event.value.suggested_filename == "practice-plan-worksheet.md"
                contents = Path(event.value.path()).read_text(encoding="utf-8")
                for stage in ("Week 1 — Guided", "Week 2 — Independent", "Week 3 — Transfer", "Week 4 — Review and adjust"):
                    assert stage in contents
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
                print(f"PASS {width}x{height}: public entry, beginner path, topic handoff, keyboard pricing, recovery access, reload, Practice, history, lookup, reduced motion")
                context.close()
            static_context = browser.new_context(java_script_enabled=False, service_workers="block")
            static_context.route("**/*", route_request)
            static_page = static_context.new_page()
            static_page.goto(origin + "/topics/#start-here", wait_until="networkidle")
            static_page.get_by_role("region", name="Start here if you’re new").get_by_role("link", name="Implementation").click()
            expect(static_page.get_by_role("heading", name="Worked example")).to_be_visible()
            expect(static_page.get_by_role("link", name="Practice Implementation")).to_have_attribute("href", "/practice?topic=implementation&level=foundation#practice-topic-problems")
            static_context.close()
            print("PASS generated beginner path and lesson without JavaScript")
            browser.close()
        assert not writes, writes
        print("PASS no API writes; external requests blocked")
    finally:
        server.shutdown()
        server.server_close()
        thread.join()


if __name__ == "__main__":
    main()
