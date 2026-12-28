"""Exercise local competition planning with synthetic data and blocked external requests."""
import argparse
import os
import re
from datetime import date, timedelta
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
    context = browser.new_context(viewport={"width": width, "height": 900}, accept_downloads=True,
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
    title = "Synthetic contest 🌟, " + "é" * 30
    page.get_by_label("Competition name").fill(title)
    link = page.get_by_label("Official competition link")
    link.fill("https://devpost.com.evil.test/example")
    expect(page.get_by_role("button", name="Save opportunity")).to_be_disabled()
    link.fill("https://devpost.com/hackathons/example")
    deadline = (date.today() + timedelta(days=30)).isoformat()
    page.get_by_label("Deadline date (optional)").fill(deadline)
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
    expect(page.get_by_label("Competition name")).to_have_value(title)
    page.get_by_role("button", name="Retry opportunity storage").click()
    page.get_by_role("button", name="Save opportunity").click()
    expect(page.get_by_role("heading", name=title)).to_be_visible()
    summary = page.get_by_role("region", name="Upcoming competition deadlines")
    expect(summary.get_by_text(title)).to_be_visible()
    expect(summary.locator("time")).to_have_attribute("datetime", deadline)
    tools = page.locator("details").filter(has=page.get_by_role("heading", name="Competition opportunities", include_hidden=True))
    tools.locator("summary").first.click()
    expect(tools).not_to_have_attribute("open", "")
    summary.get_by_role("link", name="Open competition planner").focus()
    page.keyboard.press("Enter")
    expect(page.get_by_role("heading", name="Competition opportunities")).to_be_focused()
    expect(tools).to_have_attribute("open", "")
    page.get_by_role("link", name="Open official link (opens new tab)").focus()
    page.keyboard.press("Tab")
    calendar_button = page.get_by_role("button", name=f"Download deadline for {title} (.ics)")
    expect(calendar_button).to_be_focused()
    with page.expect_download() as download_info:
        page.keyboard.press("Enter")
    download = download_info.value
    assert download.failure() is None
    assert download.suggested_filename == f"cf-tracker-deadline-{deadline}.ics"
    content = download.path().read_bytes()
    assert content.endswith(b"END:VCALENDAR\r\n")
    assert b"\r" not in content.replace(b"\r\n", b"") and b"\n" not in content.replace(b"\r\n", b"")
    assert all(len(line) <= 75 for line in content.split(b"\r\n"))
    unfolded = content.replace(b"\r\n ", b"").decode("utf-8")
    assert f"DTSTART;VALUE=DATE:{deadline.replace('-', '')}\r\nDURATION:P1D" in unfolded
    assert "SUMMARY:Deadline: Synthetic contest 🌟\\, " + "é" * 30 in unfolded
    assert "URL:https://devpost.com/hackathons/example\r\n" in unfolded
    assert re.search(r"\r\nUID:[a-f0-9]{64}@cf-tracker\.invalid\r\n", unfolded)
    assert re.search(r"\r\nDTSTAMP:\d{8}T\d{6}Z\r\n", unfolded)
    assert "VALARM" not in unfolded and "cf-tracker-opportunities-v1" not in unfolded
    download.delete()
    page.get_by_role("button", name="Edit opportunity").click()
    page.get_by_label("Organizer time (optional)").fill("17:00")
    expect(page.get_by_role("button", name="Save opportunity")).to_be_disabled()
    page.get_by_label("Organizer UTC offset (optional)").fill("+05:30")
    page.get_by_role("button", name="Save opportunity").click()
    expect(summary.locator("time")).to_have_attribute("datetime", f"{deadline}T11:30:00.000Z")
    with page.expect_download() as timed_info:
        page.get_by_role("button", name=f"Download deadline for {title} (.ics)").click()
    timed = timed_info.value
    timed_content = timed.path().read_bytes().replace(b"\r\n ", b"")
    assert f"DTSTART:{deadline.replace('-', '')}T113000Z\r\n".encode() in timed_content
    assert b"DTSTART;VALUE=DATE" not in timed_content
    timed.delete()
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
    page.goto(origin + "/practice?topic=implementation#opportunity-planner-title", wait_until="networkidle")
    expect(page.get_by_role("heading", name="Competition opportunities")).to_be_focused()
    expect(page.get_by_label("Choose a topic")).to_have_value("implementation")
    assert not writes and not external and not errors, (writes, external, errors)
    context.close()
    print(f"PASS {width}px: deadline summary, exact UTC and date-only calendar exports, keyboard planner reveal, validation, storage retry, receipt, reload, conflicting edit")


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
