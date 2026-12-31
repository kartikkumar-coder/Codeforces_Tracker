"""Run axe against local public, pricing, Practice and Solve fixtures."""

import argparse
import json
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
        raise ValueError("Build the frontend first.")
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(StaticHandler, directory=str(dist.resolve())))
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{server.server_port}"
    finally:
        server.shutdown()
        server.server_close()
        thread.join()


def review(browser, origin: str, axe: Path) -> list[str]:
    failures = []
    writes = []

    def route_request(route):
        request = route.request
        path = urlparse(request.url).path
        if not request.url.startswith(origin + "/"):
            route.abort()
        elif path.startswith("/api/"):
            if request.method != "GET":
                writes.append(request.method + " " + path)
                route.abort()
            elif path == "/api/auth/me":
                route.fulfill(status=401, json={"detail": "Anonymous fixture"})
            elif path == "/api/support":
                route.fulfill(json={"email": None})
            elif path == "/api/general/practice-experiment":
                route.fulfill(json={"available": True, "processing": True})
            elif path == "/api/general/health":
                route.fulfill(json={"success": True, "data": {"status": "healthy", "version": "fixture"}})
            elif path == "/api/general/problems":
                route.fulfill(json={"success": True, "data": {"problems": [], "problemStatistics": []}})
            elif path == "/api/general/problems/1801/A/statement":
                route.fulfill(json={"success": True, "data": {
                    "contest_id": 1801, "index": "A", "name": "Fixture problem",
                    "statement_html": "<p>Read two integers.</p>",
                    "samples": [{"input": "1 2\n", "output": "3\n"}],
                    "source_url": "https://codeforces.com/problemset/problem/1801/A",
                }})
            else:
                route.fulfill(json={"success": True, "data": []})
        else:
            route.continue_()

    def scan(page, label):
        if not page.evaluate("typeof window.axe !== 'undefined'"):
            page.add_script_tag(path=str(axe))
        result = page.evaluate("""async () => await axe.run(document, {
            runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }
        })""")
        for violation in result["violations"]:
            targets = [str(node["target"]) for node in violation["nodes"]]
            print(f"{label}: {violation['impact']} {violation['id']} {targets}")
            if violation["impact"] in ["critical", "serious"]:
                failures.append(f"{label}: {violation['id']}")
        print(f"CHECK {label}: {len(result['violations'])} rules with violations")
        assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), label

    for width, height in [(1280, 900), (390, 844)]:
        for theme in ["light", "dark"]:
            context = browser.new_context(viewport={"width": width, "height": height},
                                          reduced_motion="reduce", service_workers="block")
            context.add_init_script(f"localStorage.setItem('theme', '{theme}');")
            context.route("**/*", route_request)
            page = context.new_page()
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            for path, ready in [
                ("/", "Build a better practice routine."),
                ("/pricing", "Simple pricing"),
                ("/examples/practice-report-sample.html", "Practice report for ExampleLearner"),
                ("/support", "Help and support"),
                ("/practice", "Practice"),
                ("/solve/1801/A", "Fixture problem"),
            ]:
                page.goto(origin + path, wait_until="networkidle")
                expect(page.get_by_role("heading", name=ready, exact=True)).to_be_visible()
                label = f"{path} {theme} {width}"
                scan(page, label)
                if path == "/pricing":
                    opener = page.get_by_role("region", name="When you need an account").get_by_role("button", name="Sign in to your account")
                    opener.focus()
                    page.keyboard.press("Enter")
                    dialog = page.get_by_role("dialog")
                    expect(dialog.get_by_label("Email")).to_be_focused()
                    scan(page, label + " sign-in")
                    sign_in_tab = dialog.get_by_role("tab", name="Sign in")
                    sign_in_tab.focus()
                    page.keyboard.press("ArrowRight")
                    expect(dialog.get_by_role("tab", name="Sign up")).to_be_focused()
                    expect(dialog.get_by_role("tabpanel", name="Sign up")).to_be_visible()
                    scan(page, label + " sign-up")
                    page.keyboard.press("Home")
                    expect(sign_in_tab).to_be_focused()
                    forgot = dialog.get_by_role("button", name="Forgot password?")
                    forgot.focus()
                    page.keyboard.press("Tab")
                    expect(dialog.get_by_role("button", name="Close account dialog")).to_be_focused()
                    page.keyboard.press("Shift+Tab")
                    expect(forgot).to_be_focused()
                    page.keyboard.press("Enter")
                    recovery = page.get_by_role("dialog", name="Reset your password")
                    expect(recovery.get_by_label("Email")).to_be_focused()
                    scan(page, label + " recovery")
                    page.keyboard.press("Escape")
                    expect(opener).to_be_focused()
                elif path == "/practice":
                    page.get_by_label("Choose a topic").select_option("graphs")
                    expect(page.get_by_role("region", name="Study guide")).to_be_visible()
                    scan(page, label + " graphs")
                    page.get_by_role("button", name="Next step", exact=True).click()
                    scan(page, label + " walkthrough step")
                    page.get_by_label("Choose a topic").select_option("segment-tree")
                    page.get_by_role("button", name="Predict the next step").click()
                    expect(page.get_by_role("group", name="What happens next?")).to_be_visible()
                    scan(page, label + " segment tree prediction")
                    page.locator("#weekly-dashboard").scroll_into_view_if_needed()
                    page.get_by_role("link", name="Plan a competition opportunity").click()
                    page.get_by_role("button", name="Add an opportunity").click()
                    scan(page, label + " opportunity form")
                    page.get_by_role("button", name="Cancel edit").click()
                    page.get_by_label("Choose a topic").select_option("binary-search")
                    page.get_by_role("group", name="Study and problem levels").get_by_role("button", name="Advanced").click()
                    page.get_by_text("Code this lab locally").click()
                    scan(page, label + " study lab")
                elif path.startswith("/solve/"):
                    if width == 1280 and theme == "light":
                        with page.expect_download() as download_info:
                            page.get_by_role("button", name="Download draft bundle").click()
                        download = download_info.value
                        bundle = json.loads(download.path().read_text(encoding="utf-8"))
                        assert bundle["contestId"] == 1801 and bundle["index"] == "A"
                        bundle.update(language="python3", source="print(42)", comparison="exact",
                                      tests=[{"input": "42", "expected": "42"}])
                        upload = {"name": "fixture.json", "mimeType": "application/json",
                                  "buffer": json.dumps(bundle).encode("utf-8")}
                        chooser = page.get_by_label("Choose a Solve draft bundle")
                        chooser.set_input_files(upload)
                        expect(page.get_by_role("heading", name="Review draft bundle")).to_be_focused()
                        scan(page, label + " draft preview")
                        page.get_by_role("button", name="Cancel import").click()
                        expect(page.get_by_role("button", name="Import draft bundle")).to_be_focused()
                        chooser.set_input_files(upload)
                        page.get_by_role("button", name="Apply draft bundle").click()
                        expect(page.get_by_label("Output comparison")).to_have_value("exact")
                        expect(page.get_by_role("combobox", name="Language", exact=True)).to_have_value("python3")
                        expect(page.get_by_placeholder("Paste custom input").last).to_have_value("42")
                    page.get_by_text("Design a custom test").click()
                    page.get_by_label("Test goal").select_option("boundary")
                    scan(page, label + " test coach")
                    page.get_by_label("Solution code editor").focus()
                    page.keyboard.press("Escape")
                    page.keyboard.press("Tab")
                    expect(page.get_by_label("Solution code editor")).not_to_be_focused()
            assert not errors, errors
            context.close()
    # A 640 CSS-pixel viewport models reflow from a 1280-pixel desktop at 200%.
    # The 320-pixel case also checks narrow reflow with forced system colors.
    for width, height in [(640, 450), (320, 568)]:
        context = browser.new_context(viewport={"width": width, "height": height},
                                      reduced_motion="reduce", forced_colors="active", service_workers="block")
        context.route("**/*", route_request)
        page = context.new_page()
        for path, ready in [("/practice", "Practice"), ("/pricing", "Simple pricing"),
                            ("/solve/1801/A", "Fixture problem")]:
            page.goto(origin + path, wait_until="networkidle")
            expect(page.get_by_role("heading", name=ready, exact=True)).to_be_visible()
            assert page.evaluate("matchMedia('(forced-colors: active)').matches")
            assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), (path, width)
            if path == "/practice":
                topic = page.get_by_label("Choose a topic")
                topic.focus()
                page.keyboard.press("ArrowDown")
                expect(topic).to_be_focused()
                page.locator("#weekly-dashboard").scroll_into_view_if_needed()
                expect(page.get_by_role("region", name="Weekly reflection")).to_be_visible()
            elif path == "/pricing":
                opener = page.get_by_role("region", name="When you need an account").get_by_role(
                    "button", name="Sign in to your account")
                opener.focus()
                page.keyboard.press("Enter")
                dialog = page.get_by_role("dialog")
                expect(dialog.get_by_label("Email")).to_be_focused()
                page.keyboard.press("Escape")
                expect(opener).to_be_focused()
            else:
                editor = page.get_by_label("Solution code editor")
                editor.focus()
                page.keyboard.press("Escape")
                page.keyboard.press("Tab")
                expect(editor).not_to_be_focused()
        context.close()
        print(f"PASS forced colors and keyboard reflow at {width} CSS pixels")
    # Use a synthetic session to cover the extra notification and account controls.
    for width in [320, 390, 420, 421]:
        context = browser.new_context(viewport={"width": width, "height": 700}, service_workers="block")
        context.route("**/*", route_request)
        context.route("**/api/auth/me", lambda route: route.fulfill(json={"user": {
            "id": "fixture-user", "email": "fixture@example.test", "is_admin": False,
            "created_at": "2026-01-01T00:00:00Z", "last_login_at": None,
        }}))
        page = context.new_page()
        page.goto(origin + "/pricing", wait_until="networkidle")
        expect(page.get_by_role("button", name="Notifications, 0 unread")).to_be_visible()
        account = page.get_by_role("button", name="Account menu for fixture@example.test")
        expect(account).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), width
        assert page.evaluate("""() => [...document.querySelectorAll(
          '.workspace-topbar-inner > .workspace-brand, .workspace-topbar-actions > button, .workspace-topbar-actions > .relative'
        )].filter(e => e.getBoundingClientRect().width > 0).every(e => {
          const r = e.getBoundingClientRect();
          return r.left >= 0 && r.right <= window.innerWidth;
        })"""), width
        account.focus()
        page.keyboard.press("Enter")
        expect(page.get_by_role("menuitem", name="Notification settings")).to_be_focused()
        page.keyboard.press("Escape")
        expect(account).to_be_focused()
        context.close()
    print("PASS synthetic signed-in header reflow and keyboard at 320, 390, 420 and 421 CSS pixels")
    assert not writes, writes
    return failures


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist", default="dist")
    parser.add_argument("--axe", default="node_modules/axe-core/axe.min.js")
    parser.add_argument("--chrome", default=os.environ.get("CHROME_PATH"))
    parser.add_argument("--report-only", action="store_true")
    args = parser.parse_args()
    axe = Path(args.axe).resolve()
    if not axe.is_file():
        parser.error("Install the project dependencies or supply --axe.")
    chrome = args.chrome
    if not chrome and os.name == "nt":
        candidate = Path("C:/Program Files/Google/Chrome/Application/chrome.exe")
        chrome = str(candidate) if candidate.exists() else None
    with sync_playwright() as playwright, serve(Path(args.dist)) as origin:
        browser = playwright.chromium.launch(headless=True, executable_path=chrome)
        try:
            failures = review(browser, origin, axe)
        finally:
            browser.close()
    print("PASS external requests blocked and no API writes")
    if failures and not args.report_only:
        raise SystemExit("Serious or critical violations: " + ", ".join(failures))


if __name__ == "__main__":
    main()
