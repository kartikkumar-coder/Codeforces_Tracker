"""Exercise local competition planning with synthetic data and blocked external requests."""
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


def review(browser, origin, width, screenshots=None):
    context = browser.new_context(viewport={"width": width, "height": 900},
                                  reduced_motion="reduce", service_workers="block")
    writes, external, errors = [], [], []

    def route_request(route):
        request = route.request
        path = urlparse(request.url).path
        if not request.url.startswith(origin + "/"):
            external.append(request.url)
            route.abort()
        elif path.startswith("/api/"):
            if request.method != "GET":
                writes.append(request.method + " " + path)
                route.abort()
            elif path == "/api/auth/me":
                route.fulfill(status=401, json={"detail": "Anonymous fixture"})
            elif path == "/api/general/problems":
                route.fulfill(json={"success": True, "data": {"problems": [], "problemStatistics": []}})
            elif path == "/api/general/health":
                route.fulfill(json={"success": True, "data": {"status": "healthy", "version": "fixture"}})
            else:
                route.fulfill(json={"success": True, "data": []})
        else:
            route.continue_()

    context.route("**/*", route_request)
    page = context.new_page()
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(origin + "/practice", wait_until="networkidle")
    page.get_by_role("link", name="Plan a competition opportunity").focus()
    page.keyboard.press("Enter")
    expect(page.get_by_role("heading", name="Competition opportunities")).to_be_focused()
    header = page.locator("header.workspace-topbar").bounding_box()
    planner_heading = page.get_by_role("heading", name="Competition opportunities").bounding_box()
    assert header and planner_heading and planner_heading["y"] >= header["y"] + header["height"]
    page.get_by_role("button", name="Add an opportunity").focus()
    page.keyboard.press("Enter")
    expect(page.get_by_label("Competition name")).to_be_focused()
    page.get_by_label("Competition name").fill("Synthetic contest")
    link = page.get_by_label("Official competition link")
    link.fill("https://devpost.com.evil.test/example")
    expect(page.get_by_role("button", name="Save opportunity")).to_be_disabled()
    link.fill("https://devpost.com/hackathons/example")
    page.get_by_label("Deadline date (optional)").fill("2028-02-29")
    page.get_by_label("Study focus (optional)").select_option("graphs")
    page.evaluate("""() => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function(key, value) {
        if (key.startsWith('cf-tracker-opportunities-v1:')) {
          Storage.prototype.setItem = original;
          throw new Error('Fixture storage failure');
        }
        return original.call(this, key, value);
      };
    }""")
    page.get_by_role("button", name="Save opportunity").click()
    expect(page.get_by_role("alert").filter(has_text="could not be saved")).to_be_visible()
    expect(page.get_by_label("Competition name")).to_have_value("Synthetic contest")
    page.get_by_role("button", name="Retry opportunity storage").click()
    page.get_by_role("button", name="Save opportunity").click()
    expect(page.get_by_role("heading", name="Synthetic contest")).to_be_visible()
    page.get_by_label("Submit on the official site").check()
    page.get_by_role("button", name="Record received prize").click()
    page.get_by_label("Currency").select_option("USD")
    page.get_by_label("Amount received").fill("123.45")
    page.get_by_role("button", name="Save prize record").click()
    expect(page.get_by_text("Prize received (self-reported) USD 123.45")).to_be_visible()
    expect(page.get_by_label("Submit on the official site")).to_be_disabled()
    if screenshots:
        page.get_by_role("region", name="Competition opportunities").screenshot(path=str(screenshots / f"opportunities-{width}.png"))
    page.reload(wait_until="networkidle")
    page.get_by_role("link", name="Plan a competition opportunity").click()
    expect(page.get_by_text("Prize received (self-reported) USD 123.45")).to_be_visible()
    page.get_by_role("button", name="Edit opportunity").click()
    page.get_by_label("Competition name").fill("My edit")
    page.evaluate("""() => {
      const key = Object.keys(localStorage).find(k => k.startsWith('cf-tracker-opportunities-v1:'));
      const data = JSON.parse(localStorage.getItem(key));
      data.opportunities[0].revision++;
      data.opportunities[0].title = 'Other tab';
      localStorage.setItem(key, JSON.stringify(data));
    }""")
    page.get_by_role("button", name="Save opportunity").click()
    expect(page.get_by_role("alert").filter(has_text="plan changed")).to_be_visible()
    page.get_by_role("button", name="Cancel edit").click()
    expect(page.get_by_role("heading", name="Other tab")).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    assert page.evaluate("getComputedStyle(document.documentElement).scrollBehavior") == "auto"
    page.get_by_role("button", name="Study Graph traversal").click()
    expect(page.get_by_role("heading", name="Graph traversal", exact=True)).to_be_focused()
    lesson_heading = page.get_by_role("heading", name="Graph traversal", exact=True).bounding_box()
    header = page.locator("header.workspace-topbar").bounding_box()
    assert header and lesson_heading and lesson_heading["y"] >= header["y"] + header["height"]
    assert not writes and not external and not errors, (writes, external, errors)
    context.close()
    print(f"PASS {width}px: keyboard, validation, storage retry, receipt, reload, conflicting edit")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist", default="dist")
    parser.add_argument("--chrome", default=os.environ.get("CHROME_PATH"))
    parser.add_argument("--screenshots", type=Path, help="Optional directory for synthetic planner screenshots")
    args = parser.parse_args()
    dist = Path(args.dist).resolve()
    if not (dist / "index.html").is_file():
        parser.error("Build the frontend first.")
    if args.screenshots:
        args.screenshots.mkdir(parents=True, exist_ok=True)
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
                    review(browser, f"http://127.0.0.1:{server.server_port}", width, args.screenshots)
            finally:
                browser.close()
    finally:
        server.shutdown()
        server.server_close()
        thread.join()


if __name__ == "__main__":
    main()
